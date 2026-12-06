/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, type Room } from "matrix-js-sdk/src/matrix";

import { mediaFromMxc } from "../customisations/Media";
import { UserFriendlyError } from "../languageHandler";

/** Room state event for one soundboard sound. The state key is the sound's name. */
export const SOUND_EVENT_TYPE = "cloud.trevors.holonet.sound";

/** Content of a sound state event. An empty object means the sound was removed. */
export interface SoundContent {
    /** mxc:// URL of the audio file */
    url?: string;
}

declare module "matrix-js-sdk/src/types" {
    export interface StateEvents {
        [SOUND_EVENT_TYPE]: SoundContent;
    }
}

/** Largest sound file accepted, so sounds stay short and quick to load. */
export const MAX_SOUND_BYTES = 2 * 1024 * 1024;

/** Sound names: lowercase letters, numbers, dashes and underscores. */
const SOUND_NAME = /^[a-z0-9_-]{1,32}$/;

/** What the soundboard script in the Element Call page offers (see res/holonet/holonet-soundboard.js). */
interface Soundboard {
    isReady(): boolean;
    play(data: ArrayBuffer, volume?: number): Promise<void>;
}

/**
 * Lists the room's soundboard sounds by name, alphabetically.
 * @param room - The room.
 */
export function listSounds(room: Room): string[] {
    return room.currentState
        .getStateEvents(SOUND_EVENT_TYPE)
        .filter((event) => typeof event.getContent<SoundContent>().url === "string")
        .map((event) => event.getStateKey()!)
        .sort();
}

/**
 * Normalises and checks a sound name.
 * @throws UserFriendlyError when the name isn't allowed.
 */
export function parseSoundName(name: string): string {
    const normalised = name.trim().toLowerCase();
    if (!SOUND_NAME.test(normalised)) throw new UserFriendlyError("slash_command|holonet_sound|bad_name");
    return normalised;
}

/**
 * Adds a sound to the room's soundboard, or replaces one with the same name.
 * @param client - The Matrix client.
 * @param roomId - The room.
 * @param name - The sound's name.
 * @param link - An mxc:// or https:// link to an audio file. Web files are uploaded to the homeserver.
 * @throws UserFriendlyError when the name or file isn't usable.
 */
export async function addSound(client: MatrixClient, roomId: string, name: string, link: string): Promise<void> {
    const key = parseSoundName(name);
    const value = link.trim();
    if (value.startsWith("mxc://")) {
        await client.sendStateEvent(roomId, SOUND_EVENT_TYPE, { url: value }, key);
        return;
    }
    if (!value.startsWith("https://")) throw new UserFriendlyError("slash_command|holonet_sound|usage");

    let blob: Blob;
    try {
        const response = await fetch(value);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        blob = await response.blob();
    } catch (cause) {
        throw new UserFriendlyError("slash_command|holonet_sound|download_failed", { cause });
    }
    if (!blob.type.startsWith("audio/")) throw new UserFriendlyError("slash_command|holonet_sound|not_audio");
    if (blob.size > MAX_SOUND_BYTES) throw new UserFriendlyError("slash_command|holonet_sound|too_large");

    const { content_uri: url } = await client.uploadContent(blob, { type: blob.type });
    await client.sendStateEvent(roomId, SOUND_EVENT_TYPE, { url }, key);
}

/**
 * Removes a sound from the room's soundboard.
 * @param client - The Matrix client.
 * @param roomId - The room.
 * @param name - The sound's name.
 */
export async function removeSound(client: MatrixClient, roomId: string, name: string): Promise<void> {
    await client.sendStateEvent(roomId, SOUND_EVENT_TYPE, {}, parseSoundName(name));
}

/**
 * Finds the soundboard in the room's open Element Call, if the user has joined it with a microphone.
 * @param roomId - The room whose call to look for.
 * @param doc - The document to search (for tests).
 */
export function findCallSoundboard(roomId: string, doc: Document = document): Soundboard | null {
    for (const iframe of doc.querySelectorAll<HTMLIFrameElement>('iframe[src*="/widgets/element-call/"]')) {
        let callRoomId: string | null = null;
        try {
            // Element Call's parameters are in the hash: #?roomId=...&userId=...
            callRoomId = new URLSearchParams(new URL(iframe.src).hash.replace(/^#\??/, "")).get("roomId");
        } catch {
            continue;
        }
        if (callRoomId !== roomId) continue;
        try {
            const soundboard = (iframe.contentWindow as (Window & { holonetSoundboard?: Soundboard }) | null)
                ?.holonetSoundboard;
            if (soundboard?.isReady()) return soundboard;
        } catch {
            // Not reachable (a different origin): no soundboard
        }
    }
    return null;
}

/**
 * Plays one of the room's sounds into the room's call, for everyone in it.
 * @param client - The Matrix client.
 * @param room - The room.
 * @param name - The sound's name.
 * @throws UserFriendlyError when the sound doesn't exist, the user isn't in the call, or it can't play.
 */
export async function playSound(client: MatrixClient, room: Room, name: string): Promise<void> {
    const key = parseSoundName(name);
    const mxc = room.currentState.getStateEvents(SOUND_EVENT_TYPE, key)?.getContent<SoundContent>().url;
    if (!mxc) throw new UserFriendlyError("slash_command|holonet_sound|unknown_sound", { name: key, cause: undefined });

    const soundboard = findCallSoundboard(room.roomId);
    if (!soundboard) throw new UserFriendlyError("slash_command|holonet_sound|not_in_call");

    try {
        const url = mediaFromMxc(mxc, client).srcHttp;
        if (!url) throw new Error("No download URL");
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        await soundboard.play(await response.arrayBuffer());
    } catch (cause) {
        throw new UserFriendlyError("slash_command|holonet_sound|play_failed", { cause });
    }
}
