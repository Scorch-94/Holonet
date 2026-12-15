/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { useEffect, useState, useSyncExternalStore } from "react";
import { type MatrixClient } from "matrix-js-sdk/src/matrix";

import { type AchievementRecord, fetchAchievements } from "./achievements";
import { getOwnAchievements, subscribeToOwnAchievements } from "./achievementWatcher";

/** Loading state of a person's achievements. */
export type AchievementsState = { loading: true } | { loading: false; record: AchievementRecord | null };

/**
 * A person's achievement progress, fetched from the achievements room when shown. For the signed-in
 * person it also updates whenever the background check finds new progress.
 */
export function useAchievements(cli: MatrixClient, userId: string): AchievementsState {
    const [state, setState] = useState<AchievementsState>({ loading: true });
    const own = useSyncExternalStore(subscribeToOwnAchievements, getOwnAchievements);
    const isOwn = userId === cli.getUserId();

    useEffect(() => {
        let cancelled = false;
        setState({ loading: true });
        void fetchAchievements(cli, userId).then((record) => {
            if (!cancelled) setState({ loading: false, record });
        });
        return () => {
            cancelled = true;
        };
    }, [cli, userId]);

    if (isOwn && own) return { loading: false, record: own };
    return state;
}
