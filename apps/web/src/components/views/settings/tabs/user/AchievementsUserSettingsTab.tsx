/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import classNames from "classnames";

import { _t } from "../../../../../languageHandler";
import { useMatrixClientContext } from "../../../../../contexts/MatrixClientContext";
import { formatFullDateNoTime } from "../../../../../DateUtils";
import {
    ACHIEVEMENT_STATS,
    ACHIEVEMENTS,
    achievementBadgeText,
    achievementProgressText,
    type AchievementTier,
} from "../../../../../holonet/achievements";
import { useAchievements } from "../../../../../holonet/useAchievements";
import Spinner from "../../../elements/Spinner";
import ProgressBar from "../../../elements/ProgressBar";
import SettingsTab from "../SettingsTab";
import { SettingsSection } from "../../shared/SettingsSection";
import { SettingsSubsection } from "../../shared/SettingsSubsection";

const TIER_LABELS: Record<AchievementTier, () => string> = {
    bronze: () => _t("holonet_achievements|tier_bronze"),
    silver: () => _t("holonet_achievements|tier_silver"),
    gold: () => _t("holonet_achievements|tier_gold"),
    holo: () => _t("holonet_achievements|tier_holo"),
};

/** Settings tab listing every Holonet achievement with the user's progress and unlock dates. */
export function AchievementsUserSettingsTab(): JSX.Element {
    const cli = useMatrixClientContext();
    const state = useAchievements(cli, cli.getSafeUserId());

    if (state.loading) {
        return (
            <SettingsTab>
                <Spinner />
            </SettingsTab>
        );
    }
    const content = state.record;
    if (!content) {
        return (
            <SettingsTab>
                <SettingsSection>
                    <SettingsSubsection description={_t("holonet_achievements|unavailable")} />
                </SettingsSection>
            </SettingsTab>
        );
    }

    const unlockedCount = ACHIEVEMENTS.filter((a) => content.unlocked[a.id] !== undefined).length;

    return (
        <SettingsTab>
            <SettingsSection
                heading={_t("holonet_achievements|title")}
                subHeading={_t("holonet_achievements|summary", {
                    unlocked: unlockedCount,
                    total: ACHIEVEMENTS.length,
                })}
            >
                {ACHIEVEMENT_STATS.map(({ stat, heading }) => (
                    <SettingsSubsection key={stat} heading={_t(heading)}>
                        <ul className="mx_AchievementsUserSettingsTab_list">
                            {ACHIEVEMENTS.filter((a) => a.stat === stat).map((achievement) => {
                                const unlockedAt = content.unlocked[achievement.id];
                                const value = content.stats[achievement.stat] ?? 0;
                                return (
                                    <li
                                        key={achievement.id}
                                        className={classNames(
                                            "mx_AchievementsUserSettingsTab_item",
                                            `mx_AchievementsUserSettingsTab_item_${achievement.tier}`,
                                            { mx_AchievementsUserSettingsTab_item_locked: unlockedAt === undefined },
                                        )}
                                        data-testid={`achievement-${achievement.id}`}
                                    >
                                        <span className="mx_AchievementsUserSettingsTab_badge" aria-hidden="true">
                                            {achievementBadgeText(achievement)}
                                        </span>
                                        <div className="mx_AchievementsUserSettingsTab_details">
                                            <div className="mx_AchievementsUserSettingsTab_name">
                                                {_t(achievement.name)}
                                                <span className="mx_AchievementsUserSettingsTab_tier">
                                                    {TIER_LABELS[achievement.tier]()}
                                                </span>
                                            </div>
                                            <div className="mx_AchievementsUserSettingsTab_description">
                                                {_t(achievement.description)}
                                            </div>
                                            {unlockedAt !== undefined ? (
                                                <div className="mx_AchievementsUserSettingsTab_status">
                                                    {_t("holonet_achievements|unlocked_on", {
                                                        date: formatFullDateNoTime(new Date(unlockedAt)),
                                                    })}
                                                </div>
                                            ) : (
                                                <div className="mx_AchievementsUserSettingsTab_status">
                                                    <ProgressBar
                                                        value={Math.min(value, achievement.threshold)}
                                                        max={achievement.threshold}
                                                        animated={false}
                                                    />
                                                    {achievementProgressText(achievement, value)}
                                                </div>
                                            )}
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    </SettingsSubsection>
                ))}
            </SettingsSection>
        </SettingsTab>
    );
}
