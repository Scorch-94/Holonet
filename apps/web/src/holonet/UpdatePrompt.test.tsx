/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "test-utils-rtl";

import PlatformPeg from "../PlatformPeg";
import type BasePlatform from "../BasePlatform";
import { UpdatePrompt } from "./UpdatePrompt";
import { hideUpdatePrompt, showUpdatePrompt } from "./updatePrompt";
import { hideToast, showToast } from "../toasts/UpdateToast";

/** Puts a platform stub with update controls in place. */
function mockPlatform(): { installUpdate: () => void; deferUpdate: (version: string) => void } {
    const platform = { installUpdate: vi.fn(), deferUpdate: vi.fn() };
    vi.spyOn(PlatformPeg, "get").mockReturnValue(platform as unknown as BasePlatform);
    return platform;
}

describe("UpdatePrompt", () => {
    afterEach(() => {
        act(() => hideUpdatePrompt());
        cleanup();
        vi.restoreAllMocks();
    });

    it("shows nothing until an update is ready", () => {
        const { container } = render(<UpdatePrompt />);
        expect(container.innerHTML).toBe("");
    });

    it("appears when an update downloads, naming the version", () => {
        render(<UpdatePrompt />);
        act(() => showToast("2.20.0", "2.22.0"));

        expect(screen.getByRole("status", { name: "Update ready" })).toBeTruthy();
        expect(screen.getByText(/2\.22\.0 is ready/)).toBeTruthy();
    });

    it("restarts to install the update", () => {
        const platform = mockPlatform();
        render(<UpdatePrompt />);
        act(() => showUpdatePrompt(""));

        fireEvent.click(screen.getByRole("button", { name: "Restart now" }));

        expect(platform.installUpdate).toHaveBeenCalled();
        expect(screen.getByText(/A new version of .* is ready/)).toBeTruthy();
    });

    it("can be put off until later", () => {
        const platform = mockPlatform();
        render(<UpdatePrompt />);
        act(() => showUpdatePrompt("2.22.0"));

        fireEvent.click(screen.getByRole("button", { name: "Later" }));

        expect(platform.deferUpdate).toHaveBeenCalledWith("2.22.0");
        expect(screen.queryByRole("status")).toBeNull();
    });

    it("hides when the app hides the update", () => {
        render(<UpdatePrompt />);
        act(() => showUpdatePrompt("2.22.0"));
        act(() => hideToast());
        expect(screen.queryByRole("status")).toBeNull();
    });
});
