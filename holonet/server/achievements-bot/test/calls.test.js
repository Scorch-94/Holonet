/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { CALL_MEMBER_EVENT_TYPE, CallTimeTracker, parseMembership } from "../src/calls.js";

const MIN = 60 * 1000;
const ROOM = "!general:server";

/** A device joining (or refreshing) a call. */
const join = (ts, { sender = "@alice:server", device = "DEV", created, expires } = {}) => ({
    type: CALL_MEMBER_EVENT_TYPE,
    state_key: `_${sender}_${device}_m.call`,
    sender,
    origin_server_ts: ts,
    content: {
        application: "m.call",
        call_id: "",
        scope: "m.room",
        device_id: device,
        focus_active: { type: "livekit", focus_selection: "oldest_membership" },
        foci_preferred: [],
        ...(created !== undefined ? { created_ts: created } : {}),
        ...(expires !== undefined ? { expires } : {}),
    },
});
/** A device leaving a call. */
const leave = (ts, { sender = "@alice:server", device = "DEV" } = {}) => ({
    type: CALL_MEMBER_EVENT_TYPE,
    state_key: `_${sender}_${device}_m.call`,
    sender,
    origin_server_ts: ts,
    content: {},
});

function makeCalls({ countFrom = 0, saved = null, state = {} } = {}) {
    const recorded = [];
    const clock = { now: 0 };
    let stored = saved;
    const tracker = new CallTimeTracker({
        record: async (userId, stat, amount) => recorded.push({ userId, stat, amount }),
        getMembership: async (roomId, stateKey) => state[`${roomId}|${stateKey}`] ?? null,
        store: { load: () => stored, save: (data) => (stored = structuredClone(data)) },
        countFrom,
        now: () => clock.now,
    });
    // Like the server: every membership event also becomes the room's current state.
    const calls = {
        onMembershipEvent: (roomId, event) => {
            state[`${roomId}|${event.state_key}`] = event;
            return tracker.onMembershipEvent(roomId, event);
        },
        addRoomState: (roomId, events) => {
            for (const event of events) state[`${roomId}|${event.state_key}`] = event;
            return tracker.addRoomState(roomId, events);
        },
        tick: () => tracker.tick(),
    };
    const total = (userId = "@alice:server") =>
        recorded.filter((r) => r.userId === userId && r.stat === "callMinutes").reduce((n, r) => n + r.amount, 0);
    return { calls, recorded, clock, total, stored: () => stored, state };
}

describe("parseMembership", () => {
    it("reads joins and ignores leaves", () => {
        assert.deepEqual(parseMembership(join(1000)), {
            userId: "@alice:server",
            start: 1000,
            expiresAt: 1000 + 4 * 60 * MIN,
        });
        assert.equal(parseMembership(join(5000, { created: 1000 })).start, 1000);
        assert.equal(parseMembership(join(1000, { expires: 10 * MIN })).expiresAt, 1000 + 10 * MIN);
        assert.equal(parseMembership(leave(1000)), null);
        assert.equal(parseMembership(null), null);
    });
});

describe("CallTimeTracker", () => {
    it("adds whole minutes when someone leaves", async () => {
        const { calls, clock, total } = makeCalls();
        await calls.onMembershipEvent(ROOM, join(0));
        clock.now = 25 * MIN + 30 * 1000;
        await calls.onMembershipEvent(ROOM, leave(clock.now));
        assert.equal(total(), 25);
    });

    it("saves minutes during long calls without counting them twice", async () => {
        const { calls, clock, total, recorded } = makeCalls();
        await calls.onMembershipEvent(ROOM, join(0));
        clock.now = 10 * MIN;
        await calls.onMembershipEvent(ROOM, join(clock.now, { created: 0 })); // refresh
        await calls.tick();
        assert.equal(total(), 10);
        clock.now = 61 * MIN;
        await calls.tick();
        assert.equal(total(), 61);
        await calls.onMembershipEvent(ROOM, leave(70 * MIN));
        assert.equal(total(), 70);
        assert.deepEqual(
            recorded.map((r) => r.amount),
            [10, 51, 9],
        );
    });

    it("counts someone on two devices or in two calls once", async () => {
        const { calls, clock, total } = makeCalls();
        await calls.onMembershipEvent(ROOM, join(0, { device: "PC" }));
        await calls.onMembershipEvent("!other:server", join(5 * MIN, { device: "PHONE" }));
        await calls.onMembershipEvent(ROOM, leave(20 * MIN, { device: "PC" }));
        assert.equal(total(), 0, "still in a call");
        clock.now = 30 * MIN;
        await calls.onMembershipEvent("!other:server", leave(30 * MIN, { device: "PHONE" }));
        assert.equal(total(), 30);
    });

    it("counts each person separately", async () => {
        const { calls, total } = makeCalls();
        await calls.onMembershipEvent(ROOM, join(0));
        await calls.onMembershipEvent(ROOM, join(MIN, { sender: "@bob:server" }));
        await calls.onMembershipEvent(ROOM, leave(11 * MIN, { sender: "@bob:server" }));
        await calls.onMembershipEvent(ROOM, leave(15 * MIN));
        assert.equal(total("@bob:server"), 10);
        assert.equal(total(), 15);
    });

    it("doesn't count time before the bot started", async () => {
        const { calls, total } = makeCalls({ countFrom: 50 * MIN });
        await calls.onMembershipEvent(ROOM, join(0));
        await calls.onMembershipEvent(ROOM, leave(60 * MIN));
        assert.equal(total(), 10);
    });

    it("stops counting when a membership expires", async () => {
        const { calls, clock, total } = makeCalls();
        await calls.onMembershipEvent(ROOM, join(0, { expires: 30 * MIN }));
        clock.now = 120 * MIN;
        await calls.tick();
        assert.equal(total(), 30);
        clock.now = 200 * MIN;
        await calls.tick();
        assert.equal(total(), 30);
    });

    it("closes calls the bot missed the end of", async () => {
        const { calls, clock, total, state } = makeCalls();
        const event = join(0);
        await calls.onMembershipEvent(ROOM, event);
        state[`${ROOM}|${event.state_key}`] = leave(12 * MIN);
        clock.now = 40 * MIN;
        await calls.tick();
        assert.equal(total(), 12);
    });

    it("picks up calls already going and carries on after a restart", async () => {
        const first = makeCalls();
        await first.calls.addRoomState(ROOM, [join(0), { type: "m.room.name", state_key: "", content: {} }]);
        first.clock.now = 20 * MIN;
        await first.calls.tick();
        assert.equal(first.total(), 20);

        // Restart: the saved state comes back and the same membership is still in the room.
        const second = makeCalls({ saved: first.stored() });
        await second.calls.addRoomState(ROOM, [join(0)]);
        await second.calls.onMembershipEvent(ROOM, leave(45 * MIN));
        assert.equal(second.total(), 25, "only the minutes not saved before the restart");
    });

    it("ignores other events", async () => {
        const { calls, total } = makeCalls();
        await calls.onMembershipEvent(ROOM, { type: "m.room.message", state_key: "", content: {} });
        await calls.onMembershipEvent(ROOM, leave(5 * MIN));
        await calls.tick();
        assert.equal(total(), 0);
    });
});
