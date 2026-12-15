/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { AchievementTracker } from "../src/tracker.js";

const TYPE = "cloud.trevors.holonet.achievements";
const ROOM = "!achievements:server";
const gif = (id, sender = "@alice:server", ts = 2000) => ({
    event_id: id,
    sender,
    origin_server_ts: ts,
    content: { msgtype: "m.image", body: "a.gif", info: { mimetype: "image/gif" } },
});

function makeTracker(state = []) {
    const sent = [];
    const client = {
        getRoomState: async () => state,
        sendStateEvent: async (roomId, type, key, content) => {
            sent.push({ roomId, type, key, content });
            return "$x";
        },
    };
    const tracker = new AchievementTracker({ client, roomId: ROOM, botUserId: "@bot:server", countFrom: 1000 });
    return { tracker, sent };
}

describe("AchievementTracker", () => {
    it("loads saved progress and adds to it", async () => {
        const { tracker, sent } = makeTracker([
            { type: TYPE, state_key: "@alice:server", content: { stats: { gifsSent: 4 }, unlocked: {} } },
            { type: "m.room.name", state_key: "", content: { name: "x" } },
        ]);
        await tracker.load();
        await tracker.onMessage("!general:server", gif("$1"));
        assert.equal(sent.length, 1);
        assert.equal(sent[0].roomId, ROOM);
        assert.equal(sent[0].type, TYPE);
        assert.equal(sent[0].key, "@alice:server");
        assert.equal(sent[0].content.stats.gifsSent, 5);
        assert.ok(sent[0].content.unlocked.gifs_5);
    });

    it("ignores old events, repeats, the bot, the achievements room and non-GIFs", async () => {
        const { tracker, sent } = makeTracker();
        await tracker.load();
        await tracker.onMessage("!general:server", gif("$old", "@alice:server", 500));
        await tracker.onMessage("!general:server", gif("$bot", "@bot:server"));
        await tracker.onMessage(ROOM, gif("$inroom"));
        await tracker.onMessage("!general:server", { ...gif("$text"), content: { msgtype: "m.text", body: "hi" } });
        await tracker.onMessage("!general:server", gif("$1"));
        await tracker.onMessage("!general:server", gif("$1"));
        assert.equal(sent.length, 1);
        assert.equal(sent[0].content.stats.gifsSent, 1);
    });

    it("keeps counts in order when GIFs arrive together, and after a failed save", async () => {
        const { tracker, sent } = makeTracker();
        let fail = true;
        const send = tracker.client.sendStateEvent;
        tracker.client.sendStateEvent = async (...args) => {
            if (fail) {
                fail = false;
                throw new Error("offline");
            }
            return send(...args);
        };
        await tracker.load();
        await assert.rejects(tracker.onMessage("!r:server", gif("$1")));
        await Promise.all([tracker.onMessage("!r:server", gif("$2")), tracker.onMessage("!r:server", gif("$3"))]);
        assert.deepEqual(
            sent.map((s) => s.content.stats.gifsSent),
            [2, 3],
        );
    });
});
