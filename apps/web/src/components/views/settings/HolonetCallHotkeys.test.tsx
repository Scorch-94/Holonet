/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";
import { Form } from "@vector-im/compound-web";

import { HolonetCallHotkeys } from "./HolonetCallHotkeys";
import { useCallHotkeysAvailable } from "../../../holonet/callHotkeys";
import SettingsStore from "../../../settings/SettingsStore";
import { SettingLevel } from "../../../settings/SettingLevel";

vi.mock("../../../holonet/callHotkeys", () => ({
    pauseCallHotkeys: vi.fn(),
    useCallHotkeysAvailable: vi.fn(),
}));

const renderIt = () =>
    render(
        <Form.Root>
            <HolonetCallHotkeys />
        </Form.Root>,
    );
const saved = () => SettingsStore.getValue("Holonet.callHotkeys");

describe("HolonetCallHotkeys", () => {
    beforeEach(async () => {
        vi.mocked(useCallHotkeysAvailable).mockReturnValue(true);
        await SettingsStore.setValue("Holonet.callHotkeys", null, SettingLevel.DEVICE, {
            mute: { keys: [0x4d], label: "M" },
        });
        await SettingsStore.setValue("Holonet.pushToTalk", null, SettingLevel.DEVICE, false);
    });

    it("says so where hotkeys aren't available", () => {
        vi.mocked(useCallHotkeysAvailable).mockReturnValue(false);
        renderIt();
        expect(screen.getByText("Call hotkeys need the Holonet desktop app for Windows.")).toBeInTheDocument();
        expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });

    it("sets a combination", async () => {
        renderIt();
        await userEvent.click(screen.getByRole("button", { name: "Change the Deafen or undeafen key, now Not set" }));
        expect(screen.getByRole("button", { name: "Press a key…" })).toBeInTheDocument();
        fireEvent.keyDown(document.body, { key: "Control", keyCode: 0x11, ctrlKey: true });
        fireEvent.keyDown(document.body, { key: "d", code: "KeyD", keyCode: 0x44, ctrlKey: true });
        await waitFor(() => expect(saved().deafen).toEqual({ keys: [0x11, 0x44], label: "Ctrl + D" }));
        expect(
            await screen.findByRole("button", { name: "Change the Deafen or undeafen key, now Ctrl + D" }),
        ).toBeInTheDocument();
        expect(saved().mute?.label).toBe("M");
    });

    it("remaps to a side mouse button", async () => {
        renderIt();
        await userEvent.click(screen.getByRole("button", { name: "Change the Mute or unmute key, now M" }));
        fireEvent.mouseDown(document.body, { button: 4 });
        await waitFor(() => expect(saved().mute?.label).toBe("Mouse forward button"));
    });

    it("cancels with Escape", async () => {
        renderIt();
        await userEvent.click(screen.getByRole("button", { name: "Change the Mute or unmute key, now M" }));
        fireEvent.keyDown(document.body, { key: "Escape", keyCode: 27 });
        expect(await screen.findByRole("button", { name: "Change the Mute or unmute key, now M" })).toBeInTheDocument();
    });

    it("refuses a key that's already used", async () => {
        renderIt();
        await userEvent.click(screen.getByRole("button", { name: "Change the Push to talk key, now Not set" }));
        fireEvent.keyDown(document.body, { key: "m", code: "KeyM", keyCode: 0x4d });
        expect(await screen.findByRole("alert")).toHaveTextContent("M is already used for “Mute or unmute”.");
        expect(saved().pushToTalk).toBeUndefined();
    });

    it("removes a key", async () => {
        renderIt();
        await userEvent.click(screen.getByRole("button", { name: "Remove the Mute or unmute key" }));
        await waitFor(() => expect(saved()).toEqual({}));
    });

    it("turns push to talk on and asks for a key", async () => {
        renderIt();
        await userEvent.click(screen.getByRole("switch", { name: "Use push to talk" }));
        await waitFor(() => expect(SettingsStore.getValue("Holonet.pushToTalk")).toBe(true));
        expect(await screen.findByText(/Set a push-to-talk key to start using this/)).toBeInTheDocument();
    });
});
