/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { KnownMembership, type MatrixClient, Preset, type Room, Visibility } from "matrix-js-sdk/src/matrix";

import SdkConfig from "../SdkConfig";
import { DEFAULT_EVENTS_POWER_LEVEL } from "../createRoom";
import { SOUND_EVENT_TYPE } from "./sounds";

/**
 * Holonet keeps one soundboard for the whole app: the sounds are state events in a single shared room, found by its
 * alias. Everyone joins it the first time they open the soundboard; sounds play into whatever call they're in.
 */

/** Local part of the soundboard room's alias when holonet_soundboard_room isn't configured. */
const DEFAULT_ALIAS_LOCALPART = "soundboard";

/**
 * The shared soundboard room's alias: holonet_soundboard_room from config, or #soundboard on the user's server.
 * @param client - The Matrix client.
 */
export function soundboardAlias(client: MatrixClient): string {
    return SdkConfig.get().holonet_soundboard_room || `#${DEFAULT_ALIAS_LOCALPART}:${client.getDomain()}`;
}

function hasAlias(room: Room, alias: string): boolean {
    return room.getCanonicalAlias() === alias || room.getAltAliases().includes(alias);
}

/**
 * Finds the shared soundboard room among the rooms the user has joined.
 * @param client - The Matrix client.
 * @returns The room, or null if the user hasn't joined it (or it doesn't exist).
 */
export function findSoundboardRoom(client: MatrixClient): Room | null {
    const alias = soundboardAlias(client);
    return (
        client.getRooms().find((room) => room.getMyMembership() === KnownMembership.Join && hasAlias(room, alias)) ??
        null
    );
}

/**
 * Finds the shared soundboard room, joining it first if needed.
 * @param client - The Matrix client.
 * @returns The room, or null if no room has the soundboard alias yet.
 * @throws When joining fails for another reason.
 */
export async function joinSoundboardRoom(client: MatrixClient): Promise<Room | null> {
    const joined = findSoundboardRoom(client);
    if (joined) return joined;
    try {
        return await client.joinRoom(soundboardAlias(client));
    } catch (e) {
        if ((e as { errcode?: string }).errcode === "M_NOT_FOUND") return null;
        throw e;
    }
}

/**
 * Creates the shared soundboard room: public to join, unencrypted, with everyone allowed to add sounds.
 * The creator is its admin, so they can remove and replace sounds.
 * @param client - The Matrix client.
 * @returns The new room's id.
 */
export async function createSoundboardRoom(client: MatrixClient): Promise<string> {
    const alias = soundboardAlias(client);
    const { room_id: roomId } = await client.createRoom({
        name: "Soundboard",
        topic: "Holonet's shared soundboard. Open it from the soundboard button at the bottom of the room list.",
        preset: Preset.PublicChat,
        visibility: Visibility.Private,
        // The local part of the alias, which must be on the user's own server
        room_alias_name: alias.slice(1).split(":")[0],
        power_level_content_override: {
            events: { ...DEFAULT_EVENTS_POWER_LEVEL, [SOUND_EVENT_TYPE]: 0 },
        },
    });
    return roomId;
}
