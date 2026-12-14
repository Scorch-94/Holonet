/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { vi, describe, it, expect, beforeEach } from "vitest";

import ToastStore from "../stores/ToastStore";
import dis from "../dispatcher/dispatcher";
import { Action } from "../dispatcher/actions";
import { UserTab } from "../components/views/dialogs/UserTab";
import { ACHIEVEMENTS } from "./achievements";
import { showAchievementToasts } from "./achievementToasts";

describe("showAchievementToasts", () => {
    beforeEach(() => ToastStore.sharedInstance().reset());

    it("shows a toast per achievement that opens the Achievements tab", () => {
        const dispatch = vi.spyOn(dis, "dispatch").mockImplementation(() => {});
        showAchievementToasts([ACHIEVEMENTS[0], ACHIEVEMENTS[1]]);

        const toasts = ToastStore.sharedInstance().getToasts();
        expect(toasts.map((t) => t.key)).toEqual(["holonet_achievement_gifs_5", "holonet_achievement_gifs_20"]);
        expect(toasts[0].title).toBe("Achievement unlocked");
        expect(toasts[0].props!.description).toBe("GIF Rookie: Send 5 GIFs");

        toasts[0].props!.onPrimaryClick();
        expect(dispatch).toHaveBeenCalledWith({ action: Action.ViewUserSettings, initialTabId: UserTab.Achievements });
        expect(
            ToastStore.sharedInstance()
                .getToasts()
                .map((t) => t.key),
        ).toEqual(["holonet_achievement_gifs_20"]);
    });
});
