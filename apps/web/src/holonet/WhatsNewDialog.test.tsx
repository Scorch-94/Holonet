/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "test-utils-rtl";

import { WhatsNewDialog } from "./WhatsNewDialog";
import type { WhatsNew } from "./whatsNew";

const WHATS_NEW: WhatsNew = {
    version: "2.61.0",
    groups: [
        {
            title: "Calls",
            items: [
                { text: "Run `/sound` with **bold** words and [a link](https://example.org).", children: [] },
                { text: "Layout:", children: ["member list on the right"] },
            ],
        },
    ],
};

describe("WhatsNewDialog", () => {
    afterEach(() => cleanup());

    it("shows the version's notes under their headings", () => {
        render(<WhatsNewDialog whatsNew={WHATS_NEW} onFinished={vi.fn()} />);
        expect(screen.getByRole("dialog")).toBeTruthy();
        expect(screen.getByRole("heading", { name: /What's new in .* 2\.61\.0/ })).toBeTruthy();
        expect(screen.getByRole("heading", { name: "Calls" })).toBeTruthy();
        expect(screen.getByText("/sound").tagName).toBe("CODE");
        expect(screen.getByText("bold").tagName).toBe("STRONG");
        expect(screen.getByText(/a link\./)).toBeTruthy();
        expect(screen.queryByText(/example\.org/)).toBeNull();
        expect(screen.getByText("member list on the right")).toBeTruthy();
    });

    it("leaves the version out of the title when there isn't one", () => {
        render(<WhatsNewDialog whatsNew={{ ...WHATS_NEW, version: null }} onFinished={vi.fn()} />);
        expect(screen.getByRole("heading", { name: /^What's new in [^0-9]+$/ })).toBeTruthy();
    });

    it("closes with the X button", () => {
        const onFinished = vi.fn();
        render(<WhatsNewDialog whatsNew={WHATS_NEW} onFinished={onFinished} />);
        fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
        expect(onFinished).toHaveBeenCalled();
    });
});
