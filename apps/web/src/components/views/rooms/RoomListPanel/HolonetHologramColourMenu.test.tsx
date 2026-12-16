/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect, vi } from "vitest";
import React from "react";
import { render, screen } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";

import { HolonetHologramColourMenu } from "./HolonetHologramColourMenu";

describe("<HolonetHologramColourMenu />", () => {
    it("lists the theme colour and the twelve colours, with yours ticked, and picks one", async () => {
        const onPick = vi.fn();
        const onFinished = vi.fn();
        render(
            <HolonetHologramColourMenu
                current="clear"
                anchor={document.body}
                onPick={onPick}
                onFinished={onFinished}
            />,
        );
        expect(screen.getAllByRole("menuitemradio")).toHaveLength(13);
        expect(screen.getByRole("menuitemradio", { name: "Clear (full colour)" })).toHaveAttribute(
            "aria-checked",
            "true",
        );
        await userEvent.click(screen.getByRole("menuitemradio", { name: "Lime" }));
        expect(onPick).toHaveBeenCalledWith("lime");
        expect(onFinished).toHaveBeenCalled();
    });
});
