/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

/*
 * Holonet patches Element Call's spotlight tile (the carousel that shows one screen share at a time, with back and
 * next arrows) in patches/@element-hq__element-call-*.patch, so that switching between several screen shares works
 * every time. These tests check that the installed Element Call bundles carry that patch, so it isn't lost quietly
 * when Element Call is bumped.
 */

const require = createRequire(import.meta.url);

/** The Element Call bundles that Holonet ships: the embedded page (iframe) and the React component. */
function bundles(): [string, string][] {
    const embeddedRoot = path.join(
        path.dirname(require.resolve("@element-hq/element-call-embedded/package.json")),
        "dist",
    );
    const indexHtml = readFileSync(path.join(embeddedRoot, "index.html"), "utf8");
    const entry = /assets\/index-[\w-]+\.js/.exec(indexHtml)?.[0];
    if (!entry) throw new Error("Element Call's index.html names no entry script");
    return [
        ["embedded", readFileSync(path.join(embeddedRoot, entry), "utf8")],
        ["component", readFileSync(require.resolve("@element-hq/element-call-component"), "utf8")],
    ];
}

describe.each(bundles())("Element Call %s bundle: switching between screen shares", (_name, source) => {
    it("takes the newest intersection change for each screen share, not the first in the batch", () => {
        // Upstream picks the first intersecting entry. When the page is busy, one batch can hold an older entry
        // for the share being left, so the carousel thought it was still showing that one.
        expect(source).not.toMatch(/\.find\(\(?e\)?\s*=>\s*e\.isIntersecting\)/);
        expect(source).toMatch(/n\.isIntersecting\s*\?\s*t\s*=\s*n\s*:\s*t\?\.target\s*===\s*n\.target/);
    });

    it("moves on from the screen share a click is heading to, not the last one that finished scrolling", () => {
        // A second click before the first switch has finished used to pick the same target again and do nothing.
        expect(source.match(/\.holonetTarget\s*\?\?\s*\w+\.current/g)).toHaveLength(2);
    });

    it("scrolls to the chosen screen share itself instead of waiting for the browser to re-snap", () => {
        expect(source).toContain("function holonetScrollToSpotlightItem(");
        expect(source.match(/holonetScrollToSpotlightItem\(\w+\.value,/g)).toHaveLength(2);
    });
});
