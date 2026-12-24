/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, it, expect } from "vitest";

import { WATCH_TOGETHER_TAGS, injectHolonetWatchTogether } from "./injectWatchTogether";

describe("injectHolonetWatchTogether", () => {
    it("adds the tags at the end of the head, after Element Call's own stylesheet", () => {
        const html = '<html><head><link rel="stylesheet" href="./assets/index.css"></head><body></body></html>';
        expect(injectHolonetWatchTogether(html)).toBe(
            `<html><head><link rel="stylesheet" href="./assets/index.css">${WATCH_TOGETHER_TAGS}</head><body></body></html>`,
        );
    });

    it("adds the tags only once", () => {
        const once = injectHolonetWatchTogether("<html><HEAD></HEAD></html>");
        expect(once).toBe(`<html><HEAD>${WATCH_TOGETHER_TAGS}</HEAD></html>`);
        expect(injectHolonetWatchTogether(once)).toBe(once);
    });

    it("still adds the tags to a page without a head tag", () => {
        expect(injectHolonetWatchTogether("<body></body>")).toBe(`<body></body>${WATCH_TOGETHER_TAGS}`);
    });
});
