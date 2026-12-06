/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect, afterEach, vi } from "vitest";
import { type MatrixClient, type MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";

import { UserFriendlyError } from "../languageHandler";
import {
    MAX_SOUND_BYTES,
    SOUND_EVENT_TYPE,
    addSound,
    findCallSoundboard,
    listSounds,
    parseSoundName,
    playSound,
    removeSound,
} from "./sounds";

vi.mock("../customisations/Media", () => ({
    mediaFromMxc: (mxc: string) => ({ srcHttp: `https://media.example/${mxc.replace("mxc://", "")}` }),
}));

const ROOM_ID = "!voice:trevors.cloud";

/** Builds a room whose soundboard holds the given sounds (name to content). */
function mkRoom(sounds: Record<string, object>): Room {
    const events = Object.entries(sounds).map(
        ([name, content]) => ({ getStateKey: () => name, getContent: () => content }) as unknown as MatrixEvent,
    );
    return {
        roomId: ROOM_ID,
        currentState: {
            getStateEvents: (type: string, stateKey?: string) => {
                if (type !== SOUND_EVENT_TYPE) return stateKey === undefined ? [] : null;
                if (stateKey === undefined) return events;
                return events.find((e) => e.getStateKey() === stateKey) ?? null;
            },
        },
    } as unknown as Room;
}

/** Builds a client stub that records state events and uploads. */
function mkClient(): MatrixClient {
    return {
        sendStateEvent: vi.fn().mockResolvedValue({}),
        uploadContent: vi.fn().mockResolvedValue({ content_uri: "mxc://trevors.cloud/sound" }),
    } as unknown as MatrixClient;
}

/** Adds a fake Element Call iframe for a room, with the given soundboard in its window. */
function addCallIframe(roomId: string, soundboard?: object): void {
    const iframe = document.createElement("iframe");
    iframe.src = `https://chat.example/widgets/element-call/#?roomId=${encodeURIComponent(roomId)}&userId=%40me`;
    document.body.appendChild(iframe);
    Object.defineProperty(iframe, "contentWindow", { value: { holonetSoundboard: soundboard } });
}

afterEach(() => {
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
});

describe("listSounds and parseSoundName", () => {
    it("lists the room's sounds alphabetically, skipping removed ones", () => {
        const room = mkRoom({ zap: { url: "mxc://t/z" }, airhorn: { url: "mxc://t/a" }, gone: {} });
        expect(listSounds(room)).toEqual(["airhorn", "zap"]);
    });

    it("normalises names and rejects bad ones", () => {
        expect(parseSoundName(" AirHorn ")).toBe("airhorn");
        expect(() => parseSoundName("two words")).toThrow(UserFriendlyError);
        expect(() => parseSoundName("x".repeat(33))).toThrow(UserFriendlyError);
    });
});

describe("addSound and removeSound", () => {
    it("stores an mxc sound under its name", async () => {
        const client = mkClient();
        await addSound(client, ROOM_ID, "Airhorn", "mxc://trevors.cloud/a");
        expect(client.sendStateEvent).toHaveBeenCalledWith(ROOM_ID, SOUND_EVENT_TYPE, { url: "mxc://trevors.cloud/a" }, "airhorn");
    });

    it("uploads a web audio file", async () => {
        const blob = new Blob(["ID3"], { type: "audio/mpeg" });
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(blob) }));
        const client = mkClient();

        await addSound(client, ROOM_ID, "horn", "https://example.org/horn.mp3");

        expect(client.uploadContent).toHaveBeenCalledWith(blob, { type: "audio/mpeg" });
        expect(client.sendStateEvent).toHaveBeenCalledWith(ROOM_ID, SOUND_EVENT_TYPE, { url: "mxc://trevors.cloud/sound" }, "horn");
    });

    it("rejects files that aren't audio or are too large", async () => {
        const client = mkClient();
        vi.stubGlobal(
            "fetch",
            vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(new Blob(["x"], { type: "image/gif" })) }),
        );
        await expect(addSound(client, ROOM_ID, "x", "https://example.org/x.gif")).rejects.toBeInstanceOf(UserFriendlyError);

        const huge = { type: "audio/mpeg", size: MAX_SOUND_BYTES + 1 } as Blob;
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(huge) }));
        await expect(addSound(client, ROOM_ID, "x", "https://example.org/x.mp3")).rejects.toBeInstanceOf(UserFriendlyError);
        expect(client.sendStateEvent).not.toHaveBeenCalled();
    });

    it("removes a sound by clearing its state", async () => {
        const client = mkClient();
        await removeSound(client, ROOM_ID, "Horn");
        expect(client.sendStateEvent).toHaveBeenCalledWith(ROOM_ID, SOUND_EVENT_TYPE, {}, "horn");
    });
});

describe("findCallSoundboard", () => {
    it("finds the soundboard of this room's call once the user has joined", () => {
        const soundboard = { isReady: () => true, play: vi.fn() };
        addCallIframe("!other:trevors.cloud", { isReady: () => true, play: vi.fn() });
        addCallIframe(ROOM_ID, soundboard);
        expect(findCallSoundboard(ROOM_ID)).toBe(soundboard);
    });

    it("finds nothing when not in the call", () => {
        addCallIframe(ROOM_ID, { isReady: () => false, play: vi.fn() });
        expect(findCallSoundboard(ROOM_ID)).toBeNull();
        expect(findCallSoundboard("!nocall:trevors.cloud")).toBeNull();
    });
});

describe("playSound", () => {
    it("downloads the sound and plays it into the call", async () => {
        const data = new ArrayBuffer(8);
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, arrayBuffer: () => Promise.resolve(data) }));
        const soundboard = { isReady: () => true, play: vi.fn().mockResolvedValue(undefined) };
        addCallIframe(ROOM_ID, soundboard);

        await playSound(mkClient(), mkRoom({ horn: { url: "mxc://trevors.cloud/h" } }), "horn");

        expect(fetch).toHaveBeenCalledWith("https://media.example/trevors.cloud/h");
        expect(soundboard.play).toHaveBeenCalledWith(data);
    });

    it("explains when the sound doesn't exist or the user isn't in the call", async () => {
        await expect(playSound(mkClient(), mkRoom({}), "horn")).rejects.toBeInstanceOf(UserFriendlyError);
        await expect(
            playSound(mkClient(), mkRoom({ horn: { url: "mxc://trevors.cloud/h" } }), "horn"),
        ).rejects.toBeInstanceOf(UserFriendlyError);
    });
});
