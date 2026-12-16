/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { EventType, type IPowerLevelsContent, type MatrixClient, type Room } from "matrix-js-sdk/src/matrix";

import { mediaFromMxc } from "../customisations/Media";
import { UserFriendlyError } from "../languageHandler";
import SdkConfig from "../SdkConfig";

/** Room state event for one soundboard sound. The state key is the sound's name. */
export const SOUND_EVENT_TYPE = "cloud.trevors.holonet.sound";

/** Content of a sound state event. An empty object means the sound was removed. */
export interface SoundContent {
    /** mxc:// URL of the audio file */
    url?: string;
    /** mxc:// URL of a picture: puts the sound in the call reaction menu as a sound emoji (see callReactions.ts) */
    emoji?: string;
}

declare module "matrix-js-sdk/src/types" {
    export interface StateEvents {
        [SOUND_EVENT_TYPE]: SoundContent;
    }
}

/** Largest sound file accepted, so sounds stay short and quick to load. */
export const MAX_SOUND_BYTES = 2 * 1024 * 1024;

/** Longest sound the call soundboard plays (see res/holonet/holonet-soundboard.js). */
export const MAX_SOUND_SECONDS = 15;

/** How long each user waits after playing a sound before they can play another, so the soundboard can't be spammed. */
export const SOUND_COOLDOWN_MS = 3000;

/** When this user last started playing a sound (Date.now()), for the cooldown. */
let lastPlayedAt = -Infinity;

/** Volume sounds play at until the user picks one with the soundboard's slider, from 0 to 1. */
export const DEFAULT_SOUND_VOLUME = 0.7;

/** Where this device keeps the soundboard volume the user picked. */
const SOUND_VOLUME_KEY = "holonet_sound_volume";

/** The volume sounds play at, from 0 to 1, as picked with the soundboard's slider on this device. */
export function getSoundVolume(): number {
    const value = Number.parseFloat(localStorage.getItem(SOUND_VOLUME_KEY) ?? "");
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : DEFAULT_SOUND_VOLUME;
}

/**
 * Remembers the volume sounds play at on this device.
 * @param volume - From 0 to 1.
 */
export function setSoundVolume(volume: number): void {
    localStorage.setItem(SOUND_VOLUME_KEY, String(Math.min(1, Math.max(0, volume))));
}

/** Length of a YouTube clip when none is given. */
export const DEFAULT_CLIP_SECONDS = 10;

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

/** Which part of a YouTube video to use as a sound, in seconds. */
export interface ClipRange {
    start: number;
    seconds: number;
}

const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"]);

/**
 * Whether a link points at a YouTube video page (which needs the sound clipper service), not an audio file.
 * @param link - The link.
 */
export function isYouTubeLink(link: string): boolean {
    try {
        const url = new URL(link.trim());
        return url.protocol === "https:" && YOUTUBE_HOSTS.has(url.hostname.toLowerCase());
    } catch {
        return false;
    }
}

/**
 * Reads a time such as "83", "1:23", "1:02:03", "83s" or "1m23s" as seconds.
 * @returns The seconds, or null if it isn't a time.
 */
export function parseTime(text: string): number | null {
    const value = text.trim().toLowerCase();
    if (/^\d+(\.\d+)?$/.test(value)) return Number(value);
    if (/^\d+(:\d{1,2}){1,2}(\.\d+)?$/.test(value)) {
        return value.split(":").reduce((total, part) => total * 60 + Number(part), 0);
    }
    const units = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);
    if (units && value) return Number(units[1] ?? 0) * 3600 + Number(units[2] ?? 0) * 60 + Number(units[3] ?? 0);
    return null;
}

/**
 * Works out which part of a YouTube video to clip, from the optional start and length the user typed.
 * Without a start, the link's own time (`?t=1m5s`, from YouTube's Share > Start at) is used.
 * @param link - The YouTube link.
 * @param startText - The start time the user typed, if any.
 * @param secondsText - The length the user typed, if any.
 * @throws UserFriendlyError when the times aren't usable.
 */
export function parseClipRange(link: string, startText?: string, secondsText?: string): ClipRange {
    let start = 0;
    if (startText) {
        const parsed = parseTime(startText);
        if (parsed === null) throw new UserFriendlyError("slash_command|holonet_sound|bad_time");
        start = parsed;
    } else {
        const fromLink = new URL(link.trim()).searchParams.get("t");
        start = (fromLink && parseTime(fromLink)) || 0;
    }
    let seconds = DEFAULT_CLIP_SECONDS;
    if (secondsText) {
        const parsed = parseTime(secondsText);
        if (parsed === null || parsed <= 0 || parsed > MAX_SOUND_SECONDS) {
            throw new UserFriendlyError("slash_command|holonet_sound|bad_length", {
                max: MAX_SOUND_SECONDS,
                cause: undefined,
            });
        }
        seconds = parsed;
    }
    return { start, seconds };
}

/**
 * Asks the Holonet sound clipper service (holonet/server/sound-clipper) for a short clip of a YouTube video.
 * The service checks we're a member of the homeserver with an OpenID token, so our access token never leaves it.
 * @param client - The Matrix client.
 * @param link - The YouTube link.
 * @param range - Which part of the video to use.
 * @returns The clip, as Ogg Opus audio.
 * @throws UserFriendlyError when the service isn't set up or the clip can't be made.
 */
async function clipFromYouTube(client: MatrixClient, link: string, range: ClipRange): Promise<Blob> {
    const service = SdkConfig.get().holonet_sound_clipper_url;
    if (!service) throw new UserFriendlyError("slash_command|holonet_sound|youtube_unavailable");

    let response: Response;
    try {
        const token = await client.getOpenIdToken();
        response = await fetch(service, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                url: link,
                start: range.start,
                seconds: range.seconds,
                openid_token: token.access_token,
            }),
        });
    } catch (cause) {
        throw new UserFriendlyError("slash_command|holonet_sound|youtube_failed", { cause });
    }
    if (response.status === 429) throw new UserFriendlyError("slash_command|holonet_sound|youtube_slow_down");
    if (!response.ok) {
        throw new UserFriendlyError("slash_command|holonet_sound|youtube_failed", {
            cause: new Error(`HTTP ${response.status}`),
        });
    }
    return response.blob();
}

/**
 * Whether the user can replace and remove the room's sounds: only room admins (people who can change the room's
 * permissions). Anyone who can add sounds can add new ones.
 * Note: this is checked by Holonet, not the server. Matrix permissions can't tell adding a sound from replacing or
 * removing one, since all three send the same state event.
 * @param room - The room.
 * @param userId - The user.
 */
export function canManageSounds(room: Room, userId: string): boolean {
    return room.currentState.maySendStateEvent(EventType.RoomPowerLevels, userId);
}

/** Stops anyone but an admin from replacing a sound that already exists. */
function checkNameFree(client: MatrixClient, roomId: string, key: string): void {
    const room = client.getRoom(roomId);
    if (!room || canManageSounds(room, client.getSafeUserId())) return;
    const existing = room.currentState.getStateEvents(SOUND_EVENT_TYPE, key)?.getContent<SoundContent>().url;
    if (existing)
        throw new UserFriendlyError("slash_command|holonet_sound|name_taken", { name: key, cause: undefined });
}

/**
 * Adds a sound to the room's soundboard, or replaces one with the same name (admins only).
 * @param client - The Matrix client.
 * @param roomId - The room.
 * @param name - The sound's name.
 * @param link - An mxc:// link, an https:// link to an audio file, or a YouTube link. Web files are uploaded to the
 *     homeserver.
 * @param startText - For YouTube links: where the clip starts, such as "1:23". Defaults to the link's own time.
 * @param secondsText - For YouTube links: how long the clip is, up to 15 seconds. Defaults to 10.
 * @param emoji - mxc:// URL of a picture that makes the sound a sound emoji in calls (see callReactions.ts).
 * @throws UserFriendlyError when the name or file isn't usable.
 */
export async function addSound(
    client: MatrixClient,
    roomId: string,
    name: string,
    link: string,
    startText?: string,
    secondsText?: string,
    emoji?: string,
): Promise<void> {
    // A link where the name should be means the name was left out: say so rather than "bad name"
    if (/^(https?|mxc):\/\//i.test(name.trim()))
        throw new UserFriendlyError("slash_command|holonet_sound|missing_name");
    const key = parseSoundName(name);
    checkNameFree(client, roomId, key);
    const value = link.trim();
    if (value.startsWith("mxc://")) {
        await client.sendStateEvent(roomId, SOUND_EVENT_TYPE, { url: value, ...(emoji && { emoji }) }, key);
        return;
    }
    if (!value.startsWith("https://")) throw new UserFriendlyError("slash_command|holonet_sound|usage");

    let blob: Blob;
    if (isYouTubeLink(value)) {
        blob = await clipFromYouTube(client, value, parseClipRange(value, startText, secondsText));
    } else {
        try {
            const response = await fetch(value);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            blob = await response.blob();
        } catch (cause) {
            throw new UserFriendlyError("slash_command|holonet_sound|download_failed", { cause });
        }
    }
    await uploadSound(client, roomId, key, blob, emoji);
}

/**
 * Adds a sound from an audio file the user picked, or replaces one with the same name (admins only).
 * @param client - The Matrix client.
 * @param roomId - The room.
 * @param name - The sound's name.
 * @param file - The audio file.
 * @param emoji - mxc:// URL of a picture that makes the sound a sound emoji in calls (see callReactions.ts).
 * @throws UserFriendlyError when the name or file isn't usable.
 */
export async function addSoundFromFile(
    client: MatrixClient,
    roomId: string,
    name: string,
    file: Blob,
    emoji?: string,
): Promise<void> {
    const key = parseSoundName(name);
    checkNameFree(client, roomId, key);
    await uploadSound(client, roomId, key, file, emoji);
}

/** Checks an audio file, uploads it to the homeserver and saves it as the room's sound called `key`. */
async function uploadSound(
    client: MatrixClient,
    roomId: string,
    key: string,
    blob: Blob,
    emoji?: string,
): Promise<void> {
    if (!blob.type.startsWith("audio/")) throw new UserFriendlyError("slash_command|holonet_sound|not_audio");
    if (blob.size > MAX_SOUND_BYTES) throw new UserFriendlyError("slash_command|holonet_sound|too_large");

    const { content_uri: url } = await client.uploadContent(blob, { type: blob.type });
    await client.sendStateEvent(roomId, SOUND_EVENT_TYPE, { url, ...(emoji && { emoji }) }, key);
}

/**
 * The power level needed to add, replace or remove sounds in a room.
 * @param room - The room.
 */
export function soundAddLevel(room: Room): number {
    const content = room.currentState.getStateEvents(EventType.RoomPowerLevels, "")?.getContent<IPowerLevelsContent>();
    if (!content) return 0;
    const level = content.events?.[SOUND_EVENT_TYPE];
    if (Number.isSafeInteger(level)) return level!;
    return Number.isSafeInteger(content.state_default) ? content.state_default! : 50;
}

/**
 * Whether the user can let everyone in the room add sounds: only sounds aren't open to everyone yet, and they're
 * allowed to change the room's permissions.
 * @param room - The room.
 * @param userId - The user.
 */
export function canLetEveryoneAddSounds(room: Room, userId: string): boolean {
    return soundAddLevel(room) > 0 && room.currentState.maySendStateEvent(EventType.RoomPowerLevels, userId);
}

/**
 * Lets everyone in the room add sounds, by setting the sound event's power level to 0. Holonet still keeps replacing
 * and removing sounds to admins (see canManageSounds).
 * @param client - The Matrix client.
 * @param room - The room.
 */
export async function letEveryoneAddSounds(client: MatrixClient, room: Room): Promise<void> {
    const content =
        room.currentState.getStateEvents(EventType.RoomPowerLevels, "")?.getContent<IPowerLevelsContent>() ?? {};
    await client.sendStateEvent(
        room.roomId,
        EventType.RoomPowerLevels,
        { ...content, events: { ...content.events, [SOUND_EVENT_TYPE]: 0 } },
        "",
    );
}

/**
 * Removes a sound from the room's soundboard. Only room admins can.
 * @param client - The Matrix client.
 * @param roomId - The room.
 * @param name - The sound's name.
 * @throws UserFriendlyError when the user isn't an admin of the room.
 */
export async function removeSound(client: MatrixClient, roomId: string, name: string): Promise<void> {
    const key = parseSoundName(name);
    const room = client.getRoom(roomId);
    if (room && !canManageSounds(room, client.getSafeUserId())) {
        throw new UserFriendlyError("slash_command|holonet_sound|remove_admins_only");
    }
    await client.sendStateEvent(roomId, SOUND_EVENT_TYPE, {}, key);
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
 * Plays one of the soundboard's sounds into a call, for everyone in it, at the volume from {@link getSoundVolume}.
 * @param client - The Matrix client.
 * @param soundRoom - The room holding the sounds (the shared soundboard room).
 * @param name - The sound's name.
 * @param callRoomId - The room whose call to play into.
 * @throws UserFriendlyError when the sound doesn't exist, the user isn't in the call, the user played a sound in the
 *   last {@link SOUND_COOLDOWN_MS}, or it can't play.
 */
export async function playSound(
    client: MatrixClient,
    soundRoom: Room,
    name: string,
    callRoomId: string,
): Promise<void> {
    const key = parseSoundName(name);
    const mxc = soundRoom.currentState.getStateEvents(SOUND_EVENT_TYPE, key)?.getContent<SoundContent>().url;
    if (!mxc) throw new UserFriendlyError("slash_command|holonet_sound|unknown_sound", { name: key, cause: undefined });

    const soundboard = findCallSoundboard(callRoomId);
    if (!soundboard) throw new UserFriendlyError("slash_command|holonet_sound|not_in_call");

    // The cooldown is per user: it covers both /sound and the panel, and starts when a sound starts. It's counted
    // before the download so quick repeated clicks can't slip through, and given back if the sound doesn't play.
    const now = Date.now();
    const waitMs = lastPlayedAt + SOUND_COOLDOWN_MS - now;
    if (waitMs > 0) {
        throw new UserFriendlyError("slash_command|holonet_sound|cooldown", {
            count: Math.ceil(waitMs / 1000),
            cause: undefined,
        });
    }
    const previous = lastPlayedAt;
    lastPlayedAt = now;

    try {
        const url = mediaFromMxc(mxc, client).srcHttp;
        if (!url) throw new Error("No download URL");
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        await soundboard.play(await response.arrayBuffer(), getSoundVolume());
    } catch (cause) {
        lastPlayedAt = previous;
        throw new UserFriendlyError("slash_command|holonet_sound|play_failed", { cause });
    }
}
