/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { EventEmitter } from "events";
import { EventType, type MatrixClient, type MatrixEvent, type Room, RoomEvent } from "matrix-js-sdk/src/matrix";

import { UserFriendlyError } from "../languageHandler";
import {
    CALL_REACTION_EVENT_TYPE,
    MAX_EMOJI_BYTES,
    type SoundEmojiBridge,
    canSetSoundEmoji,
    checkEmojiImage,
    clearSoundEmojiCache,
    installCallReactionsBridge,
    listSoundEmojis,
    removeSoundEmoji,
    setSoundEmoji,
    showInCall,
} from "./callReactions";
import { SOUND_EVENT_TYPE, playSound } from "./sounds";
import { findSoundboardRoom, joinSoundboardRoom } from "./soundboardRoom";

vi.mock("../customisations/Media", () => ({
    mediaFromMxc: (mxc: string) => ({ srcHttp: `https://media.example/${mxc.replace("mxc://", "")}` }),
}));
vi.mock("./sounds", async (importOriginal) => ({
    ...(await importOriginal<typeof import("./sounds")>()),
    playSound: vi.fn(),
}));
vi.mock("./soundboardRoom", () => ({ findSoundboardRoom: vi.fn(), joinSoundboardRoom: vi.fn() }));

const ME = "@me:trevors.cloud";
const OTHER = "@other:trevors.cloud";
const ADMIN = "@admin:trevors.cloud";
const CALL_ROOM_ID = "!voice:trevors.cloud";

interface Sound {
    content: object;
    sender?: string;
}

/** Builds the soundboard room holding the given sounds. Everyone can add sounds; only ADMIN can change permissions. */
function mkRoom(sounds: Record<string, Sound>, canAdd = true): Room {
    const events = Object.entries(sounds).map(
        ([name, { content, sender }]) =>
            ({
                getStateKey: () => name,
                getContent: () => content,
                getSender: () => sender ?? OTHER,
            }) as unknown as MatrixEvent,
    );
    return {
        roomId: "!soundboard:trevors.cloud",
        currentState: {
            getStateEvents: (type: string, stateKey?: string) => {
                if (type !== SOUND_EVENT_TYPE) return stateKey === undefined ? [] : null;
                if (stateKey === undefined) return events;
                return events.find((e) => e.getStateKey() === stateKey) ?? null;
            },
            maySendStateEvent: (type: string, userId: string) =>
                type === EventType.RoomPowerLevels ? userId === ADMIN : canAdd,
        },
    } as unknown as Room;
}

function mkClient(userId = ME): MatrixClient {
    const emitter = new EventEmitter();
    return Object.assign(emitter, {
        sendStateEvent: vi.fn().mockResolvedValue({}),
        sendEvent: vi.fn().mockResolvedValue({}),
        uploadContent: vi.fn().mockResolvedValue({ content_uri: "mxc://trevors.cloud/picture" }),
        decryptEventIfNeeded: vi.fn().mockResolvedValue(undefined),
        getRoom: vi.fn().mockReturnValue(null),
        getSafeUserId: () => userId,
    }) as unknown as MatrixClient;
}

/** Adds a fake Element Call iframe for a room, whose page records the sound emojis it's asked to show. */
function addCallIframe(roomId: string): ReturnType<typeof vi.fn> {
    const show = vi.fn();
    const iframe = document.createElement("iframe");
    iframe.src = `https://chat.example/widgets/element-call/#?roomId=${encodeURIComponent(roomId)}&userId=%40me`;
    document.body.appendChild(iframe);
    Object.defineProperty(iframe, "contentWindow", { value: { holonetCallReactions: { show } } });
    return show;
}

function picture(type = "image/png", size = 1000): Blob {
    return new Blob([new Uint8Array(size)], { type });
}

beforeEach(() => {
    clearSoundEmojiCache();
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => "blob:picture");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(picture(), { status: 200 }));
});

afterEach(() => {
    document.body.innerHTML = "";
    vi.mocked(playSound).mockReset();
    vi.mocked(findSoundboardRoom).mockReset();
    vi.mocked(joinSoundboardRoom).mockReset();
    vi.restoreAllMocks();
});

describe("listSoundEmojis", () => {
    it("lists the sounds that have a picture, alphabetically", () => {
        const room = mkRoom({
            zap: { content: { url: "mxc://a/zap", emoji: "mxc://a/zap-pic" } },
            bonk: { content: { url: "mxc://a/bonk", emoji: "mxc://a/bonk-pic" } },
            plain: { content: { url: "mxc://a/plain" } },
            gone: { content: { emoji: "mxc://a/gone-pic" } },
            weird: { content: { url: "mxc://a/weird", emoji: "https://evil.example/pic.png" } },
        });
        expect(listSoundEmojis(room)).toEqual([
            { name: "bonk", image: "mxc://a/bonk-pic" },
            { name: "zap", image: "mxc://a/zap-pic" },
        ]);
    });
});

describe("canSetSoundEmoji", () => {
    const room = mkRoom({
        mine: { content: { url: "mxc://a/1" }, sender: ME },
        theirs: { content: { url: "mxc://a/2" } },
    });

    it("lets the person who added the sound set its picture", () => {
        expect(canSetSoundEmoji(room, ME, "mine")).toBe(true);
        expect(canSetSoundEmoji(room, ME, "theirs")).toBe(false);
    });

    it("lets admins set any sound's picture", () => {
        expect(canSetSoundEmoji(room, ADMIN, "theirs")).toBe(true);
    });

    it("refuses sounds that don't exist", () => {
        expect(canSetSoundEmoji(room, ADMIN, "missing")).toBe(false);
    });

    it("refuses people who can't add sounds at all", () => {
        const locked = mkRoom({ mine: { content: { url: "mxc://a/1" }, sender: ME } }, false);
        expect(canSetSoundEmoji(locked, ME, "mine")).toBe(false);
    });
});

describe("checkEmojiImage", () => {
    it("accepts small pictures", () => {
        expect(() => checkEmojiImage(picture("image/gif"))).not.toThrow();
    });

    it("refuses other files and big pictures", () => {
        expect(() => checkEmojiImage(picture("audio/ogg"))).toThrow(UserFriendlyError);
        expect(() => checkEmojiImage(picture("image/svg+xml"))).toThrow(UserFriendlyError);
        expect(() => checkEmojiImage(picture("image/png", MAX_EMOJI_BYTES + 1))).toThrow(UserFriendlyError);
    });
});

describe("setSoundEmoji and removeSoundEmoji", () => {
    it("uploads the picture and keeps the sound's file", async () => {
        const client = mkClient();
        const room = mkRoom({ bonk: { content: { url: "mxc://a/bonk" }, sender: ME } });
        await setSoundEmoji(client, room, "Bonk", picture());
        expect(client.uploadContent).toHaveBeenCalled();
        expect(client.sendStateEvent).toHaveBeenCalledWith(
            room.roomId,
            SOUND_EVENT_TYPE,
            { url: "mxc://a/bonk", emoji: "mxc://trevors.cloud/picture" },
            "bonk",
        );
    });

    it("refuses someone else's sound without uploading anything", async () => {
        const client = mkClient();
        const room = mkRoom({ bonk: { content: { url: "mxc://a/bonk" } } });
        await expect(setSoundEmoji(client, room, "bonk", picture())).rejects.toThrow(UserFriendlyError);
        expect(client.uploadContent).not.toHaveBeenCalled();
    });

    it("takes the picture away and keeps the sound", async () => {
        const client = mkClient(ADMIN);
        const room = mkRoom({ bonk: { content: { url: "mxc://a/bonk", emoji: "mxc://a/pic" } } });
        await removeSoundEmoji(client, room, "bonk");
        expect(client.sendStateEvent).toHaveBeenCalledWith(
            room.roomId,
            SOUND_EVENT_TYPE,
            { url: "mxc://a/bonk" },
            "bonk",
        );
    });
});

describe("showInCall", () => {
    it("shows the picture only in that room's call", () => {
        const here = addCallIframe(CALL_ROOM_ID);
        const elsewhere = addCallIframe("!other:trevors.cloud");
        showInCall(CALL_ROOM_ID, "blob:picture", "Julia");
        expect(here).toHaveBeenCalledWith("blob:picture", "Julia");
        expect(elsewhere).not.toHaveBeenCalled();
    });
});

describe("installCallReactionsBridge", () => {
    const soundboard = mkRoom({
        bonk: { content: { url: "mxc://a/bonk", emoji: "mxc://a/bonk-pic" } },
        plain: { content: { url: "mxc://a/plain" } },
    });

    function install(client: MatrixClient): { bridge: SoundEmojiBridge; uninstall: () => void } {
        const win = window as Window & { holonetSoundEmojis?: SoundEmojiBridge };
        const uninstall = installCallReactionsBridge(client, win);
        return { bridge: win.holonetSoundEmojis!, uninstall };
    }

    it("lists the sound emojis with pictures the call page can load", async () => {
        vi.mocked(joinSoundboardRoom).mockResolvedValue(soundboard);
        const { bridge, uninstall } = install(mkClient());
        await expect(bridge.list()).resolves.toEqual([{ name: "bonk", image: "blob:picture" }]);
        expect(fetch).toHaveBeenCalledWith("https://media.example/a/bonk-pic");
        uninstall();
        expect((window as { holonetSoundEmojis?: unknown }).holonetSoundEmojis).toBeUndefined();
    });

    it("lists nothing without a soundboard", async () => {
        vi.mocked(joinSoundboardRoom).mockResolvedValue(null);
        const { bridge, uninstall } = install(mkClient());
        await expect(bridge.list()).resolves.toEqual([]);
        uninstall();
    });

    it("plays the sound, shows it in your call and tells the room", async () => {
        vi.mocked(findSoundboardRoom).mockReturnValue(soundboard);
        const show = addCallIframe(CALL_ROOM_ID);
        const client = mkClient();
        const { bridge, uninstall } = install(client);
        await bridge.react(CALL_ROOM_ID, "bonk");
        expect(playSound).toHaveBeenCalledWith(client, soundboard, "bonk", CALL_ROOM_ID);
        expect(client.sendEvent).toHaveBeenCalledWith(CALL_ROOM_ID, CALL_REACTION_EVENT_TYPE, {
            name: "bonk",
            image: "mxc://a/bonk-pic",
        });
        await vi.waitFor(() => expect(show).toHaveBeenCalledWith("blob:picture", ME));
        uninstall();
    });

    it("doesn't tell the room when the sound can't play, and passes on why", async () => {
        vi.mocked(findSoundboardRoom).mockReturnValue(soundboard);
        vi.mocked(playSound).mockRejectedValue(new Error("Wait 2 seconds"));
        const client = mkClient();
        const { bridge, uninstall } = install(client);
        await expect(bridge.react(CALL_ROOM_ID, "bonk")).rejects.toThrow("Wait 2 seconds");
        expect(client.sendEvent).not.toHaveBeenCalled();
        uninstall();
    });

    it("refuses sounds without a picture", async () => {
        vi.mocked(findSoundboardRoom).mockReturnValue(soundboard);
        const { bridge, uninstall } = install(mkClient());
        await expect(bridge.react(CALL_ROOM_ID, "plain")).rejects.toThrow();
        expect(playSound).not.toHaveBeenCalled();
        uninstall();
    });

    describe("other people's sound emojis", () => {
        const callRoom = {
            roomId: CALL_ROOM_ID,
            getMember: (userId: string) => (userId === OTHER ? { name: "Teeps" } : null),
        } as unknown as Room;

        function mkEvent(overrides: { type?: string; sender?: string; ts?: number; image?: string } = {}): MatrixEvent {
            return {
                getType: () => overrides.type ?? CALL_REACTION_EVENT_TYPE,
                getSender: () => overrides.sender ?? OTHER,
                getTs: () => overrides.ts ?? Date.now(),
                getContent: () => ({ name: "bonk", image: overrides.image ?? "mxc://a/bonk-pic" }),
            } as unknown as MatrixEvent;
        }

        function receive(client: MatrixClient, event: MatrixEvent, live = true): void {
            client.emit(RoomEvent.Timeline, event, callRoom, false, false, { liveEvent: live } as never);
        }

        it("floats them up over the call", async () => {
            const show = addCallIframe(CALL_ROOM_ID);
            const client = mkClient();
            const { uninstall } = install(client);
            receive(client, mkEvent());
            await vi.waitFor(() => expect(show).toHaveBeenCalledWith("blob:picture", "Teeps"));
            uninstall();
        });

        it("ignores your own, old ones, history, other events and pictures that aren't on the homeserver", async () => {
            const show = addCallIframe(CALL_ROOM_ID);
            const client = mkClient();
            const { uninstall } = install(client);
            receive(client, mkEvent({ sender: ME }));
            receive(client, mkEvent({ ts: Date.now() - 60_000 }));
            receive(client, mkEvent(), false);
            receive(client, mkEvent({ type: "m.room.message" }));
            receive(client, mkEvent({ image: "https://evil.example/pic.png" }));
            await new Promise((resolve) => setTimeout(resolve, 10));
            expect(show).not.toHaveBeenCalled();
            uninstall();
        });

        it("stops listening when uninstalled", async () => {
            const show = addCallIframe(CALL_ROOM_ID);
            const client = mkClient();
            install(client).uninstall();
            receive(client, mkEvent());
            await new Promise((resolve) => setTimeout(resolve, 10));
            expect(show).not.toHaveBeenCalled();
        });
    });
});
