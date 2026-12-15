/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient } from "matrix-js-sdk/src/matrix";

/** Account data holding the soundboard sounds you've starred, per room, so they follow you between devices. */
export const SOUND_FAVOURITES_EVENT_TYPE = "cloud.trevors.holonet.sound_favourites";

export interface SoundFavourites {
    /** Starred sound names, by room id. */
    rooms?: Record<string, string[]>;
}

declare module "matrix-js-sdk/src/types" {
    export interface AccountDataEvents {
        [SOUND_FAVOURITES_EVENT_TYPE]: SoundFavourites;
    }
}

/**
 * The sounds you've starred in a room.
 * @param favourites - The account data content.
 * @param roomId - The room.
 */
export function favouritesIn(favourites: SoundFavourites | undefined, roomId: string): string[] {
    const names = favourites?.rooms?.[roomId];
    return Array.isArray(names) ? names.filter((name) => typeof name === "string") : [];
}

/**
 * Stars or unstars one of a room's sounds for you.
 * @param client - The Matrix client.
 * @param roomId - The room.
 * @param name - The sound's name.
 * @param favourite - True to star it, false to unstar it.
 */
export async function setSoundFavourite(
    client: MatrixClient,
    roomId: string,
    name: string,
    favourite: boolean,
): Promise<void> {
    const current = client.getAccountData(SOUND_FAVOURITES_EVENT_TYPE)?.getContent<SoundFavourites>() ?? {};
    const names = favouritesIn(current, roomId).filter((n) => n !== name);
    if (favourite) names.push(name);

    const rooms = { ...current.rooms };
    if (names.length) rooms[roomId] = names;
    else delete rooms[roomId];
    await client.setAccountData(SOUND_FAVOURITES_EVENT_TYPE, { ...current, rooms });
}
