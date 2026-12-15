/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, type Room } from "matrix-js-sdk/src/matrix";

import { UserFriendlyError } from "../languageHandler";

/**
 * Room state event that marks a room as a voice room in Holonet. Voice rooms are listed in their own
 * section of the room list, show who is in their call, and clicking one joins the call straight away.
 * Kept in room state so every member sees the same voice rooms.
 */
export const VOICE_ROOM_EVENT_TYPE = "cloud.trevors.holonet.voice_room";

/**
 * The same marker as set by the Holocord test builds. Still read, so rooms marked there stay voice rooms;
 * new changes are always written with VOICE_ROOM_EVENT_TYPE.
 */
export const LEGACY_VOICE_ROOM_EVENT_TYPE = "cloud.trevors.holocord.voice_room";

/** Content of the voice room state event. */
export interface VoiceRoomContent {
    /** Whether the room is a voice room. Missing or false means it is an ordinary room. */
    enabled?: boolean;
}

declare module "matrix-js-sdk/src/types" {
    export interface StateEvents {
        [VOICE_ROOM_EVENT_TYPE]: VoiceRoomContent;
        [LEGACY_VOICE_ROOM_EVENT_TYPE]: VoiceRoomContent;
    }
}

const ON_WORDS = new Set(["on", "yes", "true", "enable"]);
const OFF_WORDS = new Set(["off", "no", "false", "disable"]);

/**
 * Whether a room is a voice room: one marked with the voice room state event, or an Element video room.
 * @param room - The room.
 */
export function isVoiceRoom(room: Room): boolean {
    if (room.isCallRoom()) return true;
    // The current marker wins once set, so "/voiceroom off" also turns off a room marked by a Holocord build
    const event =
        room.currentState.getStateEvents(VOICE_ROOM_EVENT_TYPE, "") ??
        room.currentState.getStateEvents(LEGACY_VOICE_ROOM_EVENT_TYPE, "");
    return event?.getContent<VoiceRoomContent>()?.enabled === true;
}

/**
 * Marks a room as a voice room, or back to an ordinary room.
 * @param client - The Matrix client.
 * @param roomId - The room to change.
 * @param input - "on" or "off".
 * @throws UserFriendlyError when the input isn't "on" or "off".
 */
export async function setVoiceRoom(client: MatrixClient, roomId: string, input: string): Promise<void> {
    const value = input.trim().toLowerCase();
    let enabled: boolean;
    if (ON_WORDS.has(value)) enabled = true;
    else if (OFF_WORDS.has(value)) enabled = false;
    else throw new UserFriendlyError("slash_command|holonet_voiceroom|usage");
    await client.sendStateEvent(roomId, VOICE_ROOM_EVENT_TYPE, { enabled }, "");
}
