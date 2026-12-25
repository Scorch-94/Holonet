/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterEach, describe, expect, it, vi } from "vitest";

import {
    type CallMediaEvent,
    fetchYouTubeDetails,
    MAX_SONGS,
    MUSIC_EVENT_TYPE,
    type MusicQueue,
    reduceMusicEvents,
} from "./musicQueue";
import { START_DELAY_MS, WATCH_EVENT_TYPE } from "./watchTogether";

const VIDEO = "jNQXAC9IVRw";
const START = START_DELAY_MS / 1000;

type Step = [second: number, sender: string, content: Record<string, unknown>, type?: string];

/** Runs events that arrive at the given seconds, on a computer whose clock is 5 seconds behind the server's. */
function run(...steps: Step[]): MusicQueue {
    return reduceMusicEvents(
        steps.map(([second, sender, content, type = MUSIC_EVENT_TYPE], i): CallMediaEvent => {
            const ts = 100_000 + second * 1000;
            return { id: `$${String(i).padStart(4, "0")}`, type, sender, ts, localTs: ts - 5000, content };
        }),
    );
}
const localTime = (second: number): number => 95_000 + second * 1000;
const add = (song: string, title?: unknown): Record<string, unknown> => ({
    action: "add",
    song,
    video_id: VIDEO,
    title,
});
const playback = (song: string, playing: unknown): Record<string, unknown> => ({ action: "playback", song, playing });
const vote = (song: string, skip = true): Record<string, unknown> => ({ action: "vote", song, skip });
const remove = (song: string, reason: string): Record<string, unknown> => ({ action: "remove", song, reason });
const names = (queue: MusicQueue): string[] => queue.songs.map(({ id }) => id);

describe("reduceMusicEvents", () => {
    it("plays the first song after a moment to load, and queues the rest in order", () => {
        const queue = run([0, "@a", add("one", "First")], [5, "@b", add("two")], [9, "@a", add("three")]);
        expect(queue).toMatchObject({ playing: true, waiting: false, position: 0, anchorTs: localTime(START) });
        expect(queue.songs[0]).toEqual({ id: "one", videoId: VIDEO, title: "First", addedBy: "@a" });
        expect(names(queue)).toEqual(["one", "two", "three"]);
    });

    it("skips broken and repeated songs", () => {
        const queue = run(
            [0, "@a", { ...add("bad"), video_id: "../../evil1" }],
            [1, "@a", { ...add("x"), song: 5 }],
            [2, "@a", add("one", { not: "a title" })],
            [3, "@b", add("one")],
            [4, "@b", { action: "nonsense", song: "one" }],
        );
        expect(queue.songs).toEqual([{ id: "one", videoId: VIDEO, title: "", addedBy: "@a" }]);
    });

    it("doesn't grow forever", () => {
        const steps = Array.from({ length: MAX_SONGS + 5 }, (_, i): Step => [i, "@a", add(`s${i}`)]);
        expect(run(...steps).songs).toHaveLength(MAX_SONGS);
    });

    it("keeps its place while paused", () => {
        const paused: Step[] = [
            [0, "@a", add("one")],
            [START + 10, "@b", playback("one", false)],
        ];
        expect(run(...paused)).toMatchObject({ playing: false, position: 10 });
        // A second pause and a broken one change nothing
        expect(run(...paused, [20, "@a", playback("one", false)], [21, "@a", playback("one", "yes")])).toMatchObject({
            playing: false,
            position: 10,
        });
        expect(run(...paused, [60, "@a", playback("one", true)])).toMatchObject({
            playing: true,
            position: 10,
            anchorTs: localTime(60),
        });
    });

    it("waits while a video is on, and picks up where it was", () => {
        const video: Step = [
            START + 20,
            "@b",
            { session: "v", action: "start", video_id: VIDEO, position_ms: 0 },
            WATCH_EVENT_TYPE,
        ];
        const during = run([0, "@a", add("one")], video, [40, "@a", add("two")]);
        expect(during).toMatchObject({ waiting: true, playing: true, position: 20 });
        expect(names(during)).toEqual(["one", "two"]);

        const end: Step = [500, "@b", { session: "v", action: "end", reason: "finished" }, WATCH_EVENT_TYPE];
        const resumed = { waiting: false, position: 20, anchorTs: localTime(500 + START) };
        expect(run([0, "@a", add("one")], video, end)).toMatchObject(resumed);
        // Also when someone paused and resumed the music in the meantime
        expect(
            run(
                [0, "@a", add("one")],
                video,
                [100, "@a", playback("one", false)],
                [200, "@a", playback("one", true)],
                end,
            ),
        ).toMatchObject(resumed);
    });

    it("skips with two votes, and starts the next song from the beginning", () => {
        const steps: Step[] = [
            [0, "@a", add("one")],
            [1, "@a", add("two")],
            [10, "@b", vote("one")],
            [11, "@b", remove("one", "vote")],
        ];
        expect(names(run(...steps))).toEqual(["one", "two"]);
        const skipped = run(...steps, [12, "@c", vote("one")], [13, "@c", remove("one", "vote")]);
        expect(names(skipped)).toEqual(["two"]);
        expect(skipped).toMatchObject({ playing: true, position: 0, anchorTs: localTime(13 + START) });
        expect(skipped.voters.size).toBe(0);
        // A vote can be taken back
        expect(
            names(
                run(
                    ...steps,
                    [12, "@b", vote("one", false)],
                    [13, "@c", vote("one")],
                    [14, "@c", remove("one", "vote")],
                ),
            ),
        ).toEqual(["one", "two"]);
    });

    it("lets only the person who added a song take it out, without disturbing the one that's on", () => {
        const steps: Step[] = [
            [0, "@a", add("one")],
            [1, "@b", add("two")],
            [2, "@a", remove("two", "owner")],
        ];
        expect(names(run(...steps))).toEqual(["one", "two"]);
        const removed = run(...steps, [9, "@b", remove("two", "owner")]);
        expect(names(removed)).toEqual(["one"]);
        expect(removed.anchorTs).toBe(localTime(START));
        expect(names(run(...steps, [9, "@a", remove("one", "owner")]))).toEqual(["two"]);
    });

    it("moves on once when everyone says the song finished", () => {
        const queue = run(
            [0, "@a", add("one")],
            [1, "@a", add("two")],
            [60, "@a", remove("one", "finished")],
            [60, "@b", remove("one", "finished")],
            // Not on yet
            [61, "@b", remove("three", "finished")],
        );
        expect(names(queue)).toEqual(["two"]);
        expect(names(run([0, "@a", add("one")], [1, "@a", add("two")], [2, "@b", remove("two", "finished")]))).toEqual([
            "one",
            "two",
        ]);
    });

    it("drops a song that won't play for whoever added it, or for two people", () => {
        const failed = { action: "failed", song: "one" };
        expect(names(run([0, "@a", add("one")], [1, "@a", failed]))).toEqual([]);
        expect(names(run([0, "@a", add("one")], [1, "@b", failed], [2, "@b", failed]))).toEqual(["one"]);
        expect(names(run([0, "@a", add("one")], [1, "@b", failed], [2, "@c", failed]))).toEqual([]);
    });

    it("can be emptied, and then starts afresh", () => {
        const queue = run(
            [0, "@a", add("one")],
            [1, "@a", playback("one", false)],
            [2, "@a", { action: "clear" }],
            [50, "@a", add("two")],
        );
        expect(names(queue)).toEqual(["two"]);
        expect(queue).toMatchObject({ playing: true, position: 0, anchorTs: localTime(50 + START) });
    });
});

describe("fetchYouTubeDetails", () => {
    afterEach(() => vi.unstubAllGlobals());

    it.each([
        [
            "the name",
            { ok: true, status: 200, json: async () => ({ title: "Duel" }) },
            { playable: true, title: "Duel" },
        ],
        ["no name", { ok: true, status: 200, json: async () => ({ title: 5 }) }, { playable: true }],
        ["a video that doesn't exist", { ok: false, status: 404 }, { playable: false }],
        ["a video that only plays on YouTube", { ok: false, status: 401 }, { playable: false }],
        ["trouble at YouTube", { ok: false, status: 503 }, { playable: true }],
    ])("handles %s", async (_name, response, expected) => {
        const fetch = vi.fn().mockResolvedValue(response);
        vi.stubGlobal("fetch", fetch);
        expect(await fetchYouTubeDetails(VIDEO)).toEqual(expected);
        expect(fetch.mock.calls[0][0]).toContain(encodeURIComponent(`watch?v=${VIDEO}`));
    });

    it("still tries the song when YouTube can't be asked", async () => {
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
        expect(await fetchYouTubeDetails(VIDEO)).toEqual({ playable: true });
    });
});
