/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { vi, describe, it, expect, afterEach } from "vitest";
import React from "react";
import { render, screen } from "test-utils-rtl";
import { clientAndSDKContextRenderOptions, createTestClient, TestSDKContext } from "test-utils";
import userEvent from "@testing-library/user-event";

import { HolocordStatusBar } from "./HolocordStatusBar";
import { VoiceControls } from "../../../../holocord/voiceControls";
import defaultDispatcher from "../../../../dispatcher/dispatcher";
import { Action } from "../../../../dispatcher/actions";

describe("<HolocordStatusBar />", () => {
    const client = createTestClient();
    const sdkContext = new TestSDKContext();
    sdkContext._client = client;

    const renderBar = () => render(<HolocordStatusBar />, clientAndSDKContextRenderOptions(client, sdkContext));

    afterEach(() => VoiceControls.instance.destroy());

    it("shows mute, deafen and settings buttons", () => {
        renderBar();
        expect(screen.getByRole("button", { name: "Mute" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Deafen" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "User settings" })).toBeInTheDocument();
    });

    it("toggles mute and deafen", async () => {
        renderBar();
        await userEvent.click(screen.getByRole("button", { name: "Mute" }));
        expect(screen.getByRole("button", { name: "Unmute" })).toHaveAttribute("aria-pressed", "true");
        await userEvent.click(screen.getByRole("button", { name: "Deafen" }));
        expect(screen.getByRole("button", { name: "Undeafen" })).toHaveAttribute("aria-pressed", "true");
    });

    it("opens the user settings", async () => {
        const spy = vi.spyOn(defaultDispatcher, "dispatch");
        renderBar();
        await userEvent.click(screen.getByRole("button", { name: "User settings" }));
        expect(spy).toHaveBeenCalledWith({ action: Action.ViewUserSettings });
    });

    it("doesn't show the voice strip outside a call", () => {
        renderBar();
        expect(screen.queryByText("Voice connected")).not.toBeInTheDocument();
    });
});
