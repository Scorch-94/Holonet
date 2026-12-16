/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { type MatrixClient, type MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";

import { UserFriendlyError } from "../languageHandler";
import SdkConfig from "../SdkConfig";
import {
    MAX_SOUND_BYTES,
    SOUND_COOLDOWN_MS,
    SOUND_EVENT_TYPE,
    addSound,
    addSoundFromFile,
    canLetEveryoneAddSounds,
    letEveryoneAddSounds,
    soundAddLevel,
    findCallSoundboard,
    getSoundVolume,
    setSoundVolume,
    isYouTubeLink,
    listSounds,
    parseClipRange,
    parseTime,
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
        getOpenIdToken: vi.fn().mockResolvedValue({ access_token: "openid", matrix_server_name: "trevors.cloud" }),
        getRoom: vi.fn().mockReturnValue(null),
        getSafeUserId: () => "@me:trevors.cloud",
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
    SdkConfig.reset();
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
        expect(client.sendStateEvent).toHaveBeenCalledWith(
            ROOM_ID,
            SOUND_EVENT_TYPE,
            { url: "mxc://trevors.cloud/a" },
            "airhorn",
        );
    });

    it("uploads a web audio file", async () => {
        const blob = new Blob(["ID3"], { type: "audio/mpeg" });
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(blob) }));
        const client = mkClient();

        await addSound(client, ROOM_ID, "horn", "https://example.org/horn.mp3");

        expect(client.uploadContent).toHaveBeenCalledWith(blob, { type: "audio/mpeg" });
        expect(client.sendStateEvent).toHaveBeenCalledWith(
            ROOM_ID,
            SOUND_EVENT_TYPE,
            { url: "mxc://trevors.cloud/sound" },
            "horn",
        );
    });

    it("rejects files that aren't audio or are too large", async () => {
        const client = mkClient();
        vi.stubGlobal(
            "fetch",
            vi
                .fn()
                .mockResolvedValue({ ok: true, blob: () => Promise.resolve(new Blob(["x"], { type: "image/gif" })) }),
        );
        await expect(addSound(client, ROOM_ID, "x", "https://example.org/x.gif")).rejects.toBeInstanceOf(
            UserFriendlyError,
        );

        const huge = { type: "audio/mpeg", size: MAX_SOUND_BYTES + 1 } as Blob;
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(huge) }));
        await expect(addSound(client, ROOM_ID, "x", "https://example.org/x.mp3")).rejects.toBeInstanceOf(
            UserFriendlyError,
        );
        expect(client.sendStateEvent).not.toHaveBeenCalled();
    });

    it("removes a sound by clearing its state", async () => {
        const client = mkClient();
        await removeSound(client, ROOM_ID, "Horn");
        expect(client.sendStateEvent).toHaveBeenCalledWith(ROOM_ID, SOUND_EVENT_TYPE, {}, "horn");
    });
});

describe("addSoundFromFile", () => {
    it("uploads a picked audio file under its name", async () => {
        const client = mkClient();
        const file = new File(["OggS"], "Bonk.ogg", { type: "audio/ogg" });

        await addSoundFromFile(client, ROOM_ID, "Bonk", file);

        expect(client.uploadContent).toHaveBeenCalledWith(file, { type: "audio/ogg" });
        expect(client.sendStateEvent).toHaveBeenCalledWith(
            ROOM_ID,
            SOUND_EVENT_TYPE,
            { url: "mxc://trevors.cloud/sound" },
            "bonk",
        );
    });

    it("saves the sound emoji picture with the sound", async () => {
        const client = mkClient();
        const file = new File(["OggS"], "bonk.ogg", { type: "audio/ogg" });

        await addSoundFromFile(client, ROOM_ID, "bonk", file, "mxc://trevors.cloud/picture");

        expect(client.sendStateEvent).toHaveBeenCalledWith(
            ROOM_ID,
            SOUND_EVENT_TYPE,
            { url: "mxc://trevors.cloud/sound", emoji: "mxc://trevors.cloud/picture" },
            "bonk",
        );
    });

    it("refuses files that aren't audio or are too large", async () => {
        const client = mkClient();
        await expect(
            addSoundFromFile(client, ROOM_ID, "pic", new File(["x"], "a.png", { type: "image/png" })),
        ).rejects.toThrow(UserFriendlyError);
        const big = new File([new Uint8Array(MAX_SOUND_BYTES + 1)], "big.mp3", { type: "audio/mpeg" });
        await expect(addSoundFromFile(client, ROOM_ID, "big", big)).rejects.toThrow(UserFriendlyError);
        expect(client.uploadContent).not.toHaveBeenCalled();
    });
});

describe("who can add sounds", () => {
    function mkPlRoom(content?: object, maySend = true): Room {
        return {
            roomId: ROOM_ID,
            currentState: {
                getStateEvents: (type: string) =>
                    type === "m.room.power_levels" && content ? { getContent: () => content } : null,
                maySendStateEvent: () => maySend,
            },
        } as unknown as Room;
    }

    it("reads the level for sounds", () => {
        expect(soundAddLevel(mkPlRoom())).toBe(0);
        expect(soundAddLevel(mkPlRoom({}))).toBe(50);
        expect(soundAddLevel(mkPlRoom({ state_default: 25 }))).toBe(25);
        expect(soundAddLevel(mkPlRoom({ state_default: 50, events: { [SOUND_EVENT_TYPE]: 0 } }))).toBe(0);
    });

    it("only offers opening sounds up when it would change something and you're allowed", () => {
        expect(canLetEveryoneAddSounds(mkPlRoom({ state_default: 50 }), "@me:x")).toBe(true);
        expect(canLetEveryoneAddSounds(mkPlRoom({ state_default: 50 }, false), "@me:x")).toBe(false);
        expect(canLetEveryoneAddSounds(mkPlRoom({ events: { [SOUND_EVENT_TYPE]: 0 } }), "@me:x")).toBe(false);
    });

    it("sets the sound level to 0 and keeps the other levels", async () => {
        const client = mkClient();
        await letEveryoneAddSounds(client, mkPlRoom({ ban: 50, events: { "m.room.name": 50 } }));
        expect(client.sendStateEvent).toHaveBeenCalledWith(
            ROOM_ID,
            "m.room.power_levels",
            { ban: 50, events: { "m.room.name": 50, [SOUND_EVENT_TYPE]: 0 } },
            "",
        );
    });
});

describe("admin-only replacing and removing", () => {
    function soundRoom(admin: boolean): Room {
        const room = mkRoom({ horn: { url: "mxc://trevors.cloud/h" } });
        (room.currentState as unknown as { maySendStateEvent: () => boolean }).maySendStateEvent = () => admin;
        return room;
    }

    it("lets anyone add a new sound but only admins replace one", async () => {
        const client = mkClient();
        vi.mocked(client.getRoom).mockReturnValue(soundRoom(false));
        await addSound(client, ROOM_ID, "quack", "mxc://trevors.cloud/q");
        expect(client.sendStateEvent).toHaveBeenCalledTimes(1);
        await expect(addSound(client, ROOM_ID, "horn", "mxc://trevors.cloud/x")).rejects.toThrow(UserFriendlyError);
        await expect(
            addSoundFromFile(client, ROOM_ID, "horn", new File(["x"], "h.ogg", { type: "audio/ogg" })),
        ).rejects.toThrow(UserFriendlyError);
        expect(client.sendStateEvent).toHaveBeenCalledTimes(1);

        vi.mocked(client.getRoom).mockReturnValue(soundRoom(true));
        await addSound(client, ROOM_ID, "horn", "mxc://trevors.cloud/x");
        expect(client.sendStateEvent).toHaveBeenCalledTimes(2);
    });

    it("only lets admins remove sounds", async () => {
        const client = mkClient();
        vi.mocked(client.getRoom).mockReturnValue(soundRoom(false));
        await expect(removeSound(client, ROOM_ID, "horn")).rejects.toThrow(UserFriendlyError);
        expect(client.sendStateEvent).not.toHaveBeenCalled();

        vi.mocked(client.getRoom).mockReturnValue(soundRoom(true));
        await removeSound(client, ROOM_ID, "horn");
        expect(client.sendStateEvent).toHaveBeenCalledWith(ROOM_ID, SOUND_EVENT_TYPE, {}, "horn");
    });
});

describe("YouTube links", () => {
    const LINK = "https://www.youtube.com/watch?v=9FLRHejWAo8";
    const CLIPPER = "https://rtc.trevors.cloud/holonet/sound-clip";

    it("recognises YouTube links and nothing else", () => {
        expect(isYouTubeLink(LINK)).toBe(true);
        expect(isYouTubeLink("https://youtu.be/9FLRHejWAo8")).toBe(true);
        expect(isYouTubeLink("https://example.org/horn.mp3")).toBe(false);
        expect(isYouTubeLink("http://www.youtube.com/watch?v=9FLRHejWAo8")).toBe(false);
        expect(isYouTubeLink("not a link")).toBe(false);
    });

    it("reads times and clip ranges", () => {
        expect(parseTime("83")).toBe(83);
        expect(parseTime("1:23")).toBe(83);
        expect(parseTime("1:02:03")).toBe(3723);
        expect(parseTime("1m23s")).toBe(83);
        expect(parseTime("soon")).toBeNull();
        expect(parseClipRange(LINK)).toEqual({ start: 0, seconds: 10 });
        expect(parseClipRange(`${LINK}&t=65s`)).toEqual({ start: 65, seconds: 10 });
        expect(parseClipRange(`${LINK}&t=65s`, "1:30", "4")).toEqual({ start: 90, seconds: 4 });
        expect(() => parseClipRange(LINK, "later")).toThrow(UserFriendlyError);
        expect(() => parseClipRange(LINK, "0", "20")).toThrow(UserFriendlyError);
    });

    it("asks the sound clipper for a clip and uploads it", async () => {
        SdkConfig.put({ holonet_sound_clipper_url: CLIPPER });
        const clip = new Blob(["OggS"], { type: "audio/ogg" });
        const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: () => Promise.resolve(clip) });
        vi.stubGlobal("fetch", fetchMock);
        const client = mkClient();

        await addSound(client, ROOM_ID, "cackle", `${LINK}&t=12`, undefined, "5");

        expect(fetchMock).toHaveBeenCalledWith(CLIPPER, expect.objectContaining({ method: "POST" }));
        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
            url: `${LINK}&t=12`,
            start: 12,
            seconds: 5,
            openid_token: "openid",
        });
        expect(client.uploadContent).toHaveBeenCalledWith(clip, { type: "audio/ogg" });
        expect(client.sendStateEvent).toHaveBeenCalledWith(
            ROOM_ID,
            SOUND_EVENT_TYPE,
            { url: "mxc://trevors.cloud/sound" },
            "cackle",
        );
    });

    it("explains when YouTube isn't set up or the clip fails", async () => {
        const client = mkClient();
        await expect(addSound(client, ROOM_ID, "cackle", LINK)).rejects.toThrow(/aren't set up/);

        SdkConfig.put({ holonet_sound_clipper_url: CLIPPER });
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 502 }));
        await expect(addSound(client, ROOM_ID, "cackle", LINK)).rejects.toThrow(/Couldn't get a clip/);
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 429 }));
        await expect(addSound(client, ROOM_ID, "cackle", LINK)).rejects.toThrow(/Wait a minute/);
        expect(client.sendStateEvent).not.toHaveBeenCalled();
    });

    it("says the name is missing when the link comes first", async () => {
        await expect(addSound(mkClient(), ROOM_ID, LINK, "")).rejects.toThrow(/name before the link/);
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

describe("sound volume", () => {
    afterEach(() => localStorage.removeItem("holonet_sound_volume"));

    it("defaults to 70% and keeps what's set between 0 and 1", () => {
        expect(getSoundVolume()).toBe(0.7);
        setSoundVolume(0.4);
        expect(getSoundVolume()).toBe(0.4);
        setSoundVolume(3);
        expect(getSoundVolume()).toBe(1);
        localStorage.setItem("holonet_sound_volume", "loud");
        expect(getSoundVolume()).toBe(0.7);
    });
});

describe("playSound", () => {
    // The cooldown remembers the last play across tests, so each test starts well after the one before
    let now = 1_000_000_000_000;
    beforeEach(() => {
        now += 60_000;
        vi.useFakeTimers({ toFake: ["Date"], now });
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    /** Puts a ready soundboard in the call and a "horn" sound in the soundboard room. */
    function setUpCall(): { soundboard: { play: ReturnType<typeof vi.fn> }; soundRoom: Room } {
        vi.stubGlobal(
            "fetch",
            vi.fn().mockResolvedValue({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }),
        );
        const soundboard = { isReady: () => true, play: vi.fn().mockResolvedValue(undefined) };
        addCallIframe(ROOM_ID, soundboard);
        return { soundboard, soundRoom: mkRoom({ horn: { url: "mxc://trevors.cloud/h" } }) };
    }

    it("downloads the sound and plays it into the call", async () => {
        const data = new ArrayBuffer(8);
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, arrayBuffer: () => Promise.resolve(data) }));
        const soundboard = { isReady: () => true, play: vi.fn().mockResolvedValue(undefined) };
        addCallIframe(ROOM_ID, soundboard);

        // The sounds live in the shared soundboard room and play into another room's call
        const soundRoom = {
            ...mkRoom({ horn: { url: "mxc://trevors.cloud/h" } }),
            roomId: "!sounds:trevors.cloud",
        } as Room;
        await playSound(mkClient(), soundRoom, "horn", ROOM_ID);

        expect(fetch).toHaveBeenCalledWith("https://media.example/trevors.cloud/h");
        expect(soundboard.play).toHaveBeenCalledWith(data, 0.7);
    });

    it("plays at the volume picked with the slider", async () => {
        const { soundboard, soundRoom } = setUpCall();
        setSoundVolume(0.25);
        try {
            await playSound(mkClient(), soundRoom, "horn", ROOM_ID);
            expect(soundboard.play).toHaveBeenCalledWith(expect.any(ArrayBuffer), 0.25);
        } finally {
            localStorage.removeItem("holonet_sound_volume");
        }
    });

    it("explains when the sound doesn't exist or the user isn't in the call", async () => {
        await expect(playSound(mkClient(), mkRoom({}), "horn", ROOM_ID)).rejects.toBeInstanceOf(UserFriendlyError);
        await expect(
            playSound(mkClient(), mkRoom({ horn: { url: "mxc://trevors.cloud/h" } }), "horn", ROOM_ID),
        ).rejects.toBeInstanceOf(UserFriendlyError);
    });

    it("makes the user wait 3 seconds between sounds", async () => {
        const { soundboard, soundRoom } = setUpCall();
        await playSound(mkClient(), soundRoom, "horn", ROOM_ID);

        vi.setSystemTime(now + 1200);
        const error = await playSound(mkClient(), soundRoom, "horn", ROOM_ID).catch((e) => e);
        expect(error).toBeInstanceOf(UserFriendlyError);
        expect(error.message).toBe("Wait 2 seconds before playing another sound.");
        expect(soundboard.play).toHaveBeenCalledTimes(1);

        vi.setSystemTime(now + SOUND_COOLDOWN_MS);
        await playSound(mkClient(), soundRoom, "horn", ROOM_ID);
        expect(soundboard.play).toHaveBeenCalledTimes(2);
    });

    it("blocks a second sound while the first is still downloading", async () => {
        const { soundboard, soundRoom } = setUpCall();
        const first = playSound(mkClient(), soundRoom, "horn", ROOM_ID);
        await expect(playSound(mkClient(), soundRoom, "horn", ROOM_ID)).rejects.toBeInstanceOf(UserFriendlyError);
        await first;
        expect(soundboard.play).toHaveBeenCalledTimes(1);
    });

    it("doesn't start the cooldown when the sound couldn't play", async () => {
        const { soundboard, soundRoom } = setUpCall();
        soundboard.play.mockRejectedValueOnce(new Error("no audio"));
        await expect(playSound(mkClient(), soundRoom, "horn", ROOM_ID)).rejects.toBeInstanceOf(UserFriendlyError);

        await playSound(mkClient(), soundRoom, "horn", ROOM_ID);
        expect(soundboard.play).toHaveBeenCalledTimes(2);
    });
});
