/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { _t, _td } from "../languageHandler";
import SdkConfig from "../SdkConfig";
import { type AchievementRecord, type AchievementStat } from "./AchievementRecord";

export type { AchievementRecord, AchievementStat } from "./AchievementRecord";

/**
 * State event the achievements bot keeps in the achievements room, one per person (state key = user id).
 * Must match holonet/server/achievements-bot/achievements.json.
 */
export const ACHIEVEMENTS_STATE_EVENT_TYPE = "cloud.trevors.holonet.achievements";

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
        id: "gifs_500",
        stat: "gifsSent",
        threshold: 500,
        tier: "holo",
        name: _td("holonet_achievements|gifs_500_name"),
        description: _td("holonet_achievements|gifs_500_description"),
    },
    {
        id: "calls_60",
        stat: "callMinutes",
        threshold: 60,
        tier: "bronze",
        name: _td("holonet_achievements|calls_60_name"),
        description: _td("holonet_achievements|calls_60_description"),
    },
    {
        id: "calls_600",
        stat: "callMinutes",
        threshold: 600,
        tier: "silver",
        name: _td("holonet_achievements|calls_600_name"),
        description: _td("holonet_achievements|calls_600_description"),
    },
    {
        id: "calls_3000",
        stat: "callMinutes",
        threshold: 3000,
        tier: "gold",
        name: _td("holonet_achievements|calls_3000_name"),
        description: _td("holonet_achievements|calls_3000_description"),
    },
    {
        id: "calls_12000",
        stat: "callMinutes",
        threshold: 12000,
        tier: "holo",
        name: _td("holonet_achievements|calls_12000_name"),
        description: _td("holonet_achievements|calls_12000_description"),
    },
];

/** Stats in the order the Settings tab groups them, with their section headings. */
export const ACHIEVEMENT_STATS: readonly { stat: AchievementStat; heading: TranslationKey }[] = [
    { stat: "gifsSent", heading: _td("holonet_achievements|gifs_heading") },
    { stat: "callMinutes", heading: _td("holonet_achievements|calls_heading") },
];

/** Call minutes are shown in hours, with at most one decimal place. */
function minutesToHours(minutes: number): number {
    return Math.floor((minutes / 60) * 10) / 10;
}

/** Short text for an achievement's badge, such as "100" for 100 GIFs or "10h" for 10 hours in calls. */
export function achievementBadgeText(achievement: AchievementDefinition): string {
    if (achievement.stat === "callMinutes") return `${minutesToHours(achievement.threshold)}h`;
    return String(achievement.threshold);
}

/** Progress towards an achievement, such as "7 / 20" GIFs or "2.5 / 10 hours" in calls. */
export function achievementProgressText(achievement: AchievementDefinition, value: number): string {
    const progress = Math.min(value, achievement.threshold);
    if (achievement.stat === "callMinutes") {
        return _t("holonet_achievements|progress_hours", {
            value: minutesToHours(progress),
            max: minutesToHours(achievement.threshold),
        });
    }
    return _t("holonet_achievements|progress", { value: progress, max: achievement.threshold });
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
