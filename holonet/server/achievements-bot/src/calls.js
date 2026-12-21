/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// Counts minutes people spend in Matrix calls (Element Call), from the call membership state events
// every call client keeps in the room: one per device, with content while connected and empty content
// once that device leaves.

/** Call membership state event type used by Element Call. */
export const CALL_MEMBER_EVENT_TYPE = "org.matrix.msc3401.call.member";

/** How long a membership counts when its client never says it left (matches matrix-js-sdk's default). */
export const DEFAULT_MEMBERSHIP_EXPIRY_MS = 4 * 60 * 60 * 1000;

const MINUTE = 60 * 1000;

/**
 * @typedef {{ roomId: string, stateKey: string, userId: string, start: number, expiresAt: number }} CallSession
 *     One device's membership in one call.
 * @typedef {{ since: number, credited: number }} UserCallTime
 *     Since when the person has been in at least one call, and how many minutes of that are already saved.
 */

/**
 * Reads a call membership event. Returns null when it says the device is not in a call.
 * @param {any} event - A state event of type {@link CALL_MEMBER_EVENT_TYPE}.
 * @returns {{ userId: string, start: number, expiresAt: number } | null}
 */
export function parseMembership(event) {
    const content = event?.content;
    if (!content || typeof content !== "object" || typeof content.application !== "string") return null;
    if (typeof content.device_id !== "string") return null;
    const userId = event.sender;
    if (typeof userId !== "string" || !userId.startsWith("@")) return null;
    // created_ts is the first join; later events from the same device are refreshes of that join.
    const start = Number.isFinite(content.created_ts) ? content.created_ts : event.origin_server_ts;
    if (!Number.isFinite(start)) return null;
    const expires =
        Number.isFinite(content.expires) && content.expires > 0 ? content.expires : DEFAULT_MEMBERSHIP_EXPIRY_MS;
    return { userId, start, expiresAt: start + expires };
}

/**
 * Keeps track of who is in a call and adds their call minutes to the `callMinutes` stat.
 * Someone in two calls at once (or on two devices) only gets the minutes once.
 */
export class CallTimeTracker {
    /**
     * @param {object} opts
     * @param {(userId: string, stat: string, amount: number) => Promise<unknown>} opts.record - Saves progress.
     * @param {(roomId: string, stateKey: string) => Promise<any | null>} opts.getMembership - Current membership
     *     state event for a device, or null when there is none.
     * @param {{ load(): any, save(data: any): void }} opts.store - Where open calls are kept across restarts.
     * @param {number} opts.countFrom - Time before which call minutes don't count, so everyone starts at 0.
     * @param {() => number} [opts.now]
     * @param {(msg: string) => void} [opts.log]
     */
    constructor({ record, getMembership, store, countFrom, now = Date.now, log = () => {} }) {
        this.record = record;
        this.getMembership = getMembership;
        this.store = store;
        this.countFrom = countFrom;
        this.now = now;
        this.log = log;
        /** @type {Map<string, CallSession>} */
        this.sessions = new Map();
        /** @type {Map<string, UserCallTime>} */
        this.users = new Map();

        const saved = store.load();
        for (const s of saved?.sessions ?? []) this.sessions.set(key(s.roomId, s.stateKey), s);
        for (const [userId, u] of Object.entries(saved?.users ?? {})) this.users.set(userId, u);
    }

    /**
     * Handles a call membership state event from a room the bot is in.
     * @param {string} roomId
     * @param {any} event
     * @returns {Promise<void>}
     */
    async onMembershipEvent(roomId, event) {
        if (event?.type !== CALL_MEMBER_EVENT_TYPE || typeof event.state_key !== "string") return;
        const membership = parseMembership(event);
        const k = key(roomId, event.state_key);
        const existing = this.sessions.get(k);
        if (existing && membership && membership.start === existing.start && membership.userId === existing.userId) {
            // Still in the same call: the client refreshed its membership.
            existing.expiresAt = Math.max(existing.expiresAt, membership.expiresAt);
            this.save();
            return;
        }
        const at = Number.isFinite(event.origin_server_ts) ? event.origin_server_ts : this.now();
        if (existing) await this.close(k, at);
        if (membership) this.open(roomId, event.state_key, membership);
    }

    /**
     * Picks up calls that were already going when the bot started, from a room's current state.
     * @param {string} roomId
     * @param {any[]} stateEvents
     */
    async addRoomState(roomId, stateEvents) {
        for (const event of stateEvents) {
            if (event?.type !== CALL_MEMBER_EVENT_TYPE) continue;
            if (!this.sessions.has(key(roomId, event.state_key)) && !parseMembership(event)) continue;
            await this.onMembershipEvent(roomId, event);
        }
    }

    /**
     * Saves the minutes of calls still going, and closes calls whose device left without the bot
     * seeing it (or whose membership expired). Run this every few minutes.
     * @returns {Promise<void>}
     */
    async tick() {
        const now = this.now();
        for (const [k, session] of [...this.sessions]) {
            if (session.expiresAt <= now) {
                await this.close(k, session.expiresAt);
                continue;
            }
            let current;
            try {
                current = await this.getMembership(session.roomId, session.stateKey);
            } catch (e) {
                this.log(`Could not check the call in ${session.roomId}: ${e?.message ?? e}`);
                continue;
            }
            const membership = current ? parseMembership(current) : null;
            if (!membership || membership.start !== session.start || membership.userId !== session.userId) {
                const at = Number.isFinite(current?.origin_server_ts) ? current.origin_server_ts : now;
                await this.close(k, Math.min(at, now));
                if (membership) this.open(session.roomId, session.stateKey, membership);
            }
        }
        for (const userId of [...this.users.keys()]) await this.credit(userId, now);
        this.save();
    }

    /** @private */
    open(roomId, stateKey, { userId, start, expiresAt }) {
        const clampedStart = Math.max(start, this.countFrom);
        if (expiresAt <= clampedStart) return;
        this.sessions.set(key(roomId, stateKey), { roomId, stateKey, userId, start, expiresAt });
        if (!this.users.has(userId)) this.users.set(userId, { since: clampedStart, credited: 0 });
        this.save();
    }

    /** @private */
    async close(k, at) {
        const session = this.sessions.get(k);
        if (!session) return;
        this.sessions.delete(k);
        const userId = session.userId;
        const stillInCall = [...this.sessions.values()].some((s) => s.userId === userId);
        if (!stillInCall) {
            await this.credit(userId, Math.min(at, session.expiresAt));
            this.users.delete(userId);
        }
        this.save();
    }

    /** Saves any whole minutes the person has spent in calls up to `until` and not saved yet. @private */
    async credit(userId, until) {
        const time = this.users.get(userId);
        if (!time) return;
        const minutes = Math.floor(Math.max(0, until - time.since) / MINUTE) - time.credited;
        if (minutes <= 0) return;
        time.credited += minutes;
        this.save();
        try {
            await this.record(userId, "callMinutes", minutes);
        } catch {
            // The tracker keeps the count in memory and saves it with the next change; nothing to undo here.
        }
    }

    /** @private */
    save() {
        this.store.save({ sessions: [...this.sessions.values()], users: Object.fromEntries(this.users) });
    }
}

function key(roomId, stateKey) {
    return `${roomId}\u0000${stateKey}`;
}
