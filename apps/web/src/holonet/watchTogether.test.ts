/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { parseWatchLink, reduceWatchEvents, START_DELAY_MS, votesNeeded, type WatchEvent } from "./watchTogether";

const VIDEO = "jNQXAC9IVRw";

/** Makes events that arrive a second apart, on a computer whose clock is 5 seconds behind the server's. */
function events(...list: [sender: string, content: Record<string, unknown>][]): WatchEvent[] {
    return list.map(([sender, content], i) => {
        const ts = 100_000 + i * 1000;
        return { id: `$${i}`, sender, ts, localTs: ts - 5000, content: { session: "s1", ...content } };
    });
}

const start = { action: "start", video_id: VIDEO, position_ms: 0 };
const vote = { action: "vote", end: true };

describe("parseWatchLink", () => {
    it.each([
        `https://www.youtube.com/watch?v=${VIDEO}`,
        `https://youtube.com/watch?list=abc&v=${VIDEO}`,
        `http://m.youtube.com/watch?v=${VIDEO}`,
        `https://music.youtube.com/watch?v=${VIDEO}`,
        `https://youtu.be/${VIDEO}?si=abc`,
        `https://www.youtube.com/shorts/${VIDEO}`,
        `https://www.youtube.com/live/${VIDEO}`,
        `https://www.youtube.com/embed/${VIDEO}`,
        `  youtu.be/${VIDEO} `,
    ])("reads %s", (link) => {
        expect(parseWatchLink(link)).toEqual({ videoId: VIDEO, position: 0 });
    });

    it.each([
        ["t=90", 90],
        ["t=1m5s", 65],
        ["start=30", 30],
        ["t=nonsense", 0],
    ])("starts at %s", (time, position) => {
        expect(parseWatchLink(`https://youtu.be/${VIDEO}?${time}`)).toEqual({ videoId: VIDEO, position });
    });

    it.each([
        "",
        "nonsense",
        "https://vimeo.com/12345",
        `https://youtube.com.evil.example/watch?v=${VIDEO}`,
        `javascript:alert("${VIDEO}")`,
        "https://www.youtube.com/@somechannel",
        "https://www.youtube.com/playlist?list=abc",
        "https://youtu.be/short",
        "https://www.youtube.com/watch?v=../../evil1",
    ])("refuses %j", (link) => {
        expect(parseWatchLink(link)).toBeNull();
    });
});

describe("reduceWatchEvents", () => {
    it("has nothing on without events", () => {
        expect(reduceWatchEvents([])).toBeNull();
    });

    it("starts a video after giving everyone time to load it, by this computer's clock", () => {
        expect(reduceWatchEvents(events(["@a", { ...start, position_ms: 60_000 }]))).toEqual({
            id: "s1",
            videoId: VIDEO,
            startedBy: "@a",
            playing: true,
            position: 60,
            anchorTs: 95_000 + START_DELAY_MS,
            voters: new Set(),
        });
    });

    it("follows the last pause, play or skip by anyone, in the server's order", () => {
        const list = events(
            ["@a", start],
            ["@b", { action: "playback", playing: false, position_ms: 10_500 }],
            ["@c", { action: "playback", playing: true, position_ms: 42_000 }],
        );
        expect(reduceWatchEvents(list.reverse())).toMatchObject({ playing: true, position: 42, anchorTs: 97_000 });
    });

    it("refuses another video while one is on, so it can't get around the vote", () => {
        const list = events(["@a", start], ["@b", { ...start, session: "s2", video_id: "aaaaaaaaaaa" }]);
        expect(reduceWatchEvents(list)).toMatchObject({ id: "s1", videoId: VIDEO });
    });

    it("ends a video once two different people voted, and lets another start", () => {
        const ended = events(["@a", start], ["@a", vote], ["@b", vote], ["@b", { action: "end", reason: "vote" }]);
        expect(reduceWatchEvents(ended)).toBeNull();
        const next = events(
            ["@a", start],
            ["@a", vote],
            ["@b", vote],
            ["@b", { action: "end", reason: "vote" }],
            ["@c", { ...start, session: "s2" }],
        );
        expect(reduceWatchEvents(next)).toMatchObject({ id: "s2", startedBy: "@c", voters: new Set() });
    });

    it("doesn't end it when one person votes twice, or takes their vote back", () => {
        const end = { action: "end", reason: "vote" };
        expect(reduceWatchEvents(events(["@a", start], ["@a", vote], ["@a", vote], ["@a", end]))).not.toBeNull();
        const back = events(
            ["@a", start],
            ["@a", vote],
            ["@a", { action: "vote", end: false }],
            ["@b", vote],
            ["@b", end],
        );
        expect(reduceWatchEvents(back)?.voters).toEqual(new Set(["@b"]));
    });

    it.each(["alone", "finished"])("ends a video that is %s without votes", (reason) => {
        expect(reduceWatchEvents(events(["@a", start], ["@b", { action: "end", reason }]))).toBeNull();
    });

    it("only lets whoever started a video say it failed", () => {
        const failed = { action: "end", reason: "failed" };
        expect(reduceWatchEvents(events(["@a", start], ["@b", failed]))).not.toBeNull();
        expect(reduceWatchEvents(events(["@a", start], ["@a", failed]))).toBeNull();
    });

    it("skips events that make no sense or belong to another video", () => {
        const list = events(
            ["@a", { ...start, video_id: "<script>" }],
            ["@a", { ...start, position_ms: -1 }],
            ["@a", { ...start, session: 5 }],
            ["@a", start],
            ["@b", { action: "playback", playing: "yes", position_ms: 5 }],
            ["@b", { action: "playback", playing: false, position_ms: Infinity }],
            ["@b", { action: "playback", playing: false, position_ms: 5, session: "other" }],
            ["@b", { action: "end", reason: "because" }],
        );
        expect(reduceWatchEvents(list)).toMatchObject({ playing: true, position: 0 });
    });
});

describe("votesNeeded", () => {
    it("is two, or one when you're alone", () => {
        expect([0, 1, 2, 3, 10].map(votesNeeded)).toEqual([1, 1, 2, 2, 2]);
    });
});
