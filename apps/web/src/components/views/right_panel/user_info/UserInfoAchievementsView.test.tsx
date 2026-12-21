/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, waitFor } from "test-utils-rtl";
import { type MatrixClient } from "matrix-js-sdk/src/matrix";

import { UserInfoAchievementsView } from "./UserInfoAchievementsView";
import MatrixClientContext from "../../../../contexts/MatrixClientContext";
import SdkConfig from "../../../../SdkConfig";
import { resetAchievementsCacheForTests } from "../../../../holonet/achievements";

describe("UserInfoAchievementsView", () => {
    let client: MatrixClient;

    beforeEach(() => {
        resetAchievementsCacheForTests();
        SdkConfig.put({ holonet_achievements_room: "#achievements:server" });
        client = {
            getUserId: () => "@me:server",
            getRoomIdForAlias: vi.fn().mockResolvedValue({ room_id: "!ach:server" }),
            getStateEvent: vi.fn(),
        } as unknown as MatrixClient;
    });
    afterEach(() => SdkConfig.reset());

    const renderView = () =>
        render(
            <MatrixClientContext.Provider value={client}>
                <UserInfoAchievementsView userId="@bob:server" />
            </MatrixClientContext.Provider>,
        );

    it("shows another person's unlocked badges", async () => {
        vi.mocked(client.getStateEvent).mockResolvedValue({
            stats: { gifsSent: 30, callMinutes: 70 },
            unlocked: { gifs_5: 1, gifs_20: 2, calls_60: 3 },
        });
        renderView();
        const list = await screen.findByRole("list", { name: "Achievements" });
        expect(list).toBeInTheDocument();
        expect(screen.getByLabelText("GIF Rookie: Send 5 GIFs")).toBeInTheDocument();
        expect(screen.getByLabelText("GIF Enthusiast: Send 20 GIFs")).toBeInTheDocument();
        expect(screen.queryByLabelText("GIF Slinger: Send 100 GIFs")).toBeNull();
        expect(screen.getByLabelText("Comms Cadet: Spend 1 hour in calls")).toHaveTextContent("1h");
        expect(client.getStateEvent).toHaveBeenCalledWith(
            "!ach:server",
            "cloud.trevors.holonet.achievements",
            "@bob:server",
        );
    });

    it("shows nothing when they have no badges", async () => {
        vi.mocked(client.getStateEvent).mockResolvedValue({ stats: { gifsSent: 2 }, unlocked: {} });
        const { container } = renderView();
        await waitFor(() => expect(client.getStateEvent).toHaveBeenCalled());
        expect(container).toBeEmptyDOMElement();
    });
});
