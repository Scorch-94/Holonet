/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { describe, it, expect } from "vitest";
import { render } from "test-utils-rtl";

import { PresenceBadge, toPresenceBadgeState } from "./PresenceBadge";

describe("toPresenceBadgeState", () => {
    it.each([
        ["online", "online"],
        ["unavailable", "unavailable"],
        ["io.element.unreachable", "unavailable"],
        ["offline", "offline"],
        ["busy", "busy"],
        ["org.matrix.msc3026.busy", "busy"],
        ["something-else", null],
        [undefined, null],
        [null, null],
    ])("maps %s to %s", (input, expected) => {
        expect(toPresenceBadgeState(input)).toBe(expected);
    });
});

describe("<PresenceBadge />", () => {
    it("draws a filled dot for online", () => {
        const { container } = render(<PresenceBadge state="online" />);
        const svg = container.querySelector("svg.mx_PresenceBadge_online")!;
        expect(svg.getAttribute("width")).toBe("10");
        expect(svg.querySelector("circle")!.getAttribute("fill")).toBe("currentColor");
        expect(svg.querySelector("mask")).toBeNull();
    });

    it("draws a hollow ring for offline", () => {
        const { container } = render(<PresenceBadge state="offline" size={8} />);
        const svg = container.querySelector("svg.mx_PresenceBadge_offline")!;
        expect(svg.getAttribute("width")).toBe("8");
        expect(svg.querySelector("circle")!.getAttribute("fill")).toBe("none");
    });

    it("draws a crescent moon for unavailable with a unique mask", () => {
        const { container } = render(
            <>
                <PresenceBadge state="unavailable" />
                <PresenceBadge state="unavailable" />
            </>,
        );
        const masks = container.querySelectorAll("mask");
        expect(masks).toHaveLength(2);
        expect(masks[0].id).not.toBe(masks[1].id);
        const masked = container.querySelector("circle[mask]")!;
        expect(masked.getAttribute("mask")).toBe(`url(#${masks[0].id})`);
    });

    it("draws a dot with a bar for busy", () => {
        const { container } = render(<PresenceBadge state="busy" />);
        expect(container.querySelector("svg.mx_PresenceBadge_busy mask rect[rx]")).not.toBeNull();
    });

    it("is hidden from assistive tech unless labelled", () => {
        const { container, getByRole } = render(
            <>
                <PresenceBadge state="online" />
                <PresenceBadge state="offline" aria-label="Offline" />
            </>,
        );
        expect(container.querySelector("svg")!.getAttribute("aria-hidden")).toBe("true");
        expect(getByRole("img", { name: "Offline" })).toBeTruthy();
    });
});
