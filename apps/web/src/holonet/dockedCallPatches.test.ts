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
 * Holonet patches the embedded Element Call page (patches/@element-hq__element-call-embedded.patch) for the call
 * docked in the sidebar:
 *  - expanded view: Element Call's grid worked out zero columns for a tall, narrow window with only one or two people
 *    in it, so no tiles were drawn at all. The patch keeps at least one column.
 *  - compact view: Element Call left the reaction (emoji) button out of its picture-in-picture view. The patch keeps
 *    it, so sound emojis can be sent from the compact call too.
 * These tests check that the installed bundle carries the patch, so it isn't lost quietly when Element Call is bumped.
 */

const require = createRequire(import.meta.url);

function embeddedEntry(): string {
    const root = path.join(path.dirname(require.resolve("@element-hq/element-call-embedded/package.json")), "dist");
    const indexHtml = readFileSync(path.join(root, "index.html"), "utf8");
    const entry = /assets\/index-[\w-]+\.js/.exec(indexHtml)?.[0];
    if (!entry) throw new Error("Element Call's index.html names no entry script");
    return readFileSync(path.join(root, entry), "utf8");
}

/** Element Call's grid arrangement function, taken out of the bundle so it can be run. */
function arrangeTiles(source: string): (width: number, minHeight: number, tiles: number) => { columns: number } {
    const match = /(\w+)=17\/9,(\w+)=4\/3;function (\w+)\(e,t,n\)\{(.*?columns:s\})\}/.exec(source);
    if (!match) throw new Error("Element Call's grid arrangement wasn't found");
    const [, maxRatio, minRatio, , body] = match;
    return new Function(maxRatio, minRatio, `return function(e,t,n){${body}}`)(17 / 9, 4 / 3);
}

describe("Element Call embedded bundle: docked call patches", () => {
    const source = embeddedEntry();

    it("lays out tiles in a tall, narrow window with one person in it", () => {
        // About the size of the expanded call in the sidebar.
        const arrangement = arrangeTiles(source)(250, 800, 1) as {
            columns: number;
            tileWidth: number;
            tileHeight: number;
        };
        expect(arrangement.columns).toBe(1);
        expect(Number.isFinite(arrangement.tileWidth)).toBe(true);
        expect(Number.isFinite(arrangement.tileHeight)).toBe(true);
        expect(arrangement.tileWidth).toBeGreaterThan(0);
    });

    it("still lays out a wide window with several people the upstream way", () => {
        expect(arrangeTiles(source)(1200, 800, 6).columns).toBe(3);
    });

    it("keeps the reaction button in the picture-in-picture view", () => {
        // Upstream only adds it when modals are allowed, which they aren't in picture-in-picture.
        expect(source).toMatch(
            /if\(\w+&&\w+\)\{let e;t\[\d+\]!==\w+\|\|t\[\d+\]!==\w+\|\|t\[\d+\]!==\w+\?\(e=\(0,\w+\.jsx\)\(\w+,\{size:\w+,reactionData:/,
        );
        expect(source).not.toMatch(
            /if\(\w+&&\w+&&\w+\)\{let e;t\[\d+\]!==\w+\|\|t\[\d+\]!==\w+\|\|t\[\d+\]!==\w+\?\(e=\(0,\w+\.jsx\)\(\w+,\{size:\w+,reactionData:/,
        );
    });
});

describe("Holonet call reactions style", () => {
    const ourCss = readFileSync(new URL("../../res/holonet/holonet-call-reactions.css", import.meta.url), "utf8");

    it("keeps the reaction menu inside a short call window", () => {
        const short = ourCss.slice(ourCss.indexOf("@media (max-height: 420px)"));
        expect(short).toContain('[class*="_reactionPopupMenuModal_"]');
        expect(short).toContain("--overlay-top: 50% !important;");
        expect(short).toContain("overflow-y: auto;");
    });
});
