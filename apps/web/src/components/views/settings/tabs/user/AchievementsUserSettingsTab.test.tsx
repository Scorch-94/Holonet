/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen } from "test-utils-rtl";
import { type MatrixClient, MatrixError } from "matrix-js-sdk/src/matrix";

import { AchievementsUserSettingsTab } from "./AchievementsUserSettingsTab";
import MatrixClientContext from "../../../../../contexts/MatrixClientContext";
import SdkConfig from "../../../../../SdkConfig";
import { resetAchievementsCacheForTests } from "../../../../../holonet/achievements";
import { resetAchievementWatcherForTests } from "../../../../../holonet/achievementWatcher";

describe("AchievementsUserSettingsTab", () => {
    let client: MatrixClient;

    beforeEach(() => {
        resetAchievementsCacheForTests();
        resetAchievementWatcherForTests();
        SdkConfig.put({ holonet_achievements_room: "#achievements:server" });
        // A small mock client keeps this test from loading the whole app.
        client = {
            getSafeUserId: () => "@me:server",
            getUserId: () => "@me:server",
            getRoomIdForAlias: vi.fn().mockResolvedValue({ room_id: "!ach:server" }),
            getStateEvent: vi.fn(),
        } as unknown as MatrixClient;
    });
    afterEach(() => SdkConfig.reset());

    const renderTab = () =>
        render(
            <MatrixClientContext.Provider value={client}>
                <AchievementsUserSettingsTab />
            </MatrixClientContext.Provider>,
        );

    it("shows progress and unlocked achievements", async () => {
        vi.mocked(client.getStateEvent).mockResolvedValue({
            stats: { gifsSent: 7 },
            unlocked: { gifs_5: new Date(2026, 11, 14).getTime() },
        });
        renderTab();

        expect(await screen.findByText("1 of 4 unlocked")).toBeInTheDocument();
        expect(screen.getByTestId("achievement-gifs_5")).toHaveTextContent("GIF Rookie");
        expect(screen.getByTestId("achievement-gifs_5")).toHaveTextContent("Unlocked");
        expect(screen.getByTestId("achievement-gifs_20")).toHaveTextContent("7 / 20");
        expect(screen.getByTestId("achievement-gifs_500")).toHaveTextContent("7 / 500");
    });

    it("starts at zero before the bot has counted anything", async () => {
        vi.mocked(client.getStateEvent).mockRejectedValue(new MatrixError({ errcode: "M_NOT_FOUND" }, 404));
        renderTab();
        expect(await screen.findByText("0 of 4 unlocked")).toBeInTheDocument();
        expect(screen.getByTestId("achievement-gifs_5")).toHaveTextContent("0 / 5");
    });

    it("says when achievements aren't available", async () => {
        SdkConfig.reset();
        renderTab();
        expect(await screen.findByText("Achievements aren't available right now.")).toBeInTheDocument();
    });
});
