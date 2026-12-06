/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, it, expect } from "vitest";

import { SOUNDBOARD_SCRIPT_TAG, injectHolonetSoundboard } from "./injectSoundboard";

describe("injectHolonetSoundboard", () => {
    it("adds the script first in the head, before Element Call's own scripts", () => {
        const html = '<!doctype html><html><head lang="en"><script type="module" src="./app.js"></script></head></html>';
        const result = injectHolonetSoundboard(html);
        expect(result).toBe(
            `<!doctype html><html><head lang="en">${SOUNDBOARD_SCRIPT_TAG}<script type="module" src="./app.js"></script></head></html>`,
        );
    });

    it("adds the script only once", () => {
        const once = injectHolonetSoundboard("<html><HEAD></HEAD></html>");
        expect(injectHolonetSoundboard(once)).toBe(once);
    });

    it("still adds the script to a page without a head tag", () => {
        expect(injectHolonetSoundboard("<body></body>")).toBe(`${SOUNDBOARD_SCRIPT_TAG}<body></body>`);
    });
});
