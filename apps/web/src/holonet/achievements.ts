/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { _td } from "../languageHandler";
import SdkConfig from "../SdkConfig";

/**
 * State event the achievements bot keeps in the achievements room, one per person (state key = user id).
 * Must match holonet/server/achievements-bot/achievements.json.
 */
export const ACHIEVEMENTS_STATE_EVENT_TYPE = "cloud.trevors.holonet.achievements";

/** Things the achievements bot counts. */
export type AchievementStat = "gifsSent";

export type AchievementTier = "bronze" | "silver" | "gold" | "holo";

export interface AchievementDefinition {
    id: string;
    stat: AchievementStat;
    threshold: number;
    tier: AchievementTier;
    name: TranslationKey;
    description: TranslationKey;
}

/**
 * Every achievement, in display order. Ids, stats and thresholds must match the bot's
 * holonet/server/achievements-bot/achievements.json (a unit test checks this).
 */
export const ACHIEVEMENTS: readonly AchievementDefinition[] = [
    {
        id: "gifs_5",
        stat: "gifsSent",
        threshold: 5,
        tier: "bronze",
        name: _td("holonet_achievements|gifs_5_name"),
        description: _td("holonet_achievements|gifs_5_description"),
    },
    {
        id: "gifs_20",
        stat: "gifsSent",
        threshold: 20,
        tier: "silver",
        name: _td("holonet_achievements|gifs_20_name"),
        description: _td("holonet_achievements|gifs_20_description"),
    },
    {
        id: "gifs_100",
        stat: "gifsSent",
        threshold: 100,
        tier: "gold",
        name: _td("holonet_achievements|gifs_100_name"),
        description: _td("holonet_achievements|gifs_100_description"),
    },
    {
        id: "gifs_200",
        stat: "gifsSent",
        threshold: 200,
        tier: "holo",
        name: _td("holonet_achievements|gifs_200_name"),
        description: _td("holonet_achievements|gifs_200_description"),
    },
];

/** One person's progress, as the bot saves it. */
export interface AchievementRecord {
    /** Stat to count. */
    stats: Partial<Record<AchievementStat, number>>;
    /** Achievement id to the time it was unlocked (ms since epoch). */
    unlocked: Record<string, number>;
}

/** Makes a clean record from state event content, dropping anything malformed. */
export function normaliseRecord(content: unknown): AchievementRecord {
    const raw = (content ?? {}) as { stats?: Record<string, unknown>; unlocked?: Record<string, unknown> };
    const record: AchievementRecord = { stats: {}, unlocked: {} };
    for (const [key, value] of Object.entries(raw.stats ?? {})) {
        if (typeof value === "number" && Number.isFinite(value) && value > 0) {
            record.stats[key as AchievementStat] = Math.floor(value);
        }
    }
    for (const [key, value] of Object.entries(raw.unlocked ?? {})) {
        if (typeof value === "number" && Number.isFinite(value)) record.unlocked[key] = value;
    }
    return record;
}

/** The achievements a person has unlocked, in display order. */
export function unlockedAchievements(record: AchievementRecord | null | undefined): AchievementDefinition[] {
    return ACHIEVEMENTS.filter((a) => record?.unlocked[a.id] !== undefined);
}

let cachedRoom: { alias: string; roomId: Promise<string | null> } | undefined;

/** The achievements room id, from `holonet_achievements_room` in config.json. Null when not set up. */
export function getAchievementsRoomId(cli: MatrixClient): Promise<string | null> {
    const alias = SdkConfig.get().holonet_achievements_room;
    if (!alias) return Promise.resolve(null);
    if (cachedRoom?.alias === alias) return cachedRoom.roomId;
    const roomId = alias.startsWith("!")
        ? Promise.resolve(alias)
        : cli.getRoomIdForAlias(alias).then(
              (result) => result.room_id,
              (e) => {
                  logger.warn("Holonet: could not find the achievements room", e);
                  cachedRoom = undefined; // try again next time
                  return null;
              },
          );
    cachedRoom = { alias, roomId };
    return roomId;
}

/**
 * Reads a person's progress from the achievements room. The room is world-readable, so this works
 * without joining it.
 * @returns The record (empty if the bot hasn't counted anything for them yet), or null when achievements
 *     aren't set up or the room can't be read.
 */
export async function fetchAchievements(cli: MatrixClient, userId: string): Promise<AchievementRecord | null> {
    const roomId = await getAchievementsRoomId(cli);
    if (!roomId) return null;
    try {
        const content = await cli.getStateEvent(roomId, ACHIEVEMENTS_STATE_EVENT_TYPE, userId);
        return normaliseRecord(content);
    } catch (e) {
        if ((e as { httpStatus?: number }).httpStatus === 404) return normaliseRecord(null);
        logger.warn("Holonet: could not read achievements", e);
        return null;
    }
}

/** Test helper: forgets the cached room id. */
export function resetAchievementsCacheForTests(): void {
    cachedRoom = undefined;
}
