/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { EventEmitter } from "events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MatrixClient, MatrixEvent, RoomEvent } from "matrix-js-sdk/src/matrix";

import {
    addMusic,
    MUSIC_CLASS,
    WATCHING_CLASS,
    startWatching,
    WatchTogether,
    type WatchView,
} from "./watchTogetherBridge";
import { MUSIC_EVENT_TYPE } from "./musicQueue";
import { WATCH_EVENT_TYPE } from "./watchTogether";
import { type Call, CallEvent } from "../models/Call";
import { type CallStore, CallStoreEvent } from "../stores/CallStore";
import { type VoiceControls, VoiceControlsEvent } from "./voiceControls";

const ROOM = "!voice:trevors.cloud";
const ME = "@me:trevors.cloud";
const OTHER = "@other:trevors.cloud";
const THIRD = "@third:trevors.cloud";
const LINK = "https://youtu.be/jNQXAC9IVRw";

type FakeCall = Call & { setPeople: (...userIds: string[]) => void };

function makeCall(...userIds: string[]): FakeCall {
    const people = (ids: string[]): Map<object, Set<string>> =>
        new Map(ids.map((userId) => [{ userId }, new Set(["DEVICE"])]));
    const call = Object.assign(new EventEmitter(), { roomId: ROOM, participants: people(userIds) });
    return Object.assign(call, {
        setPeople: (...ids: string[]) => {
            call.participants = people(ids);
            call.emit(CallEvent.Participants);
        },
    }) as unknown as FakeCall;
}

describe("WatchTogether", () => {
    let client: MatrixClient;
    let store: CallStore & { connect: (...calls: Call[]) => void };
    let controls: VoiceControls & { deafened: boolean };
    let watch: WatchTogether;
    let view: WatchView;
    let history: object[];
    let nextId = 0;
    const sendEvent = vi.fn();

    function raw(sender: string, content: object, ageMs = 0, type: string = WATCH_EVENT_TYPE): object {
        return {
            event_id: `$${nextId++}`,
            room_id: ROOM,
            type,
            sender,
            content: type === WATCH_EVENT_TYPE ? { session: "s1", ...content } : content,
            // Later events are always newer, even within the same millisecond
            origin_server_ts: Date.now() - ageMs + nextId,
            unsigned: { age: ageMs },
        };
    }

    function arrive(sender: string, content: object, type?: string): void {
        const event = new MatrixEvent(raw(sender, content, 0, type));
        client.emit(RoomEvent.Timeline, event, { roomId: ROOM } as any, false, false, { liveEvent: true } as any);
    }

    const start = { action: "start", video_id: "jNQXAC9IVRw", position_ms: 0 };
    const vote = { action: "vote", end: true };

    beforeEach(() => {
        history = [];
        // Like the server, send our own events back to us
        sendEvent.mockReset().mockImplementation(async (_room, type, content) => arrive(ME, content, type));
        vi.stubGlobal(
            "fetch",
            vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ title: "Duel" }) }),
        );
        client = Object.assign(new EventEmitter(), {
            getSafeUserId: () => ME,
            getRoom: () => ({ getMember: (id: string) => (id === OTHER ? { name: "Teeps" } : null) }),
            sendEvent,
            getEventMapper: () => (event: object) => new MatrixEvent(event),
            decryptEventIfNeeded: vi.fn().mockResolvedValue(undefined),
            createMessagesRequest: vi.fn().mockImplementation(async () => ({ chunk: history })),
        }) as unknown as MatrixClient;
        let connected = new Set<Call>();
        store = new EventEmitter() as unknown as typeof store;
        Object.defineProperty(store, "connectedCalls", { get: () => connected });
        store.connect = (...calls) => {
            connected = new Set(calls);
            store.emit(CallStoreEvent.ConnectedCalls, connected, new Set());
        };
        controls = Object.assign(new EventEmitter(), { deafened: false }) as unknown as typeof controls;
        watch = new WatchTogether(client, store, controls);
        watch.subscribe(ROOM, (v) => (view = v));
    });

    afterEach(() => {
        watch.destroy();
        vi.unstubAllGlobals();
    });

    /** Lets the history request and everything after it finish. */
    const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

    async function join(...others: string[]): Promise<FakeCall> {
        const call = makeCall(ME, ...others);
        store.connect(call);
        await settle();
        return call;
    }

    it("needs you to be in the call", async () => {
        expect(view).toMatchObject({ canStart: false, video: null });
        await expect(watch.start(ROOM, LINK)).rejects.toThrow("Join the call in this room first");
        expect(sendEvent).not.toHaveBeenCalled();
    });

    it("starts a video for everyone, with whole milliseconds", async () => {
        await join(OTHER);
        expect(view.canStart).toBe(true);
        await watch.start(ROOM, `${LINK}?t=1m`);
        expect(sendEvent).toHaveBeenCalledWith(
            ROOM,
            WATCH_EVENT_TYPE,
            expect.objectContaining({ action: "start", video_id: "jNQXAC9IVRw", position_ms: 60_000 }),
        );
        expect(view.canStart).toBe(false);
        expect(view.video).toMatchObject({ startedByYou: true, playing: true, position: 60, votes: 0, votesNeeded: 2 });
        expect(document.body.classList.contains(WATCHING_CLASS)).toBe(true);

        await watch.setPlayback(ROOM, false, 61.23456);
        expect(sendEvent).toHaveBeenLastCalledWith(
            ROOM,
            WATCH_EVENT_TYPE,
            expect.objectContaining({ action: "playback", playing: false, position_ms: 61_235 }),
        );
        expect(view.video).toMatchObject({ playing: false, position: 61.235 });
    });

    it("refuses bad links and a second video", async () => {
        await join(OTHER);
        await expect(watch.start(ROOM, "https://vimeo.com/1")).rejects.toThrow("isn't a link to a YouTube video");
        arrive(OTHER, start);
        await expect(watch.start(ROOM, LINK)).rejects.toThrow("already playing");
        expect(sendEvent).not.toHaveBeenCalled();
    });

    it("says so when sending fails", async () => {
        await join(OTHER);
        sendEvent.mockRejectedValue(new Error("offline"));
        await expect(watch.start(ROOM, LINK)).rejects.toThrow("didn't reach the others");
    });

    it("keeps playing with one vote and ends with two", async () => {
        await join(OTHER, THIRD);
        arrive(OTHER, start);
        expect(view.video).toMatchObject({ startedBy: "Teeps", startedByYou: false });
        arrive(OTHER, vote);
        expect(view.video).toMatchObject({ votes: 1, votesNeeded: 2, youVoted: false });
        await watch.vote(ROOM, true);
        await settle();
        expect(sendEvent).toHaveBeenLastCalledWith(ROOM, WATCH_EVENT_TYPE, {
            session: "s1",
            action: "end",
            reason: "vote",
        });
        expect(view).toMatchObject({ canStart: true, video: null });
        expect(document.body.classList.contains(WATCHING_CLASS)).toBe(false);
    });

    it("lets you take your vote back", async () => {
        await join(OTHER);
        arrive(OTHER, start);
        await watch.vote(ROOM, true);
        expect(view.video).toMatchObject({ votes: 1, youVoted: true });
        await watch.vote(ROOM, false);
        expect(view.video).toMatchObject({ votes: 0, youVoted: false });
    });

    it("stops counting the vote of someone who left the call", async () => {
        const call = await join(OTHER, THIRD);
        arrive(OTHER, start);
        arrive(OTHER, vote);
        call.setPeople(ME, THIRD);
        expect(view.video).toMatchObject({ votes: 0, votesNeeded: 2 });
        await watch.vote(ROOM, true);
        await settle();
        expect(view.video).toMatchObject({ votes: 1 });
    });

    it("needs only your vote when you're alone, also when the others leave after you voted", async () => {
        const call = await join(OTHER);
        arrive(OTHER, start);
        await watch.vote(ROOM, true);
        expect(view.video).not.toBeNull();
        call.setPeople(ME);
        await settle();
        expect(sendEvent).toHaveBeenLastCalledWith(ROOM, WATCH_EVENT_TYPE, {
            session: "s1",
            action: "end",
            reason: "alone",
        });
        expect(view.video).toBeNull();
    });

    it("finds a video that was on before you joined, at the right spot", async () => {
        history = [
            raw(OTHER, { action: "playback", playing: true, position_ms: 30_000 }, 60_000),
            raw(OTHER, start, 90_000),
        ];
        await join(OTHER);
        expect(view.video).toMatchObject({ playing: true, position: 30 });
        expect(Date.now() - view.video!.anchorTs).toBeGreaterThanOrEqual(60_000);
        expect(Date.now() - view.video!.anchorTs).toBeLessThan(61_000);
        expect(client.createMessagesRequest).toHaveBeenCalledTimes(1);
    });

    it("looks further back until it finds the start", async () => {
        const pages = [
            [raw(OTHER, { action: "playback", playing: false, position_ms: 5000 }, 1000)],
            [raw(OTHER, start, 9000)],
        ];
        vi.mocked(client.createMessagesRequest)
            .mockResolvedValueOnce({ chunk: pages[0], start: "a", end: "b" } as any)
            .mockResolvedValueOnce({ chunk: pages[1], start: "b", end: "c" } as any);
        await join(OTHER);
        // Two pages for the video, and one more in case there's music from before it
        expect(client.createMessagesRequest).toHaveBeenCalledTimes(3);
        expect(view.video).toMatchObject({ playing: false, position: 5 });
    });

    it("clears a video that was left behind in an empty call", async () => {
        history = [raw(OTHER, start, 90_000)];
        await join();
        expect(sendEvent).toHaveBeenCalledWith(ROOM, WATCH_EVENT_TYPE, {
            session: "s1",
            action: "end",
            reason: "alone",
        });
        expect(view.video).toBeNull();
    });

    it("ends a finished video once, and only that one", async () => {
        await join(OTHER);
        arrive(OTHER, start);
        await watch.ended(ROOM, "older", "finished");
        expect(sendEvent).not.toHaveBeenCalled();
        await Promise.all([watch.ended(ROOM, "s1", "finished"), watch.ended(ROOM, "s1", "finished")]);
        expect(sendEvent).toHaveBeenCalledTimes(1);
        expect(view.video).toBeNull();
    });

    it("silences the video while you're deafened", () => {
        expect(view.silenced).toBe(false);
        controls.deafened = true;
        controls.emit(VoiceControlsEvent.Change);
        expect(view.silenced).toBe(true);
    });

    it("forgets the video when you leave, and ignores other rooms", async () => {
        await join(OTHER);
        arrive(OTHER, start);
        store.connect();
        expect(view).toMatchObject({ canStart: false, video: null });
        arrive(OTHER, { ...start, session: "s2" });
        expect(view.video).toBeNull();
    });

    describe("music", () => {
        const add = (song: string, first = false): object => ({ action: "add", song, video_id: "jNQXAC9IVRw", first });
        const sent = (): object => sendEvent.mock.calls.at(-1)![2];
        const songs = (): string[] =>
            [view.music.current, ...view.music.upNext].flatMap((song) => (song ? [song.song] : []));

        it("needs you to be in the call, and a real link", async () => {
            await expect(watch.addSong(ROOM, LINK)).rejects.toThrow("then add the song");
            await join(OTHER);
            await expect(watch.addSong(ROOM, "https://vimeo.com/1")).rejects.toThrow("isn't a link to a YouTube video");
            vi.mocked(fetch).mockResolvedValue({ ok: false, status: 401 } as any);
            await expect(watch.addSong(ROOM, LINK)).rejects.toThrow("only plays on YouTube itself");
            await expect(watch.setMusicPlaying(ROOM, false)).rejects.toThrow("already ended");
            expect(sendEvent).not.toHaveBeenCalled();
        });

        it("adds songs with their names, playing the first and queueing the next", async () => {
            await join(OTHER);
            await watch.addSong(ROOM, LINK);
            expect(sendEvent).toHaveBeenCalledWith(ROOM, MUSIC_EVENT_TYPE, {
                action: "add",
                song: expect.any(String),
                video_id: "jNQXAC9IVRw",
                title: "Duel",
                first: true,
            });
            expect(view.music.current).toMatchObject({
                title: "Duel",
                addedByYou: true,
                playing: true,
                votesNeeded: 2,
            });
            expect(document.body.classList.contains(MUSIC_CLASS)).toBe(true);
            await watch.addSong(ROOM, LINK);
            expect(sent()).toMatchObject({ first: false });
            expect(view.music.upNext).toHaveLength(1);
            // Videos are separate
            expect(view).toMatchObject({ video: null, canStart: true });
            await watch.setMusicPlaying(ROOM, false);
            expect(view.music.current).toMatchObject({ playing: false });
        });

        it("waits while a video is on", async () => {
            await join(OTHER);
            arrive(OTHER, add("m1", true), MUSIC_EVENT_TYPE);
            arrive(OTHER, start);
            expect(view.music).toMatchObject({ waiting: true, current: { song: "m1", addedBy: "Teeps" } });
            expect(document.body.classList.contains(MUSIC_CLASS)).toBe(false);
            arrive(OTHER, { action: "end", reason: "finished" });
            expect(view.music.waiting).toBe(false);
        });

        it("skips with two votes, or your own song straight away", async () => {
            await join(OTHER, THIRD);
            for (const id of ["m1", "m2"]) arrive(OTHER, add(id), MUSIC_EVENT_TYPE);
            arrive(THIRD, { action: "vote", song: "m1", skip: true }, MUSIC_EVENT_TYPE);
            expect(view.music.current).toMatchObject({ song: "m1", votes: 1 });
            await watch.voteSkip(ROOM, true);
            await settle();
            expect(sent()).toEqual({ action: "remove", song: "m1", reason: "vote" });
            expect(songs()).toEqual(["m2"]);

            await watch.addSong(ROOM, LINK);
            await watch.removeSong(ROOM, songs()[1]);
            expect(sent()).toMatchObject({ reason: "owner" });
            expect(songs()).toEqual(["m2"]);
        });

        it("needs only your vote when you're alone, also after YouTube wouldn't play it", async () => {
            const call = await join(OTHER);
            arrive(OTHER, add("m1"), MUSIC_EVENT_TYPE);
            await watch.songEnded(ROOM, "m1", "failed");
            expect(sent()).toEqual({ action: "failed", song: "m1" });
            expect(songs()).toEqual(["m1"]);
            call.setPeople(ME);
            await watch.voteSkip(ROOM, true);
            await settle();
            expect(songs()).toEqual([]);
        });

        it("says once that a song finished", async () => {
            await join(OTHER);
            arrive(OTHER, add("m1"), MUSIC_EVENT_TYPE);
            await Promise.all([1, 2].map(() => watch.songEnded(ROOM, "m1", "finished")));
            expect(sendEvent).toHaveBeenCalledTimes(1);
            expect(view.music.current).toBeNull();
        });

        it("finds the whole queue when you join later", async () => {
            const pages = [
                [raw(OTHER, add("m2"), 1000, MUSIC_EVENT_TYPE)],
                [raw(OTHER, add("m1", true), 200_000, MUSIC_EVENT_TYPE)],
                [raw(OTHER, { action: "clear" }, 300_000, MUSIC_EVENT_TYPE), raw(OTHER, start, 400_000)],
                [],
            ];
            const request = vi.mocked(client.createMessagesRequest);
            for (const chunk of pages) request.mockResolvedValueOnce({ chunk, start: "a", end: "b" } as any);
            await join(OTHER);
            expect(songs()).toEqual(["m1", "m2"]);
            // Stopped once it had the start of both the queue and the video
            expect(request).toHaveBeenCalledTimes(3);
        });

        it("clears a queue that was left behind in an empty call", async () => {
            history = [raw(OTHER, add("m1", true), 90_000, MUSIC_EVENT_TYPE)];
            await join();
            expect(sent()).toEqual({ action: "clear" });
            expect(view.music.current).toBeNull();
        });
    });

    it("drops call pages that are gone", async () => {
        const gone = vi.fn();
        watch.subscribe(ROOM, gone);
        gone.mockImplementation(() => {
            throw new Error("can't access dead object");
        });
        await join(OTHER);
        gone.mockClear();
        arrive(OTHER, start);
        expect(gone).not.toHaveBeenCalled();
        expect(view.video).not.toBeNull();
    });
});

describe("startWatching", () => {
    it("passes the link on, or says you're not in a call", async () => {
        const start = vi.fn().mockResolvedValue(undefined);
        await startWatching(ROOM, LINK, { holonetWatch: { start } } as any);
        expect(start).toHaveBeenCalledWith(ROOM, LINK);
        await expect(startWatching(ROOM, LINK, {} as any)).rejects.toThrow("Join the call in this room first");
    });
});

describe("addMusic", () => {
    it("passes the link on, or says you're not in a call", async () => {
        const addSong = vi.fn().mockResolvedValue(undefined);
        await addMusic(ROOM, LINK, { holonetWatch: { addSong } } as any);
        expect(addSong).toHaveBeenCalledWith(ROOM, LINK);
        await expect(addMusic(ROOM, LINK, {} as any)).rejects.toThrow("then add the song");
    });
});
