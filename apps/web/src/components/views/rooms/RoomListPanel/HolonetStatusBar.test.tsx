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
import { Room } from "matrix-js-sdk/src/matrix";

import { HolonetStatusBar } from "./HolonetStatusBar";
import { findSoundboardRoom } from "../../../../holonet/soundboardRoom";

vi.mock("../../../../holonet/soundboardRoom", () => ({
    findSoundboardRoom: vi.fn(),
    joinSoundboardRoom: vi.fn().mockResolvedValue(null),
    createSoundboardRoom: vi.fn(),
}));
import { VoiceControls } from "../../../../holonet/voiceControls";

describe("<HolonetStatusBar />", () => {
    const client = createTestClient();
    const sdkContext = new TestSDKContext();
    sdkContext._client = client;

    const renderBar = () => render(<HolonetStatusBar />, clientAndSDKContextRenderOptions(client, sdkContext));

    afterEach(() => VoiceControls.instance.destroy());

    it("shows mute, deafen and soundboard buttons, and no settings gear", () => {
        renderBar();
        expect(screen.getByRole("button", { name: "Mute" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Deafen" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Soundboard" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "User settings" })).not.toBeInTheDocument();
    });

    it("toggles mute and deafen", async () => {
        renderBar();
        await userEvent.click(screen.getByRole("button", { name: "Mute" }));
        expect(screen.getByRole("button", { name: "Unmute" })).toHaveAttribute("aria-pressed", "true");
        await userEvent.click(screen.getByRole("button", { name: "Deafen" }));
        expect(screen.getByRole("button", { name: "Undeafen" })).toHaveAttribute("aria-pressed", "true");
    });

    it("opens the shared soundboard", async () => {
        const room = new Room("!sounds:example.org", client, client.getSafeUserId());
        vi.mocked(findSoundboardRoom).mockReturnValue(room);
        vi.mocked(client.getRoom).mockImplementation((id) => (id === room.roomId ? room : null));
        renderBar();

        await userEvent.click(screen.getByRole("button", { name: "Soundboard" }));
        expect(screen.getByRole("heading", { name: "Soundboard" })).toBeInTheDocument();
        expect(screen.getByText("Join a call to play sounds")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Soundboard" })).toHaveAttribute("aria-expanded", "true");
    });

    it("doesn't show the voice strip outside a call", () => {
        renderBar();
        expect(screen.queryByText("Voice connected")).not.toBeInTheDocument();
    });
});
