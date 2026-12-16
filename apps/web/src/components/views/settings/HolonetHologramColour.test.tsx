/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, waitFor } from "test-utils-rtl";
import { createTestClient, withClientContextRenderOptions } from "test-utils";
import userEvent from "@testing-library/user-event";

import { HolonetHologramColour } from "./HolonetHologramColour";
import { clearHologramColourCache, HOLOGRAM_COLOUR_PROFILE_KEY } from "../../../holonet/hologramColours";

describe("<HolonetHologramColour />", () => {
    const client = createTestClient();

    beforeEach(() => {
        clearHologramColourCache();
        client.getExtendedProfile = vi.fn().mockResolvedValue({ [HOLOGRAM_COLOUR_PROFILE_KEY]: "purple" });
        client.setExtendedProfileProperty = vi.fn().mockResolvedValue(undefined);
        client.deleteExtendedProfileProperty = vi.fn().mockResolvedValue(undefined);
    });

    const renderSetting = () => render(<HolonetHologramColour />, withClientContextRenderOptions(client));

    it("shows the theme colour and twelve colours, with yours picked", async () => {
        renderSetting();
        expect(screen.getAllByRole("radio")).toHaveLength(13);
        await waitFor(() =>
            expect(screen.getByRole("radio", { name: "Purple" })).toHaveAttribute("aria-checked", "true"),
        );
        expect(screen.getByRole("radio", { name: "Theme color" })).toHaveAttribute("aria-checked", "false");
    });

    it("saves the colour you pick to your profile", async () => {
        renderSetting();
        await userEvent.click(screen.getByRole("radio", { name: "Gold" }));
        expect(client.setExtendedProfileProperty).toHaveBeenCalledWith(HOLOGRAM_COLOUR_PROFILE_KEY, "gold");
        expect(screen.getByRole("radio", { name: "Gold" })).toHaveAttribute("aria-checked", "true");

        await userEvent.click(screen.getByRole("radio", { name: "Theme color" }));
        expect(client.deleteExtendedProfileProperty).toHaveBeenCalledWith(HOLOGRAM_COLOUR_PROFILE_KEY);
    });

    it("says so when the colour can't be saved", async () => {
        client.setExtendedProfileProperty = vi.fn().mockRejectedValue(new Error("unsupported"));
        renderSetting();
        await waitFor(() =>
            expect(screen.getByRole("radio", { name: "Purple" })).toHaveAttribute("aria-checked", "true"),
        );
        await userEvent.click(screen.getByRole("radio", { name: "Red" }));
        expect(await screen.findByText(/couldn't be saved/)).toBeInTheDocument();
        expect(screen.getByRole("radio", { name: "Purple" })).toHaveAttribute("aria-checked", "true");
    });
});
