/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, it, expect } from "vitest";

import { CALL_REACTIONS_TAGS, injectHolonetCallReactions } from "./injectCallReactions";

describe("injectHolonetCallReactions", () => {
    it("adds the tags at the end of the head, after Element Call's own stylesheet", () => {
        const html = '<html><head><link rel="stylesheet" href="./assets/index.css"></head><body></body></html>';
        expect(injectHolonetCallReactions(html)).toBe(
            `<html><head><link rel="stylesheet" href="./assets/index.css">${CALL_REACTIONS_TAGS}</head><body></body></html>`,
        );
    });

    it("adds the tags only once", () => {
        const once = injectHolonetCallReactions("<html><HEAD></HEAD></html>");
        expect(once).toBe(`<html><HEAD>${CALL_REACTIONS_TAGS}</HEAD></html>`);
        expect(injectHolonetCallReactions(once)).toBe(once);
    });

    it("still adds the tags to a page without a head tag", () => {
        expect(injectHolonetCallReactions("<body></body>")).toBe(`<body></body>${CALL_REACTIONS_TAGS}`);
    });
});
