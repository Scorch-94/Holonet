/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { fireEvent, render, screen, waitFor } from "test-utils-rtl";
import { createTestClient } from "test-utils";
import userEvent from "@testing-library/user-event";

import { HolonetAvatarFramingDialog } from "./HolonetAvatarFramingDialog";
import { AVATAR_STYLE_PROFILE_KEY, clearAvatarStyleCache, DEFAULT_FRAMING } from "../../../holonet/avatarStyle";

describe("<HolonetAvatarFramingDialog />", () => {
    const client = createTestClient();
    const onFinished = vi.fn();

    beforeEach(() => {
        clearAvatarStyleCache();
        onFinished.mockReset();
        client.getExtendedProfile = vi.fn().mockResolvedValue({ [AVATAR_STYLE_PROFILE_KEY]: { shape: "hexagon" } });
        client.setExtendedProfileProperty = vi.fn().mockResolvedValue(undefined);
    });

    const renderDialog = () =>
        render(
            // No client context, as in a real dialog: the client comes in as a prop.
            <HolonetAvatarFramingDialog
                client={client}
                mxc="mxc://example.org/pic"
                shape="hexagon"
                framing={DEFAULT_FRAMING}
                keep={[]}
                onFinished={onFinished}
            />,
        );

    it("shows the picture in your shape and saves zoom and position", async () => {
        renderDialog();
        const preview = screen.getByTestId("holonet-framing-preview");
        expect(preview).toHaveAttribute("data-holonet-shape", "hexagon");

        fireEvent.change(screen.getByRole("slider"), { target: { value: "2" } });
        // Drag the picture 60px right and 24px down: the point it's lined up on moves left and up.
        fireEvent.pointerDown(preview, { clientX: 100, clientY: 100, pointerId: 1 });
        fireEvent.pointerMove(preview, { clientX: 160, clientY: 124, pointerId: 1 });
        fireEvent.pointerUp(preview, { pointerId: 1 });
        expect(preview.style.getPropertyValue("--holonet-avatar-zoom")).toBe("2");
        expect(preview.style.getPropertyValue("--holonet-avatar-x")).toBe("25%");
        expect(preview.style.getPropertyValue("--holonet-avatar-y")).toBe("40%");

        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        await waitFor(() => expect(onFinished).toHaveBeenCalledWith(true));
        expect(client.setExtendedProfileProperty).toHaveBeenCalledWith(AVATAR_STYLE_PROFILE_KEY, {
            shape: "hexagon",
            framing: { "example.org/pic": { x: 25, y: 40, zoom: 2 } },
        });
    });

    it("goes back to the plain framing with Reset", async () => {
        renderDialog();
        fireEvent.change(screen.getByRole("slider"), { target: { value: "3" } });
        await userEvent.click(screen.getByRole("button", { name: "Reset" }));
        expect(screen.getByTestId("holonet-framing-preview").style.getPropertyValue("--holonet-avatar-zoom")).toBe("1");
    });

    it("stays open and says so when saving fails", async () => {
        client.setExtendedProfileProperty = vi.fn().mockRejectedValue(new Error("nope"));
        renderDialog();
        fireEvent.change(screen.getByRole("slider"), { target: { value: "2" } });
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't save that");
        expect(onFinished).not.toHaveBeenCalled();
    });
});
