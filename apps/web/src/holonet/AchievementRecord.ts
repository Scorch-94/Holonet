/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// Kept apart from achievements.ts so the Matrix event type map (src/@types/matrix-js-sdk.d.ts) can use it
// without pulling in code that needs the global i18n types.

/** Things the achievements bot counts. */
export type AchievementStat = "gifsSent" | "callMinutes";

/** One person's progress, as the bot saves it. */
export interface AchievementRecord {
    /** Stat to count. */
    stats: Partial<Record<AchievementStat, number>>;
    /** Achievement id to the time it was unlocked (ms since epoch). */
    unlocked: Record<string, number>;
}
