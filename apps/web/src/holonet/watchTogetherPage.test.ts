/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type WatchView } from "./watchTogetherBridge";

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
    const show = (changes: Partial<typeof video> = {}): void =>
        update({ canStart: false, silenced: false, video: { ...video, ...changes } });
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
            onChange({ canStart: true, silenced: false, video: null });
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

    it("adds a button next to screen sharing that asks for a link", async () => {
        const button = get("._shareScreen_1 + .holonet-watch-open");
        expect(button.getAttribute("aria-label")).toBe("Watch together");
        button.click();
        get<HTMLInputElement>(".holonet-watch-dialog input").value = "https://youtu.be/jNQXAC9IVRw";
        get(".holonet-watch-dialog form").dispatchEvent(new Event("submit"));
        expect(holonet.start).toHaveBeenCalledWith("!voice:trevors.cloud", "https://youtu.be/jNQXAC9IVRw");
    });

    it("shows the video from the shared spot, and only one at a time", () => {
        show();
        const src = new URL(get<HTMLIFrameElement>(".holonet-watch-player").src);
        expect(src.origin + src.pathname).toBe(`${YOUTUBE}/embed/jNQXAC9IVRw`);
        expect(src.searchParams.get("start")).toBe("60");
        expect(document.querySelector(".holonet-watch-open")).toBeNull();
        expect(document.body.classList.contains("holonet-watching")).toBe(true);

        update({ canStart: true, silenced: false, video: null });
        expect(document.querySelector(".holonet-watch")).toBeNull();
        expect(document.querySelector(".holonet-watch-open")).not.toBeNull();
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
        update({ canStart: false, silenced: true, video });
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

    it("ignores messages that aren't from the player", () => {
        show();
        onMessage({ origin: "https://evil.example", data: JSON.stringify({ event: "onError", info: 150 }) });
        onMessage({ source: {}, data: JSON.stringify({ event: "onError", info: 150 }) });
        onMessage({ data: "not json" });
        expect(get(".holonet-watch .holonet-watch-problem").textContent).toBe("");
    });
});
