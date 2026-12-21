/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { DEFINITIONS, addToStat, isGifMessage, normaliseRecord } from "../src/achievements.js";

describe("isGifMessage", () => {
    it("counts GIF images", () => {
        assert.equal(isGifMessage({ msgtype: "m.image", body: "x", info: { mimetype: "image/gif" } }), true);
        assert.equal(isGifMessage({ msgtype: "m.image", body: "funny.GIF" }), true);
    });
    it("ignores other images, other messages and edits", () => {
        assert.equal(isGifMessage({ msgtype: "m.image", body: "a.gif", info: { mimetype: "image/png" } }), false);
        assert.equal(isGifMessage({ msgtype: "m.text", body: "look a.gif" }), false);
        assert.equal(
            isGifMessage({
                "msgtype": "m.image",
                "info": { mimetype: "image/gif" },
                "m.relates_to": { rel_type: "m.replace", event_id: "$a" },
            }),
            false,
        );
        assert.equal(isGifMessage(undefined), false);
    });
});

describe("addToStat", () => {
    it("has GIF achievements at 5, 20, 100 and 500", () => {
        assert.deepEqual(
            DEFINITIONS.achievements.filter((a) => a.stat === "gifsSent").map((a) => a.threshold),
            [5, 20, 100, 500],
        );
    });
    it("has call achievements at 60, 600, 3000 and 12000 minutes", () => {
        assert.deepEqual(
            DEFINITIONS.achievements.filter((a) => a.stat === "callMinutes").map((a) => a.threshold),
            [60, 600, 3000, 12000],
        );
    });
    it("unlocks on the fifth GIF and only once", () => {
        let record = { stats: { gifsSent: 4 }, unlocked: {} };
        let result = addToStat(record, "gifsSent", 1, 1000);
        assert.deepEqual(
            result.newlyUnlocked.map((a) => a.id),
            ["gifs_5"],
        );
        assert.deepEqual(result.record, { stats: { gifsSent: 5 }, unlocked: { gifs_5: 1000 } });
        assert.deepEqual(record.stats.gifsSent, 4, "input is not changed");
        result = addToStat(result.record, "gifsSent", 1, 2000);
        assert.deepEqual(result.newlyUnlocked, []);
        assert.equal(result.record.unlocked.gifs_5, 1000);
    });
    it("can unlock several at once", () => {
        const result = addToStat({ stats: { gifsSent: 499 }, unlocked: {} }, "gifsSent", 1, 5);
        assert.deepEqual(
            result.newlyUnlocked.map((a) => a.id),
            ["gifs_5", "gifs_20", "gifs_100", "gifs_500"],
        );
    });
});

describe("normaliseRecord", () => {
    it("drops bad values", () => {
        assert.deepEqual(normaliseRecord({ stats: { gifsSent: 3.7, x: -1, y: "5" }, unlocked: { a: 1, b: "x" } }), {
            stats: { gifsSent: 3 },
            unlocked: { a: 1 },
        });
        assert.deepEqual(normaliseRecord(null), { stats: {}, unlocked: {} });
    });
});
