/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "events";
import { ClientEvent, type IPusher, type MatrixClient, MatrixEvent } from "matrix-js-sdk/src/matrix";

import {
    IDLE_AFTER_MS,
    pausePhonePushers,
    PHONE_PUSH_PAUSE_EVENT_TYPE,
    PhonePushPauser,
    readPhonePushPause,
    RECHECK_MS,
    resumePhonePushers,
    setPhonePushPauseEnabled,
    startPhonePushPause,
} from "./phonePushPause";
import defaultDispatcher from "../dispatcher/dispatcher";
import { Action } from "../dispatcher/actions";

/** What Synapse reports for a pusher when MSC3881 is on: only the unstable keys. */
function phone(pushkey: string, enabled = true, deviceId = "PHONE"): IPusher {
    return {
        "app_id": "io.element.elementx.ios",
        "pushkey": pushkey,
        "kind": "http",
        "app_display_name": "Element X",
        "device_display_name": "Phone",
        "lang": "en",
        "data": { url: "https://push.example/_matrix/push/v1/notify" },
        "org.matrix.msc3881.enabled": enabled,
        "org.matrix.msc3881.device_id": deviceId,
    };
}

/** A client with a pusher list and account data, enough for this feature. */
function fakeClient(pushers: IPusher[], content?: object) {
    const emitter = new EventEmitter();
    let accountData = content;
    const client = Object.assign(emitter, {
        getDeviceId: () => "DESKTOP",
        getPushers: vi.fn(async () => ({ pushers: pushers.map((p) => ({ ...p })) })),
        setPusher: vi.fn(async (req: IPusher) => {
            const p = pushers.find((q) => q.app_id === req.app_id && q.pushkey === req.pushkey)!;
            p["org.matrix.msc3881.enabled"] = req["org.matrix.msc3881.enabled"];
            return {};
        }),
        getAccountData: vi.fn((type: string) =>
            type === PHONE_PUSH_PAUSE_EVENT_TYPE && accountData
                ? new MatrixEvent({ type, content: accountData })
                : undefined,
        ),
        setAccountData: vi.fn(async (type: string, c: object) => {
            accountData = c;
            emitter.emit(ClientEvent.AccountData, new MatrixEvent({ type, content: c }));
            return {};
        }),
        stored: () => accountData,
    });
    return client as unknown as MatrixClient & { stored: () => any; setPusher: ReturnType<typeof vi.fn> };
}

const enabledOf = (p: IPusher): boolean | null | undefined => p["org.matrix.msc3881.enabled"];

describe("readPhonePushPause", () => {
    it("defaults to on with nothing paused", () => {
        expect(readPhonePushPause(undefined)).toEqual({ enabled: true, paused: [] });
    });

    it("drops malformed entries", () => {
        expect(
            readPhonePushPause({ enabled: false, paused: [{ app_id: "a", pushkey: "k" }, { app_id: 3 }, null] }),
        ).toEqual({ enabled: false, paused: [{ app_id: "a", pushkey: "k" }] });
    });
});

describe("pausePhonePushers / resumePhonePushers", () => {
    it("pauses phone pushers, remembers them, and switches them back on", async () => {
        const pushers = [phone("a"), phone("b")];
        const client = fakeClient(pushers);

        await pausePhonePushers(client);
        expect(pushers.map(enabledOf)).toEqual([false, false]);
        expect(client.stored().paused).toHaveLength(2);
        // The device id isn't sent back, and both enabled keys are.
        const sent = client.setPusher.mock.calls[0][0];
        expect(sent["org.matrix.msc3881.device_id"]).toBeUndefined();
        expect(sent.enabled).toBe(false);

        await resumePhonePushers(client);
        expect(pushers.map(enabledOf)).toEqual([true, true]);
        expect(client.stored().paused).toEqual([]);
    });

    it("leaves pushers that were already off, this session's own, and email pushers alone", async () => {
        const email = { ...phone("mail"), kind: "email" };
        const pushers = [phone("off", false), phone("own", true, "DESKTOP"), email];
        const client = fakeClient(pushers);

        await pausePhonePushers(client);
        expect(client.setPusher).not.toHaveBeenCalled();

        await resumePhonePushers(client);
        expect(pushers.map(enabledOf)).toEqual([false, true, true]);
    });

    it("switches the feature off and resumes straight away", async () => {
        const pushers = [phone("a")];
        const client = fakeClient(pushers);
        await pausePhonePushers(client);

        await setPhonePushPauseEnabled(client, false);
        expect(enabledOf(pushers[0])).toBe(true);
        expect(client.stored().enabled).toBe(false);
    });
});

describe("PhonePushPauser", () => {
    let now = 0;
    beforeEach(() => {
        vi.useFakeTimers();
        now = 1_000_000;
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    const advance = async (ms: number): Promise<void> => {
        now += ms;
        await vi.advanceTimersByTimeAsync(ms);
    };

    it("resumes pushers left paused by an earlier run when it starts", async () => {
        const pushers = [phone("a", false)];
        const client = fakeClient(pushers, { paused: [{ app_id: pushers[0].app_id, pushkey: "a" }] });
        const pauser = new PhonePushPauser(client, { inCall: () => false, now: () => now });
        await pauser.settled();
        expect(enabledOf(pushers[0])).toBe(true);
    });

    it("pauses on activity and resumes after being idle", async () => {
        const pushers = [phone("a")];
        const client = fakeClient(pushers);
        const pauser = new PhonePushPauser(client, { inCall: () => false, now: () => now });

        pauser.onActivity();
        await pauser.settled();
        expect(enabledOf(pushers[0])).toBe(false);

        // Still active a few minutes in: stays paused.
        await advance(IDLE_AFTER_MS - 1000);
        pauser.onActivity();
        await advance(IDLE_AFTER_MS - 1000);
        await pauser.settled();
        expect(enabledOf(pushers[0])).toBe(false);

        await advance(1000);
        await pauser.settled();
        expect(enabledOf(pushers[0])).toBe(true);
    });

    it("checks pushers again at most once a minute while active", async () => {
        const client = fakeClient([phone("a")]);
        const pauser = new PhonePushPauser(client, { inCall: () => false, now: () => now });
        await pauser.settled();
        const calls = (client.getPushers as ReturnType<typeof vi.fn>).mock.calls.length;

        pauser.onActivity();
        await advance(1000);
        pauser.onActivity();
        await pauser.settled();
        expect((client.getPushers as ReturnType<typeof vi.fn>).mock.calls.length).toBe(calls + 1);

        await advance(RECHECK_MS);
        pauser.onActivity();
        await pauser.settled();
        expect((client.getPushers as ReturnType<typeof vi.fn>).mock.calls.length).toBe(calls + 2);
    });

    it("keeps the phone quiet during a call", async () => {
        const pushers = [phone("a")];
        const client = fakeClient(pushers);
        let inCall = true;
        const pauser = new PhonePushPauser(client, { inCall: () => inCall, now: () => now });

        pauser.onActivity();
        await advance(IDLE_AFTER_MS * 3);
        await pauser.settled();
        expect(enabledOf(pushers[0])).toBe(false);

        inCall = false;
        await advance(RECHECK_MS);
        await pauser.settled();
        expect(enabledOf(pushers[0])).toBe(true);
    });

    it("does nothing when switched off, and resumes on stop", async () => {
        const pushers = [phone("a")];
        const off = fakeClient(pushers, { enabled: false });
        const idle = new PhonePushPauser(off, { inCall: () => false, now: () => now });
        idle.onActivity();
        await idle.settled();
        expect(off.setPusher).not.toHaveBeenCalled();

        const client = fakeClient(pushers);
        const pauser = new PhonePushPauser(client, { inCall: () => false, now: () => now });
        pauser.onActivity();
        await pauser.settled();
        expect(enabledOf(pushers[0])).toBe(false);
        await pauser.stop();
        expect(enabledOf(pushers[0])).toBe(true);
        pauser.onActivity();
        await pauser.settled();
        expect(enabledOf(pushers[0])).toBe(true);
    });
});

describe("startPhonePushPause", () => {
    afterEach(() => {
        delete (window as { electron?: unknown }).electron;
    });

    it("does nothing in the web app", () => {
        const client = fakeClient([phone("a")]);
        const supports = vi.fn().mockResolvedValue(true);
        Object.assign(client, { doesServerSupportUnstableFeature: supports });
        startPhonePushPause(client, () => false)();
        expect(supports).not.toHaveBeenCalled();
    });

    it("pauses on app activity in the desktop app when the server supports it", async () => {
        (window as { electron?: unknown }).electron = {};
        const pushers = [phone("a")];
        const client = fakeClient(pushers);
        Object.assign(client, { doesServerSupportUnstableFeature: vi.fn().mockResolvedValue(true) });
        const stop = startPhonePushPause(client, () => false);
        // Activity only counts once the server check has answered, so keep being active until it does.
        await vi.waitFor(() => {
            defaultDispatcher.dispatch({ action: Action.UserActivity }, true);
            expect(enabledOf(pushers[0])).toBe(false);
        });

        stop();
        await vi.waitFor(() => expect(enabledOf(pushers[0])).toBe(true));
    });
});
