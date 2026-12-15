/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { DEFINITIONS } from "./achievements.js";

/**
 * Finds the achievements room by alias, or creates it. The room is readable by anyone on the
 * server (so every Holonet app can show badges) but only the bot can change progress.
 * @param {any} client - matrix-bot-sdk MatrixClient.
 * @param {string} alias - e.g. #achievements:trevors.cloud
 * @param {string[]} admins - User ids given admin in the room.
 * @returns {Promise<string>} The room id.
 */
export async function ensureAchievementsRoom(client, alias, admins) {
    try {
        const roomId = await client.resolveRoom(alias);
        await client.joinRoom(roomId);
        return roomId;
    } catch (e) {
        if (e?.body?.errcode !== "M_NOT_FOUND" && e?.statusCode !== 404) throw e;
    }
    const botUserId = await client.getUserId();
    const users = { [botUserId]: 100 };
    for (const admin of admins) users[admin] = 100;
    const localpart = alias.slice(1).split(":")[0];
    return client.createRoom({
        room_alias_name: localpart,
        name: "Achievements",
        topic: "Holonet achievement progress. Kept up to date by the achievements bot.",
        preset: "public_chat",
        visibility: "private",
        invite: admins,
        initial_state: [
            { type: "m.room.history_visibility", state_key: "", content: { history_visibility: "world_readable" } },
        ],
        power_level_content_override: {
            users,
            users_default: 0,
            events_default: 100,
            state_default: 100,
            events: { [DEFINITIONS.stateEventType]: 100 },
        },
    });
}
