/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import ToastStore from "../stores/ToastStore";
import GenericExpiringToast from "../components/views/toasts/GenericExpiringToast";
import { _t } from "../languageHandler";
import dis from "../dispatcher/dispatcher";
import { Action } from "../dispatcher/actions";
import { type OpenToTabPayload } from "../dispatcher/payloads/OpenToTabPayload";
import { UserTab } from "../components/views/dialogs/UserTab";
import { type AchievementDefinition } from "./achievements";

/** Seconds an unlock toast stays up before it closes by itself. */
const TOAST_SECONDS = 10;

/** Shows an "Achievement unlocked" toast for each achievement, with a button to open the Achievements tab. */
export function showAchievementToasts(achievements: AchievementDefinition[]): void {
    for (const achievement of achievements) {
        const key = `holonet_achievement_${achievement.id}`;
        const dismiss = (): void => ToastStore.sharedInstance().dismissToast(key);
        ToastStore.sharedInstance().addOrReplaceToast({
            key,
            title: _t("holonet_achievements|unlocked_title"),
            props: {
                description: `${_t(achievement.name)}: ${_t(achievement.description)}`,
                primaryLabel: _t("holonet_achievements|view"),
                onPrimaryClick: () => {
                    dismiss();
                    dis.dispatch<OpenToTabPayload>({
                        action: Action.ViewUserSettings,
                        initialTabId: UserTab.Achievements,
                    });
                },
                dismissLabel: _t("action|dismiss"),
                numSeconds: TOAST_SECONDS,
            },
            component: GenericExpiringToast,
            priority: 30,
        });
    }
}
