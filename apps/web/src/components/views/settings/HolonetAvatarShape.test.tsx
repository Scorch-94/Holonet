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

import { HolonetAvatarShape } from "./HolonetAvatarShape";
import { AVATAR_STYLE_PROFILE_KEY, clearAvatarStyleCache } from "../../../holonet/avatarStyle";
import Modal from "../../../Modal";

describe("<HolonetAvatarShape />", () => {
    const client = createTestClient();

    beforeEach(() => {
        clearAvatarStyleCache();
        client.getExtendedProfile = vi.fn().mockResolvedValue({ [AVATAR_STYLE_PROFILE_KEY]: { shape: "diamond" } });
        client.setExtendedProfileProperty = vi.fn().mockResolvedValue(undefined);
        client.deleteExtendedProfileProperty = vi.fn().mockResolvedValue(undefined);
    });

    const renderSetting = (avatarMxc?: string) =>
        render(<HolonetAvatarShape avatarMxc={avatarMxc} />, withClientContextRenderOptions(client));

    it("shows the four shapes, with yours picked", async () => {
        renderSetting();
        expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual([
            "Circle",
            "Square",
            "Diamond",
            "Hexagon",
        ]);
        await waitFor(() =>
            expect(screen.getByRole("radio", { name: "Diamond" })).toHaveAttribute("aria-checked", "true"),
        );
    });

    it("saves the shape you pick to your profile", async () => {
        renderSetting();
        await waitFor(() =>
            expect(screen.getByRole("radio", { name: "Diamond" })).toHaveAttribute("aria-checked", "true"),
        );
        await userEvent.click(screen.getByRole("radio", { name: "Hexagon" }));
        await waitFor(() =>
            expect(client.setExtendedProfileProperty).toHaveBeenCalledWith(AVATAR_STYLE_PROFILE_KEY, {
                shape: "hexagon",
                framing: {},
            }),
        );
        await waitFor(() =>
            expect(screen.getByRole("radio", { name: "Hexagon" })).toHaveAttribute("aria-checked", "true"),
        );
    });

    it("says so when the shape can't be saved", async () => {
        client.setExtendedProfileProperty = vi.fn().mockRejectedValue(new Error("unsupported"));
        renderSetting();
        await waitFor(() =>
            expect(screen.getByRole("radio", { name: "Diamond" })).toHaveAttribute("aria-checked", "true"),
        );
        await userEvent.click(screen.getByRole("radio", { name: "Square" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't save that");
        expect(screen.getByRole("radio", { name: "Diamond" })).toHaveAttribute("aria-checked", "true");
    });

    it("lets you frame your picture once you have one", async () => {
        const spy = vi.spyOn(Modal, "createDialog").mockReturnValue({} as ReturnType<typeof Modal.createDialog>);
        const { rerender } = renderSetting();
        expect(screen.queryByRole("button", { name: /Adjust how your picture sits/ })).toBeNull();

        rerender(<HolonetAvatarShape avatarMxc="mxc://example.org/me" />);
        await userEvent.click(screen.getByRole("button", { name: /Adjust how your picture sits/ }));
        await waitFor(() => expect(spy).toHaveBeenCalled());
        expect(spy.mock.calls[0][1]).toMatchObject({ mxc: "mxc://example.org/me", shape: "diamond" });
        spy.mockRestore();
    });
});
