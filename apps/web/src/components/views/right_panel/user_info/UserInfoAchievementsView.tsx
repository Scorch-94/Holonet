/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { Tooltip } from "@vector-im/compound-web";

import { _t } from "../../../../languageHandler";
import { useMatrixClientContext } from "../../../../contexts/MatrixClientContext";
import { achievementBadgeText, unlockedAchievements } from "../../../../holonet/achievements";
import { useAchievements } from "../../../../holonet/useAchievements";

interface Props {
    /** Whose badges to show. */
    userId: string;
}

/** Holonet: the badges a person has unlocked, shown on their profile. Shows nothing if they have none. */
export function UserInfoAchievementsView({ userId }: Props): JSX.Element | null {
    const cli = useMatrixClientContext();
    const state = useAchievements(cli, userId);
    if (state.loading) return null;
    const unlocked = unlockedAchievements(state.record);
    if (!unlocked.length) return null;

    return (
        <ul className="mx_UserInfoAchievementsView" aria-label={_t("holonet_achievements|title")}>
            {unlocked.map((achievement) => {
                const label = `${_t(achievement.name)}: ${_t(achievement.description)}`;
                return (
                    <Tooltip key={achievement.id} label={label}>
                        <li
                            className={`mx_UserInfoAchievementsView_badge mx_UserInfoAchievementsView_badge_${achievement.tier}`}
                            aria-label={label}
                            tabIndex={0}
                        >
                            {achievementBadgeText(achievement)}
                        </li>
                    </Tooltip>
                );
            })}
        </ul>
    );
}
