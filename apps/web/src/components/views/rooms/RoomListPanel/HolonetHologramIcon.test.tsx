/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { describe, expect, it } from "vitest";
import { render } from "test-utils-rtl";

import { HolonetHologramIcon } from "./HolonetHologramIcon";

describe("HolonetHologramIcon", () => {
    it("paints the beam and hologram in the picked colour", () => {
        const { container } = render(<HolonetHologramIcon colour="red" />);
        const svg = container.querySelector("svg")!;
        expect(svg).toHaveAttribute("data-hologram-colour", "red");
        expect(svg.querySelector("g")).toHaveAttribute("fill", "#ff4a4a");
        expect(container.querySelector('path[stroke="#ff4a4a"]')).not.toBeNull();
    });

    it("uses a gradient of the theme colours when no colour is picked", () => {
        const { container } = render(<HolonetHologramIcon colour={null} />);
        const svg = container.querySelector("svg")!;
        expect(svg).toHaveAttribute("data-hologram-colour", "theme");
        const gradient = svg.querySelector("linearGradient")!;
        expect(gradient.querySelectorAll("stop")).toHaveLength(3);
        expect(svg.querySelector("g")?.getAttribute("fill")).toBe(`url(#${gradient.id})`);
    });

    it("draws a see-through outline for clear", () => {
        const { container } = render(<HolonetHologramIcon colour="clear" />);
        const group = container.querySelector("svg g")!;
        expect(group).toHaveAttribute("fill", "#fff");
        expect(group).toHaveAttribute("stroke", "currentColor");
    });

    it("is hidden from screen readers, since the button has the label", () => {
        const { container } = render(<HolonetHologramIcon colour="cyan" />);
        expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    });
});
