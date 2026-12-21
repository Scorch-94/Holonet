/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    ClientEvent,
    type IPusher,
    type IPusherRequest,
    type MatrixClient,
    type MatrixEvent,
} from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import defaultDispatcher from "../dispatcher/dispatcher";
import { Action } from "../dispatcher/actions";

/**
 * Account data for "skip phone notifications while I'm using the desktop app": whether it's on, and which phone
 * pushers Holonet has paused. The list lives in account data rather than on one computer so any copy of Holonet
 * (or the same one after a crash) can turn those pushers back on.
 */
export const PHONE_PUSH_PAUSE_EVENT_TYPE = "cloud.trevors.holonet.phone_push_pause";

/**
 * The unstable feature the homeserver must advertise for one session to switch another session's push
 * notifications off and on (MSC3881). Synapse needs `msc3881_enabled: true` under `experimental_features`.
 */
export const PUSHER_TOGGLE_FEATURE = "org.matrix.msc3881";

/** How long after your last click or key press in Holonet your phone starts getting notifications again. */
export const IDLE_AFTER_MS = 5 * 60_000;

/** While you're active, how often Holonet checks again for phone pushers to pause (a new phone, another desktop). */
export const RECHECK_MS = 60_000;

/** A pusher Holonet paused, named the way the server names it. */
export interface PausedPusher {
    app_id: string;
    pushkey: string;
}

/** The account data content, as stored. */
export interface PhonePushPauseContent {
    /** Whether the feature is on. Missing means on. */
    enabled?: boolean;
    /** Pushers Holonet switched off, to switch back on later. */
    paused?: PausedPusher[];
}

declare module "matrix-js-sdk/src/types" {
    export interface AccountDataEvents {
        [PHONE_PUSH_PAUSE_EVENT_TYPE]: PhonePushPauseContent;
    }
}

/** Reads the stored content, dropping anything malformed. */
export function readPhonePushPause(content: unknown): { enabled: boolean; paused: PausedPusher[] } {
    const c = (content && typeof content === "object" ? content : {}) as PhonePushPauseContent;
    const paused = Array.isArray(c.paused)
        ? c.paused.filter(
              (p): p is PausedPusher =>
                  !!p && typeof p === "object" && typeof p.app_id === "string" && typeof p.pushkey === "string",
          )
        : [];
    return { enabled: c.enabled !== false, paused };
}

function storedContent(client: MatrixClient): { enabled: boolean; paused: PausedPusher[] } {
    return readPhonePushPause(client.getAccountData(PHONE_PUSH_PAUSE_EVENT_TYPE)?.getContent());
}

/** Whether the feature is on for this account (it is unless switched off in settings). */
export function isPhonePushPauseEnabled(client: MatrixClient): boolean {
    return storedContent(client).enabled;
}

function sameKey(a: PausedPusher, b: PausedPusher): boolean {
    return a.app_id === b.app_id && a.pushkey === b.pushkey;
}

/** Whether a pusher is switched on. Synapse only reports the unstable key; the stable one is checked too. */
function isPusherEnabled(pusher: IPusher): boolean {
    return (pusher.enabled ?? pusher["org.matrix.msc3881.enabled"]) !== false;
}

function pusherDeviceId(pusher: IPusher): string | null | undefined {
    return pusher.device_id ?? pusher["org.matrix.msc3881.device_id"];
}

/** Sends a pusher back to the server unchanged apart from being switched on or off. */
async function setPusherEnabled(client: MatrixClient, pusher: IPusher, enabled: boolean): Promise<void> {
    const { "device_id": _deviceId, "org.matrix.msc3881.device_id": _unstableDeviceId, ...rest }: IPusher = pusher;
    // Synapse reads only the unstable key; send the stable one as well for servers that have moved on.
    const request: IPusherRequest = { ...rest, "enabled": enabled, "org.matrix.msc3881.enabled": enabled };
    await client.setPusher(request);
}

/**
 * Switches off every phone pusher on the account that is switched on, apart from this session's own, and notes
 * which ones it switched off. Pushers that were already off (for example, switched off by hand in Sessions) are
 * left alone, so they stay off when Holonet switches its own ones back on.
 */
export async function pausePhonePushers(client: MatrixClient): Promise<void> {
    const ownDeviceId = client.getDeviceId();
    const { pushers } = await client.getPushers();
    const toPause = pushers.filter(
        (p) => p.kind === "http" && isPusherEnabled(p) && (!ownDeviceId || pusherDeviceId(p) !== ownDeviceId),
    );
    if (toPause.length === 0) return;

    // Note them down first, so they can still be switched back on if this copy of Holonet goes away halfway.
    const stored = storedContent(client);
    const paused = [...stored.paused];
    for (const p of toPause) {
        const key = { app_id: p.app_id, pushkey: p.pushkey };
        if (!paused.some((q) => sameKey(q, key))) paused.push(key);
    }
    await client.setAccountData(PHONE_PUSH_PAUSE_EVENT_TYPE, { ...stored, paused });

    for (const p of toPause) {
        await setPusherEnabled(client, p, false);
    }
}

/**
 * Switches back on the phone pushers Holonet paused, and clears the list. Pushers that have since been removed are
 * skipped.
 */
export async function resumePhonePushers(client: MatrixClient): Promise<void> {
    const stored = storedContent(client);
    if (stored.paused.length === 0) return;

    const { pushers } = await client.getPushers();
    for (const p of pushers) {
        if (!isPusherEnabled(p) && stored.paused.some((q) => sameKey(q, p))) {
            await setPusherEnabled(client, p, true);
        }
    }
    await client.setAccountData(PHONE_PUSH_PAUSE_EVENT_TYPE, { ...storedContent(client), paused: [] });
}

/** Switches the feature on or off. Switching it off turns paused phone notifications back on straight away. */
export async function setPhonePushPauseEnabled(client: MatrixClient, enabled: boolean): Promise<void> {
    await client.setAccountData(PHONE_PUSH_PAUSE_EVENT_TYPE, { ...storedContent(client), enabled });
    if (!enabled) await resumePhonePushers(client);
}

/** What {@link PhonePushPauser} needs from the app, so tests can stand in for it. */
export interface PhonePushPauserOptions {
    /** Whether you're in a call in this app; a call counts as using it. */
    inCall: () => boolean;
    /** The current time in ms. */
    now?: () => number;
}

/**
 * Keeps your phone quiet while you're using Holonet on this computer: on activity it pauses the account's phone
 * pushers, and once you've been idle for {@link IDLE_AFTER_MS} (and aren't in a call) it switches them back on.
 */
export class PhonePushPauser {
    private readonly now: () => number;
    private lastActivity = 0;
    /** When pushers were last checked and paused, or 0 if this copy hasn't paused anything. */
    private lastPause = 0;
    private idleTimer?: ReturnType<typeof setTimeout>;
    /** Server calls run one at a time, in order. */
    private work: Promise<void> = Promise.resolve();
    private stopped = false;

    public constructor(
        private readonly client: MatrixClient,
        private readonly options: PhonePushPauserOptions,
    ) {
        this.now = options.now ?? Date.now;
        this.client.on(ClientEvent.AccountData, this.onAccountData);
        // Pushers left paused by a crash or by another computer are switched back on until you're active here.
        this.queue(() => resumePhonePushers(this.client));
    }

    /** Called on every click, key press or scroll in the app (only fires while the window has focus). */
    public onActivity = (): void => {
        if (this.stopped || !isPhonePushPauseEnabled(this.client)) return;
        const now = this.now();
        this.lastActivity = now;
        this.scheduleIdleCheck(IDLE_AFTER_MS);
        if (this.lastPause === 0 || now - this.lastPause >= RECHECK_MS) {
            this.lastPause = now;
            this.queue(() => pausePhonePushers(this.client));
        }
    };

    /** Stops watching and switches paused phone notifications back on (on sign-out or quit). */
    public stop(): Promise<void> {
        this.stopped = true;
        clearTimeout(this.idleTimer);
        this.client.off(ClientEvent.AccountData, this.onAccountData);
        return this.resume();
    }

    /** Waits for queued server calls. For tests. */
    public settled(): Promise<void> {
        return this.work;
    }

    private resume(): Promise<void> {
        clearTimeout(this.idleTimer);
        if (this.lastPause === 0) return this.work;
        this.lastPause = 0;
        return this.queue(() => resumePhonePushers(this.client));
    }

    private scheduleIdleCheck(delay: number): void {
        clearTimeout(this.idleTimer);
        this.idleTimer = setTimeout(this.checkIdle, delay);
    }

    private checkIdle = (): void => {
        if (this.stopped) return;
        if (this.options.inCall()) {
            this.scheduleIdleCheck(RECHECK_MS);
            return;
        }
        const idleFor = this.now() - this.lastActivity;
        if (idleFor < IDLE_AFTER_MS) {
            this.scheduleIdleCheck(IDLE_AFTER_MS - idleFor);
            return;
        }
        void this.resume();
    };

    private onAccountData = (event: MatrixEvent): void => {
        // Switched off in settings (here or on another computer): stop holding pushers.
        if (event.getType() === PHONE_PUSH_PAUSE_EVENT_TYPE && !readPhonePushPause(event.getContent()).enabled) {
            this.lastPause = 0;
            clearTimeout(this.idleTimer);
        }
    };

    private queue(task: () => Promise<void>): Promise<void> {
        this.work = this.work
            .then(task)
            .catch((e) => logger.warn("Holonet: couldn't pause or resume phone notifications", e));
        return this.work;
    }
}

/**
 * Starts pausing phone notifications while this desktop app is in use. Does nothing in the web app, or when the
 * homeserver can't switch another session's notifications off.
 * @param client - The signed-in client.
 * @param inCall - Whether you're in a call in this app right now.
 * @returns A function that stops it and switches paused phone notifications back on.
 */
export function startPhonePushPause(client: MatrixClient, inCall: () => boolean): () => void {
    if (!window.electron) return () => {};

    let pauser: PhonePushPauser | undefined;
    let dispatcherRef: string | undefined;
    let cancelled = false;
    const onUnload = (): void => void pauser?.stop();

    void client
        .doesServerSupportUnstableFeature(PUSHER_TOGGLE_FEATURE)
        .then((supported) => {
            if (!supported || cancelled) return;
            const p = new PhonePushPauser(client, { inCall });
            pauser = p;
            dispatcherRef = defaultDispatcher.register((payload) => {
                if (payload.action === Action.UserActivity) p.onActivity();
            });
            window.addEventListener("beforeunload", onUnload);
        })
        .catch((e) => logger.warn("Holonet: couldn't check for phone notification pausing", e));

    return () => {
        cancelled = true;
        if (dispatcherRef) defaultDispatcher.unregister(dispatcherRef);
        window.removeEventListener("beforeunload", onUnload);
        void pauser?.stop();
    };
}
