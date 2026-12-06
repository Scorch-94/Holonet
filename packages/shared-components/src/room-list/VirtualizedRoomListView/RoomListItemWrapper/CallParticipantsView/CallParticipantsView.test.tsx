/*
 * Copyright 2026 Holonet contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
 * Please see LICENSE files in the repository root for full details.
 */

import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen } from "@test-utils";

import { CallParticipantsView } from "./CallParticipantsView";

describe("CallParticipantsView", () => {
    it("renders nothing when nobody is in the call", () => {
        const { container } = render(<CallParticipantsView participants={[]} />);
        expect(container.innerHTML).toBe("");
    });

    it("lists each participant by name", () => {
        render(
            <CallParticipantsView
                participants={[
                    { id: "@scorch:trevors.cloud", name: "scorch" },
                    { id: "@teeps:trevors.cloud", name: "Teeps", avatarUrl: "https://example.org/teeps.png" },
                ]}
            />,
        );

        const list = screen.getByTestId("call-participants");
        expect(list.getAttribute("aria-hidden")).toBe("true");
        expect(list.querySelectorAll("li")).toHaveLength(2);
        expect(list.textContent).toContain("scorch");
        expect(list.textContent).toContain("Teeps");
    });

    it("shows the call banner above the people", () => {
        render(
            <CallParticipantsView
                participants={[{ id: "@scorch:trevors.cloud", name: "scorch" }]}
                bannerUrl="https://example.org/banner.gif"
            />,
        );

        const banner = screen.getByTestId("call-banner");
        expect(banner.getAttribute("src")).toBe("https://example.org/banner.gif");
        expect(screen.getByTestId("call-participants").firstElementChild?.contains(banner)).toBe(true);
    });

    it("doesn't show a banner on its own when nobody is in the call", () => {
        const { container } = render(
            <CallParticipantsView participants={[]} bannerUrl="https://example.org/banner.gif" />,
        );
        expect(container.innerHTML).toBe("");
    });
});
