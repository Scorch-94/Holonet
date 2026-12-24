/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { vi, describe, it, expect, beforeEach } from "vitest";
import React from "react";
import { render, screen, waitFor } from "test-utils-rtl";
import { createTestClient } from "test-utils";
import userEvent from "@testing-library/user-event";

import { HolonetCustomStatusDialog } from "./HolonetCustomStatusDialog";

const STATUS_KEY = "org.matrix.msc4426.status";

describe("<HolonetCustomStatusDialog />", () => {
    const client = createTestClient();
    const onFinished = vi.fn();

    beforeEach(() => {
        onFinished.mockReset();
        client.getExtendedProfile = vi.fn().mockResolvedValue({});
        client.setExtendedProfileProperty = vi.fn().mockResolvedValue(undefined);
        client.deleteExtendedProfileProperty = vi.fn().mockResolvedValue(undefined);
    });

    const renderDialog = () => render(<HolonetCustomStatusDialog client={client} onFinished={onFinished} />);
    const textField = () => screen.getByRole("textbox", { name: "What are you up to?" });

    it("saves the message with an emoji, and nothing without a message", async () => {
        renderDialog();
        expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
        expect(screen.queryByRole("button", { name: "Clear status" })).not.toBeInTheDocument();

        await userEvent.type(textField(), " raiding until 9 ");
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(client.setExtendedProfileProperty).toHaveBeenCalledExactlyOnceWith(STATUS_KEY, {
            emoji: "💬",
            text: "raiding until 9",
        });
        await waitFor(() => expect(onFinished).toHaveBeenCalled());
    });

    it("starts with the status you have, and can clear it", async () => {
        vi.mocked(client.getExtendedProfile).mockResolvedValue({ [STATUS_KEY]: { emoji: "⚔️", text: "raiding" } });
        renderDialog();
        await waitFor(() => expect(textField()).toHaveValue("raiding"));
        expect(screen.getByRole("button", { name: "Choose an emoji" })).toHaveTextContent("⚔️");

        await userEvent.click(screen.getByRole("button", { name: "Clear status" }));
        expect(client.deleteExtendedProfileProperty).toHaveBeenCalledWith(STATUS_KEY);
        await waitFor(() => expect(onFinished).toHaveBeenCalled());
    });

    it("stays open and says so when saving fails", async () => {
        vi.mocked(client.setExtendedProfileProperty).mockRejectedValue(new Error("no"));
        renderDialog();
        await userEvent.type(textField(), "raiding{Enter}");
        expect(await screen.findByRole("alert")).toHaveTextContent("Your status couldn't be saved");
        expect(textField()).toHaveValue("raiding");
        expect(onFinished).not.toHaveBeenCalled();
    });
});
