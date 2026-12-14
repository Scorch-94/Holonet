/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient } from "matrix-js-sdk/src/matrix";

import { type AchievementRecord, fetchAchievements, unlockedAchievements } from "./achievements";
import { showAchievementToasts } from "./achievementToasts";

/** How often to check for new achievements. The bot saves progress as soon as it counts something. */
export const ACHIEVEMENT_POLL_MS = 60_000;

const seenKey = (userId: string): string => `holonet_achievements_seen_${userId}`;

let latest: AchievementRecord | null = null;
const listeners = new Set<() => void>();

/** The signed-in person's latest progress, or null before the first check. For useSyncExternalStore. */
export function getOwnAchievements(): AchievementRecord | null {
    return latest;
}

/** Subscribes to updates of the signed-in person's progress. For useSyncExternalStore. */
export function subscribeToOwnAchievements(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function readSeen(userId: string): Set<string> {
    try {
        const value = JSON.parse(localStorage.getItem(seenKey(userId)) ?? "[]");
        return new Set(Array.isArray(value) ? value : []);
    } catch {
        return new Set();
    }
}

/**
 * Fetches the signed-in person's progress, shows a toast for each achievement this device
 * hasn't shown yet, and tells listeners.
 */
export async function checkOwnAchievements(cli: MatrixClient): Promise<void> {
    const userId = cli.getSafeUserId();
    const record = await fetchAchievements(cli, userId);
    if (!record) return;

    const seen = readSeen(userId);
    const fresh = unlockedAchievements(record).filter((a) => !seen.has(a.id));
    if (fresh.length) {
        for (const a of fresh) seen.add(a.id);
        localStorage.setItem(seenKey(userId), JSON.stringify([...seen]));
        showAchievementToasts(fresh);
    }

    latest = record;
    for (const listener of listeners) listener();
}

/**
 * Checks for new achievements now and every minute while the app is open.
 * @returns A function that stops checking.
 */
export function startAchievementWatcher(cli: MatrixClient): () => void {
    const check = (): void => void checkOwnAchievements(cli);
    check();
    const timer = window.setInterval(check, ACHIEVEMENT_POLL_MS);
    return () => window.clearInterval(timer);
}

/** Test helper: clears the stored progress and listeners. */
export function resetAchievementWatcherForTests(): void {
    latest = null;
    listeners.clear();
}
