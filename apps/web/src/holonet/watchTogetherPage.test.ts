/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type MusicView, type WatchView } from "./watchTogetherBridge";

/*
 * res/holonet/holonet-watch.js runs inside the Element Call page. These tests run it in a page with Element Call's
 * controls, a stand-in for Holonet's side (window.holonetWatch) and a stand-in for YouTube's player.
 */

const script = readFileSync(join(import.meta.dirname, "../../res/holonet/holonet-watch.js"), "utf8");
const YOUTUBE = "https://www.youtube-nocookie.com";
const NOW = 1_800_000_000_000;

/** Remembers the page's observers, so the page of one test doesn't keep changing the next one's. */
const observers: MutationObserver[] = [];
class PageObserver extends MutationObserver {
    public constructor(callback: MutationCallback) {
        super(callback);
        observers.push(this);
    }
}

describe("holonet-watch.js", () => {
    const holonet = {
        subscribe: vi.fn(),
        start: vi.fn(),
        setPlayback: vi.fn(),
        vote: vi.fn(),
        ended: vi.fn(),
        addSong: vi.fn(),
        setMusicPlaying: vi.fn(),
        voteSkip: vi.fn(),
        removeSong: vi.fn(),
        songEnded: vi.fn(),
    };
    let update: (view: WatchView) => void;
    let toPlayer: ReturnType<typeof vi.fn>;
    let onMessage: (event: object) => void;

    const video: NonNullable<WatchView["video"]> = {
        session: "s1",
        videoId: "jNQXAC9IVRw",
        startedBy: "Teeps",
        startedByYou: false,
        playing: true,
        position: 60,
        anchorTs: NOW,
        votes: 0,
        votesNeeded: 2,
        youVoted: false,
    };
    const noMusic: MusicView = { current: null, waiting: false, upNext: [] };
    const nothing: WatchView = { inCall: true, canStart: true, silenced: false, video: null, music: noMusic };
    const show = (changes: Partial<typeof video> = {}): void =>
        update({ ...nothing, canStart: false, video: { ...video, ...changes } });
    const song: NonNullable<MusicView["current"]> = {
        song: "m1",
        videoId: "dQw4w9WgXcQ",
        title: "Duel of the Fates",
        addedBy: "Teeps",
        addedByYou: false,
        playing: true,
        position: 10,
        anchorTs: NOW,
        votes: 0,
        votesNeeded: 2,
        youVoted: false,
    };
    const showMusic = (changes: Partial<typeof song> = {}, rest: Partial<MusicView> = {}): void =>
        update({ ...nothing, music: { ...noMusic, current: { ...song, ...changes }, ...rest } });
    const get = <T extends Element = HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;
    /** The commands sent to YouTube's player, such as ["seekTo", 60, true]. */
    const commands = (): unknown[][] =>
        toPlayer.mock.calls
            .map(([message]) => JSON.parse(message))
            .filter(({ event, func }) => event === "command" && func !== "addEventListener")
            .map(({ func, args }) => [func, ...args]);

    beforeEach(() => {
        vi.useFakeTimers({ now: NOW });
        localStorage.clear();
        document.body.className = "";
        document.body.innerHTML =
            '<div data-testid="footer-container"><div class="_buttons_1"><button class="_shareScreen_1"></button></div></div>';
        for (const mock of Object.values(holonet)) mock.mockReset().mockResolvedValue(undefined);
        holonet.subscribe.mockImplementation((_room, onChange) => {
            update = onChange;
            onChange(nothing);
            return () => {};
        });

        toPlayer = vi.fn();
        const playerWindow = { postMessage: toPlayer };
        vi.spyOn(HTMLIFrameElement.prototype, "contentWindow", "get").mockReturnValue(playerWindow as any);
        const page = {
            location: { hash: "#?roomId=!voice%3Atrevors.cloud", protocol: "vector:", origin: "vector://vector" },
            localStorage,
            parent: { holonetWatch: holonet },
            addEventListener: (type: string, listener: typeof onMessage) => {
                if (type === "message") {
                    onMessage = (event) => listener({ source: playerWindow, origin: YOUTUBE, ...event });
                }
            },
            removeEventListener: () => {},
        };
        new Function("window", "document", "MutationObserver", script)(page, document, PageObserver);
    });

    afterEach(() => {
        for (const observer of observers.splice(0)) observer.disconnect();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    const say = (event: string, info: unknown): void => onMessage({ data: JSON.stringify({ event, info }) });
    /** Starts the video and lets YouTube's player report that it plays at a position. */
    function play(position: number): void {
        show();
        say("infoDelivery", { playerState: 1, currentTime: position, duration: 600, videoData: { title: "A video" } });
        vi.advanceTimersByTime(500);
    }

    /** Pastes a link in the Videos or Music part of the window. */
    async function paste(label: string, link: string): Promise<void> {
        const input = get<HTMLInputElement>(`[aria-label="${label}"]`);
        input.value = link;
        input.closest("form")!.dispatchEvent(new Event("submit"));
        await vi.advanceTimersByTimeAsync(0);
    }

    it("adds a button next to screen sharing for a window with separate places for videos and music", async () => {
        const button = get("._shareScreen_1 + .holonet-watch-open");
        expect(button.getAttribute("aria-label")).toBe("Videos and music");
        button.click();
        const headings = [...document.querySelectorAll(".holonet-watch-dialog h2")].map((h) => h.textContent);
        expect(headings).toEqual(["Videos", "Music"]);

        await paste("YouTube link for a song", "https://youtu.be/dQw4w9WgXcQ");
        expect(holonet.addSong).toHaveBeenCalledWith("!voice:trevors.cloud", "https://youtu.be/dQw4w9WgXcQ");
        expect(holonet.start).not.toHaveBeenCalled();
        // Stays open to add more songs
        expect(get<HTMLDialogElement>(".holonet-watch-dialog").open).toBe(true);

        await paste("YouTube link for a video", "https://youtu.be/jNQXAC9IVRw");
        expect(holonet.start).toHaveBeenCalledWith("!voice:trevors.cloud", "https://youtu.be/jNQXAC9IVRw");
        expect(document.querySelector(".holonet-watch-dialog")).toBeNull();
    });

    it("says what's wrong with a link in its own part of the window", async () => {
        get(".holonet-watch-open").click();
        holonet.addSong.mockRejectedValue(new Error("Not a link"));
        await paste("YouTube link for a song", "nonsense");
        const problems = [...document.querySelectorAll('.holonet-watch-dialog [role="alert"]')];
        expect(problems.map((p) => p.textContent)).toEqual(["", "Not a link"]);
    });

    it("shows the video from the shared spot, and only one at a time", () => {
        show();
        const src = new URL(get<HTMLIFrameElement>(".holonet-watch-player").src);
        expect(src.origin + src.pathname).toBe(`${YOUTUBE}/embed/jNQXAC9IVRw`);
        expect(src.searchParams.get("start")).toBe("60");
        expect(document.body.classList.contains("holonet-watching")).toBe(true);
        // Songs can still be added, but not another video
        get(".holonet-watch-open").click();
        expect(get(".holonet-watch-dialog form").hidden).toBe(true);
        expect(get(".holonet-watch-dialog .holonet-watch-note").textContent).toContain("Teeps's video is on");

        update(nothing);
        expect(document.querySelector(".holonet-watch")).toBeNull();
        expect(get(".holonet-watch-dialog form").hidden).toBe(false);
        expect(document.body.classList.contains("holonet-watching")).toBe(false);
    });

    it("leaves a video in step alone and moves one that's behind", () => {
        play(60);
        vi.advanceTimersByTime(3000);
        expect(commands().filter(([func]) => func === "seekTo")).toEqual([]);

        say("infoDelivery", { currentTime: 50 });
        vi.advanceTimersByTime(500);
        const seeks = commands().filter(([func]) => func === "seekTo");
        expect(seeks).toHaveLength(1);
        expect(seeks[0][1]).toBeCloseTo(64, 0);
    });

    it("pauses when someone pauses, without telling everyone again", () => {
        play(60);
        show({ playing: false, position: 62, anchorTs: NOW + 1000 });
        expect(commands()).toContainEqual(["pauseVideo"]);
        say("onStateChange", 2);
        expect(holonet.setPlayback).not.toHaveBeenCalled();
        expect(get(".holonet-watch-button").title).toBe("Play for everyone");
    });

    it("doesn't pause everyone when the player stops by itself, only after a click in it", () => {
        play(60);
        vi.advanceTimersByTime(3000);
        say("onStateChange", 2);
        expect(holonet.setPlayback).not.toHaveBeenCalled();

        say("onStateChange", 1);
        vi.advanceTimersByTime(3000);
        vi.spyOn(document, "activeElement", "get").mockReturnValue(get(".holonet-watch-player"));
        say("onStateChange", 2);
        expect(holonet.setPlayback).toHaveBeenCalledWith("!voice:trevors.cloud", false, expect.any(Number));
    });

    it("shows the vote and sends yours", () => {
        show({ votes: 1 });
        const button = get(".holonet-watch-vote");
        expect(button.textContent).toBe("Vote to end 1/2");
        button.click();
        expect(holonet.vote).toHaveBeenLastCalledWith("!voice:trevors.cloud", true);
        show({ votes: 1, youVoted: true });
        button.click();
        expect(holonet.vote).toHaveBeenLastCalledWith("!voice:trevors.cloud", false);
        show({ votesNeeded: 1 });
        expect(button.textContent).toBe("End video");
    });

    it("keeps the volume to yourself, and remembers it", () => {
        play(60);
        expect(commands()).toContainEqual(["setVolume", 50]);
        const slider = get<HTMLInputElement>(".holonet-watch-volume input");
        slider.value = "20";
        slider.dispatchEvent(new Event("input"));
        expect(commands()).toContainEqual(["setVolume", 20]);
        expect(localStorage.getItem("holonet_watch_volume")).toBe("20");
        update({ ...nothing, canStart: false, silenced: true, video });
        expect(commands().at(-1)).toEqual(["mute"]);
        expect(holonet.setPlayback).not.toHaveBeenCalled();
    });

    it("reports the end, and a video that won't play for whoever started it", () => {
        play(60);
        say("onStateChange", 0);
        expect(holonet.ended).toHaveBeenLastCalledWith("!voice:trevors.cloud", "s1", "finished");

        show({ session: "s2" });
        say("onError", 150);
        expect(holonet.ended).toHaveBeenCalledTimes(1);
        expect(get(".holonet-watch .holonet-watch-problem").textContent).toContain("only be watched on YouTube");

        show({ session: "s3", startedByYou: true });
        say("onError", 150);
        expect(holonet.ended).toHaveBeenLastCalledWith("!voice:trevors.cloud", "s3", "failed");
    });

    it("plays music in a small player, quietly, at the shared spot", () => {
        showMusic();
        const src = new URL(get<HTMLIFrameElement>(".holonet-music iframe").src);
        expect(src.pathname).toBe("/embed/dQw4w9WgXcQ");
        expect(src.searchParams.get("start")).toBe("10");
        expect(get(".holonet-music .holonet-watch-title").textContent).toBe("Duel of the Fates");
        say("infoDelivery", { playerState: 1, currentTime: 10, duration: 200 });
        expect(commands()).toContainEqual(["setVolume", 25]);
        expect(document.body.classList.contains("holonet-watching")).toBe(false);

        get(".holonet-music .holonet-watch-button").click();
        expect(holonet.setMusicPlaying).toHaveBeenCalledWith("!voice:trevors.cloud", false);
        vi.advanceTimersByTime(3000);
        say("onStateChange", 0);
        expect(holonet.songEnded).toHaveBeenCalledWith("!voice:trevors.cloud", "m1", "finished");

        update(nothing);
        expect(document.querySelector(".holonet-music")).toBeNull();
    });

    it("never has two players: the music goes away while a video is on", () => {
        showMusic();
        update({ ...nothing, canStart: false, video, music: { current: song, waiting: true, upNext: [] } });
        expect([...document.querySelectorAll("iframe")].map((i) => new URL(i.src).pathname)).toEqual([
            "/embed/jNQXAC9IVRw",
        ]);
        showMusic();
        expect([...document.querySelectorAll("iframe")].map((i) => new URL(i.src).pathname)).toEqual([
            "/embed/dQw4w9WgXcQ",
        ]);
    });

    it("votes to skip someone else's song, and skips your own straight away", () => {
        showMusic({ votes: 1 });
        const button = get(".holonet-music .holonet-watch-vote");
        expect(button.textContent).toBe("Skip? 1/2");
        button.click();
        expect(holonet.voteSkip).toHaveBeenCalledWith("!voice:trevors.cloud", true);
        showMusic({ addedByYou: true });
        expect(button.textContent).toBe("Skip");
        button.click();
        expect(holonet.removeSong).toHaveBeenCalledWith("!voice:trevors.cloud", "m1");
    });

    it("lists the queue, with a way to take out only your own songs", () => {
        const next = { videoId: "dQw4w9WgXcQ", addedBy: "Teeps", addedByYou: false };
        showMusic(
            {},
            {
                upNext: [
                    { ...next, song: "m2", title: "" },
                    { ...next, song: "m3", title: "<b>Mine</b>", addedByYou: true },
                ],
            },
        );
        const open = get(".holonet-music-queue");
        expect(open.textContent).toBe("Up next: 2");
        open.click();
        const rows = [...document.querySelectorAll(".holonet-music-list li")].map((row) => row.textContent);
        expect(rows).toEqual([
            "Duel of the FatesNow playing · Added by Teeps",
            "YouTube videoAdded by Teeps",
            "<b>Mine</b>Added by you",
        ]);
        const buttons = document.querySelectorAll<HTMLElement>(".holonet-music-remove");
        expect(buttons).toHaveLength(1);
        buttons[0].click();
        expect(holonet.removeSong).toHaveBeenCalledWith("!voice:trevors.cloud", "m3");
    });

    it("tells whoever added a song that it won't play", () => {
        showMusic();
        say("onError", 150);
        expect(holonet.songEnded).toHaveBeenLastCalledWith("!voice:trevors.cloud", "m1", "failed");
        expect(document.querySelector(".holonet-watch-dialog")).toBeNull();
        showMusic({ song: "m2", addedByYou: true });
        say("onError", 150);
        expect(get(".holonet-watch-dialog").textContent).toContain("“Duel of the Fates”: This video can only");
    });

    it("ignores messages that aren't from the player", () => {
        show();
        onMessage({ origin: "https://evil.example", data: JSON.stringify({ event: "onError", info: 150 }) });
        onMessage({ source: {}, data: JSON.stringify({ event: "onError", info: 150 }) });
        onMessage({ data: "not json" });
        expect(get(".holonet-watch .holonet-watch-problem").textContent).toBe("");
    });
});
