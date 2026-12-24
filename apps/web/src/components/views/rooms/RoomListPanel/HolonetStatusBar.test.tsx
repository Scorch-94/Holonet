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
import { MatrixEvent, Room } from "matrix-js-sdk/src/matrix";

import { HolonetStatusBar } from "./HolonetStatusBar";
import { findSoundboardRoom } from "../../../../holonet/soundboardRoom";
import dis from "../../../../dispatcher/dispatcher";
import { Action } from "../../../../dispatcher/actions";
import { UserTab } from "../../dialogs/UserTab";
import { HolonetCustomStatusDialog } from "../../dialogs/HolonetCustomStatusDialog";
import { OwnProfileStore } from "../../../../stores/OwnProfileStore";
import SettingsStore from "../../../../settings/SettingsStore";
import { SettingLevel } from "../../../../settings/SettingLevel";
import Modal from "../../../../Modal";

vi.mock("../../../../holonet/soundboardRoom", () => ({
    findSoundboardRoom: vi.fn(),
    joinSoundboardRoom: vi.fn().mockResolvedValue(null),
    createSoundboardRoom: vi.fn(),
}));
import { VoiceControls } from "../../../../holonet/voiceControls";
import { setPresenceChoice, supportsBusyPresence } from "../../../../holonet/presenceChoice";

vi.mock("../../../../holonet/presenceChoice", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../../../holonet/presenceChoice")>()),
    setPresenceChoice: vi.fn().mockResolvedValue(undefined),
    supportsBusyPresence: vi.fn().mockResolvedValue(false),
}));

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

    it("lets you pick your status from your name", async () => {
        renderBar();
        await userEvent.click(screen.getByRole("button", { name: "Set status or edit profile" }));
        expect(screen.getByRole("menuitemradio", { name: "Online" })).toHaveAttribute("aria-checked", "true");
        expect(screen.queryByRole("menuitemradio", { name: "Do not disturb" })).not.toBeInTheDocument();

        await userEvent.click(screen.getByRole("menuitemradio", { name: "Invisible" }));
        expect(setPresenceChoice).toHaveBeenCalledWith(client, "offline");
        expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });

    it("opens your profile settings from your name", async () => {
        const spy = vi.spyOn(dis, "dispatch");
        renderBar();
        await userEvent.click(screen.getByRole("button", { name: "Set status or edit profile" }));
        await userEvent.click(screen.getByRole("menuitem", { name: "Edit profile" }));
        expect(spy).toHaveBeenCalledWith({ action: Action.ViewUserSettings, initialTabId: UserTab.Account });
        expect(screen.queryByRole("menu")).not.toBeInTheDocument();
        spy.mockRestore();
    });

    it("shows your custom status instead of the presence text", () => {
        const spy = vi
            .spyOn(OwnProfileStore.instance, "userStatus", "get")
            .mockReturnValue({ emoji: "⚔️", text: "raiding until 9" });
        renderBar();
        expect(screen.getByText("raiding until 9")).toBeInTheDocument();
        expect(screen.getByText("⚔️")).toBeInTheDocument();
        spy.mockRestore();
    });

    it("opens the custom status window from your name", async () => {
        const spy = vi.spyOn(Modal, "createDialog").mockReturnValue({} as ReturnType<typeof Modal.createDialog>);
        await SettingsStore.setValue("feature_user_status", null, SettingLevel.DEVICE, true);
        renderBar();
        await userEvent.click(screen.getByRole("button", { name: "Set status or edit profile" }));
        await userEvent.click(screen.getByRole("menuitem", { name: "Custom status" }));
        expect(spy).toHaveBeenCalledWith(HolonetCustomStatusDialog, { client });
        spy.mockRestore();
    });

    it("hides custom status when it's off or the homeserver can't do it", async () => {
        await SettingsStore.setValue("feature_user_status", null, SettingLevel.DEVICE, false);
        renderBar();
        await userEvent.click(screen.getByRole("button", { name: "Set status or edit profile" }));
        expect(screen.queryByRole("menuitem", { name: "Custom status" })).not.toBeInTheDocument();
    });

    it("offers Do not disturb when the homeserver supports it", async () => {
        vi.mocked(supportsBusyPresence).mockResolvedValue(true);
        renderBar();
        await userEvent.click(screen.getByRole("button", { name: "Set status or edit profile" }));
        expect(await screen.findByRole("menuitemradio", { name: "Do not disturb" })).toBeInTheDocument();
    });

    it("shows the status you picked", () => {
        vi.mocked(client.getAccountData).mockImplementation((type) =>
            type === "cloud.trevors.holonet.presence"
                ? new MatrixEvent({ type, content: { presence: "unavailable" } })
                : undefined,
        );
        renderBar();
        expect(screen.getByText("Away")).toBeInTheDocument();
    });
});
