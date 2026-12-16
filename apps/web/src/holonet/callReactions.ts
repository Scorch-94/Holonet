/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Sound emojis: soundboard sounds that have a picture show up in Element Call's reaction menu. Picking one plays the
 * sound into the call (like the soundboard, through your microphone, so everyone hears it) and sends a
 * `cloud.trevors.holonet.call_reaction` event to the call's room, which makes the picture float up over the call for
 * everyone using Holonet.
 *
 * The Element Call page side is res/holonet/holonet-call-reactions.js. It asks Holonet for the sound emojis and sends
 * them through `window.holonetSoundEmojis` (see {@link installCallReactionsBridge}), and Holonet shows other people's
 * reactions by calling `window.holonetCallReactions.show()` on that page.
 */

import {
    type MatrixClient,
    type MatrixEvent,
    type Room,
    RoomEvent,
    type IRoomTimelineData,
} from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { mediaFromMxc } from "../customisations/Media";
import { UserFriendlyError } from "../languageHandler";
import { canManageSounds, parseSoundName, playSound, SOUND_EVENT_TYPE, type SoundContent } from "./sounds";
import { findSoundboardRoom, joinSoundboardRoom } from "./soundboardRoom";

/** Room event sent to a call's room when someone picks a sound emoji. */
export const CALL_REACTION_EVENT_TYPE = "cloud.trevors.holonet.call_reaction";

/** Content of a call reaction event. */
export interface CallReactionContent {
    /** The sound's name in the shared soundboard */
    name: string;
    /** mxc:// URL of the sound emoji's picture */
    image: string;
}

declare module "matrix-js-sdk/src/types" {
    export interface TimelineEvents {
        [CALL_REACTION_EVENT_TYPE]: CallReactionContent;
    }
}

/** Largest picture accepted for a sound emoji. */
export const MAX_EMOJI_BYTES = 512 * 1024;

/** Picture types a sound emoji can use. */
export const EMOJI_IMAGE_TYPES = ["image/png", "image/gif", "image/webp", "image/jpeg"];

/** Reactions older than this when they arrive (after being offline, say) aren't shown. */
const MAX_REACTION_AGE_MS = 15_000;

const CALL_FRAME_SELECTOR = 'iframe[src*="/widgets/element-call/"]';

/** A sound emoji, as listed for the Element Call page. */
export interface SoundEmoji {
    /** The sound's name */
    name: string;
    /** A URL the Element Call page can load the picture from (a blob: URL) */
    image: string;
}

/** What the Element Call page can call on the Holonet window. */
export interface SoundEmojiBridge {
    /** Lists the sound emojis. */
    list(): Promise<SoundEmoji[]>;
    /**
     * Plays a sound emoji into the call in the given room and shows it to everyone.
     * @throws Error with a message for the user when it can't (cooldown, not in the call, ...).
     */
    react(callRoomId: string, name: string): Promise<void>;
}

/** What holonet-call-reactions.js puts on the Element Call page's window. */
interface CallReactionsFrame {
    holonetCallReactions?: {
        /** Floats a picture up over the call, with a label (who sent it). */
        show(image: string, label: string): void;
    };
}

/**
 * The picture of each sound that has one, by sound name, alphabetically.
 * @param room - The shared soundboard room.
 */
export function listSoundEmojis(room: Room): { name: string; image: string }[] {
    return room.currentState
        .getStateEvents(SOUND_EVENT_TYPE)
        .map((event) => ({ name: event.getStateKey()!, content: event.getContent<SoundContent>() }))
        .filter(({ content }) => typeof content.url === "string" && isMxc(content.emoji))
        .map(({ name, content }) => ({ name, image: content.emoji! }))
        .sort((a, b) => a.name.localeCompare(b.name));
}

function isMxc(value: unknown): value is string {
    return typeof value === "string" && value.startsWith("mxc://");
}

/**
 * Whether the user can give a sound a picture or change it: whoever added the sound, and the soundboard's admins.
 * Like the rest of the soundboard rules, this is checked by Holonet, not the server.
 * @param room - The shared soundboard room.
 * @param userId - The user.
 * @param name - The sound's name.
 */
export function canSetSoundEmoji(room: Room, userId: string, name: string): boolean {
    const event = room.currentState.getStateEvents(SOUND_EVENT_TYPE, name);
    if (!event || typeof event.getContent<SoundContent>().url !== "string") return false;
    if (!room.currentState.maySendStateEvent(SOUND_EVENT_TYPE, userId)) return false;
    return event.getSender() === userId || canManageSounds(room, userId);
}

/**
 * Checks a picture for a sound emoji.
 * @throws UserFriendlyError when it isn't a supported picture or is too big.
 */
export function checkEmojiImage(file: Blob): void {
    if (!EMOJI_IMAGE_TYPES.includes(file.type)) throw new UserFriendlyError("holonet_soundboard|emoji_not_image");
    if (file.size > MAX_EMOJI_BYTES) throw new UserFriendlyError("holonet_soundboard|emoji_too_large");
}

/**
 * Checks and uploads a picture for a sound emoji.
 * @param client - The Matrix client.
 * @param file - The picture.
 * @returns Its mxc:// URL.
 * @throws UserFriendlyError when it isn't a supported picture or is too big.
 */
export async function uploadSoundEmoji(client: MatrixClient, file: Blob): Promise<string> {
    checkEmojiImage(file);
    const { content_uri: url } = await client.uploadContent(file, { type: file.type });
    return url;
}

/**
 * Gives a sound a picture, which puts it in the call reaction menu, or changes its picture.
 * @param client - The Matrix client.
 * @param room - The shared soundboard room.
 * @param name - The sound's name.
 * @param file - The picture.
 * @throws UserFriendlyError when the picture isn't usable or the user isn't allowed.
 */
export async function setSoundEmoji(client: MatrixClient, room: Room, name: string, file: Blob): Promise<void> {
    const key = parseSoundName(name);
    if (!canSetSoundEmoji(room, client.getSafeUserId(), key)) {
        throw new UserFriendlyError("holonet_soundboard|emoji_not_allowed");
    }
    const emoji = await uploadSoundEmoji(client, file);
    // Read the sound again after the upload, so a sound replaced meanwhile keeps its new file
    const content = room.currentState.getStateEvents(SOUND_EVENT_TYPE, key)?.getContent<SoundContent>() ?? {};
    await client.sendStateEvent(room.roomId, SOUND_EVENT_TYPE, { ...content, emoji }, key);
}

/**
 * Takes a sound's picture away, so it leaves the call reaction menu. The sound stays on the soundboard.
 * @param client - The Matrix client.
 * @param room - The shared soundboard room.
 * @param name - The sound's name.
 * @throws UserFriendlyError when the user isn't allowed.
 */
export async function removeSoundEmoji(client: MatrixClient, room: Room, name: string): Promise<void> {
    const key = parseSoundName(name);
    if (!canSetSoundEmoji(room, client.getSafeUserId(), key)) {
        throw new UserFriendlyError("holonet_soundboard|emoji_not_allowed");
    }
    const content = { ...room.currentState.getStateEvents(SOUND_EVENT_TYPE, key)?.getContent<SoundContent>() };
    delete content.emoji;
    await client.sendStateEvent(room.roomId, SOUND_EVENT_TYPE, content, key);
}

/** Downloaded pictures, as blob: URLs, by mxc:// URL. They're small and few, so they're kept for the session. */
const imageCache = new Map<string, Promise<string>>();

/** Forgets the downloaded pictures (for tests). */
export function clearSoundEmojiCache(): void {
    imageCache.clear();
}

/**
 * Downloads a sound emoji picture and gives a blob: URL for it, which the Element Call page (same origin) can show.
 * The download goes through the homeserver's authenticated media like the rest of Element.
 */
function loadImage(client: MatrixClient, mxc: string): Promise<string> {
    let url = imageCache.get(mxc);
    if (!url) {
        url = (async (): Promise<string> => {
            const http = mediaFromMxc(mxc, client).srcHttp;
            if (!http) throw new Error("No download URL");
            const response = await fetch(http);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const blob = await response.blob();
            if (!blob.type.startsWith("image/") || blob.size > MAX_EMOJI_BYTES) throw new Error("Not a usable picture");
            return URL.createObjectURL(blob);
        })();
        imageCache.set(mxc, url);
        // Let a failed download be tried again next time
        url.catch(() => imageCache.delete(mxc));
    }
    return url;
}

/** The Element Call pages open for a room's call. */
function callFrames(roomId: string, doc: Document): HTMLIFrameElement[] {
    return [...doc.querySelectorAll<HTMLIFrameElement>(CALL_FRAME_SELECTOR)].filter((iframe) => {
        try {
            // Element Call's parameters are in the hash: #?roomId=...&userId=...
            return new URLSearchParams(new URL(iframe.src).hash.replace(/^#\??/, "")).get("roomId") === roomId;
        } catch {
            return false;
        }
    });
}

/**
 * Shows a sound emoji floating up over a room's call, if this window has that call open.
 * @param roomId - The call's room.
 * @param image - The picture's blob: URL.
 * @param label - Who sent it.
 * @param doc - The document with the call in it.
 */
export function showInCall(roomId: string, image: string, label: string, doc: Document = document): void {
    for (const frame of callFrames(roomId, doc)) {
        try {
            (frame.contentWindow as (Window & CallReactionsFrame) | null)?.holonetCallReactions?.show(image, label);
        } catch (e) {
            logger.debug("Couldn't show a sound emoji in the call", e);
        }
    }
}

/** Turns an error into a sentence for the Element Call page. */
function messageOf(error: unknown): string {
    if (error instanceof UserFriendlyError && error.translatedMessage) return error.translatedMessage;
    return error instanceof Error ? error.message : String(error);
}

/**
 * Lets the Element Call page list and send sound emojis, by putting `holonetSoundEmojis` on the window, and shows
 * other people's sound emojis in the call when they arrive.
 * @param client - The Matrix client.
 * @param win - The Holonet window; the real one unless a test passes its own.
 * @returns A function that undoes both.
 */
export function installCallReactionsBridge(
    client: MatrixClient,
    win: Window & { holonetSoundEmojis?: SoundEmojiBridge } = window,
): () => void {
    const doc = win.document;
    const bridge: SoundEmojiBridge = {
        list: async () => {
            // Joins the shared soundboard the first time, like opening the soundboard panel does
            const room = await joinSoundboardRoom(client);
            if (!room) return [];
            const emojis = await Promise.all(
                listSoundEmojis(room).map(async ({ name, image }) => {
                    try {
                        return { name, image: await loadImage(client, image) };
                    } catch (e) {
                        logger.warn(`Couldn't load the picture for sound emoji ${name}`, e);
                        return null;
                    }
                }),
            );
            return emojis.filter((emoji): emoji is SoundEmoji => emoji !== null);
        },
        react: async (callRoomId, name) => {
            try {
                const room = findSoundboardRoom(client);
                if (!room) throw new UserFriendlyError("holonet_soundboard|emoji_unknown");
                const key = parseSoundName(name);
                const image = room.currentState.getStateEvents(SOUND_EVENT_TYPE, key)?.getContent<SoundContent>().emoji;
                if (!isMxc(image)) throw new UserFriendlyError("holonet_soundboard|emoji_unknown");
                // Plays the sound for everyone, with the soundboard's cooldown and volume
                await playSound(client, room, key, callRoomId);
                const me = client.getRoom(callRoomId)?.getMember(client.getSafeUserId())?.name;
                loadImage(client, image).then(
                    (url) => showInCall(callRoomId, url, me ?? client.getSafeUserId(), doc),
                    (e) => logger.warn("Couldn't load a sound emoji picture", e),
                );
                await client.sendEvent(callRoomId, CALL_REACTION_EVENT_TYPE, { name: key, image });
            } catch (e) {
                throw new Error(messageOf(e));
            }
        },
    };
    win.holonetSoundEmojis = bridge;

    const onTimeline = (
        event: MatrixEvent,
        room: Room | undefined,
        toStartOfTimeline: boolean | undefined,
        removed: boolean,
        data: IRoomTimelineData,
    ): void => {
        if (!room || toStartOfTimeline || removed || !data.liveEvent) return;
        // Our own reactions are shown when we send them
        if (event.getSender() === client.getSafeUserId()) return;
        if (Date.now() - event.getTs() > MAX_REACTION_AGE_MS) return;
        void (async (): Promise<void> => {
            await client.decryptEventIfNeeded(event);
            if (event.getType() !== CALL_REACTION_EVENT_TYPE) return;
            const image = event.getContent<CallReactionContent>().image;
            if (!isMxc(image) || callFrames(room.roomId, doc).length === 0) return;
            const label = room.getMember(event.getSender()!)?.name ?? event.getSender()!;
            showInCall(room.roomId, await loadImage(client, image), label, doc);
        })().catch((e) => logger.warn("Couldn't show a sound emoji", e));
    };
    client.on(RoomEvent.Timeline, onTimeline);

    return () => {
        client.off(RoomEvent.Timeline, onTimeline);
        if (win.holonetSoundEmojis === bridge) delete win.holonetSoundEmojis;
    };
}
