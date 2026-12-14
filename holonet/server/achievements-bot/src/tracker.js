/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { DEFINITIONS, addToStat, isGifMessage, normaliseRecord } from "./achievements.js";

/**
 * Counts what people do and saves each person's progress as a state event in the achievements
 * room (state key = their user id). Everyone can read that room, so badges are visible to all.
 */
export class AchievementTracker {
    /**
     * @param {object} opts
     * @param {{ getRoomState(roomId: string): Promise<any[]>, sendStateEvent(roomId: string, type: string, key: string, content: object): Promise<string> }} opts.client
     * @param {string} opts.roomId - The achievements room.
     * @param {string} opts.botUserId
     * @param {number} opts.countFrom - Events sent before this time (ms) are ignored, so everyone starts at 0.
     * @param {(msg: string) => void} [opts.log]
     */
    constructor({ client, roomId, botUserId, countFrom, log = () => {} }) {
        this.client = client;
        this.roomId = roomId;
        this.botUserId = botUserId;
        this.countFrom = countFrom;
        this.log = log;
        /** @type {Map<string, import("./achievements.js").AchievementRecord>} */
        this.records = new Map();
        /** @type {Map<string, Promise<unknown>>} */
        this.queues = new Map();
        /** Recently counted event ids, so a re-delivered event is not counted twice. */
        this.seen = new Set();
    }

    /** Loads everyone's saved progress from the achievements room. */
    async load() {
        const state = await this.client.getRoomState(this.roomId);
        for (const event of state) {
            if (event.type !== DEFINITIONS.stateEventType || !event.state_key?.startsWith("@")) continue;
            this.records.set(event.state_key, normaliseRecord(event.content));
        }
        this.log(`Loaded achievement progress for ${this.records.size} people`);
    }

    /**
     * Handles a (decrypted) m.room.message event from any room the bot is in.
     * @param {string} roomId
     * @param {any} event
     * @returns {Promise<void>}
     */
    async onMessage(roomId, event) {
        if (roomId === this.roomId) return;
        const sender = event?.sender;
        if (!sender || sender === this.botUserId) return;
        if (typeof event.origin_server_ts === "number" && event.origin_server_ts < this.countFrom) return;
        if (!isGifMessage(event.content)) return;
        if (event.event_id) {
            if (this.seen.has(event.event_id)) return;
            this.seen.add(event.event_id);
            if (this.seen.size > 5000) this.seen.delete(this.seen.values().next().value);
        }
        await this.record(sender, "gifsSent", 1);
    }

    /**
     * Adds to a person's stat and saves it. Saves for one person happen one at a time.
     * @param {string} userId
     * @param {string} stat
     * @param {number} amount
     */
    record(userId, stat, amount) {
        const run = async () => {
            const current = this.records.get(userId) ?? { stats: {}, unlocked: {} };
            const { record, newlyUnlocked } = addToStat(current, stat, amount, Date.now());
            // Keep the new count even if the save fails, so the next save includes it.
            this.records.set(userId, record);
            await this.client.sendStateEvent(this.roomId, DEFINITIONS.stateEventType, userId, record);
            for (const a of newlyUnlocked) this.log(`${userId} unlocked ${a.id}`);
        };
        const previous = this.queues.get(userId) ?? Promise.resolve();
        const result = previous.then(run, run);
        this.queues.set(
            userId,
            result.catch((e) => this.log(`Could not save progress for ${userId}: ${e?.message ?? e}`)),
        );
        return result;
    }
}
