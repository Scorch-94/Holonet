/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { describe, it, expect } from "vitest";

/*
 * holonet-call-reactions.css keeps Element Call's reaction (emoji) and screen share buttons in narrow calls, such as
 * the call docked in the sidebar, and wraps the call controls. It finds them by the readable part of Element Call's
 * hashed class names, so these tests check that the bundled Element Call still uses those names and still hides the
 * buttons the way the style undoes.
 */

const ourCss = readFileSync(new URL("../../res/holonet/holonet-call-reactions.css", import.meta.url), "utf8");

function elementCallAssets(extension: string): string {
    const pkg = createRequire(import.meta.url).resolve("@element-hq/element-call-embedded/package.json");
    const assets = join(dirname(pkg), "dist", "assets");
    return readdirSync(assets)
        .filter((name) => name.endsWith(extension))
        .map((name) => readFileSync(join(assets, name), "utf8"))
        .join("\n");
}

/** The rules for a selector in a stylesheet, as written (without nested at-rules). */
function rulesFor(css: string, selector: string): string {
    const start = css.indexOf(selector);
    expect(start).toBeGreaterThanOrEqual(0);
    return css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
}

describe("Holonet call controls style", () => {
    const controls = '[data-testid="footer-container"] > [class*="_buttons_"]';

    it("wraps the call controls onto more rows instead of letting them run off the edge", () => {
        const rules = rulesFor(ourCss, `${controls} {`);
        expect(rules).toContain("flex-wrap: wrap;");
        expect(rules).toContain("justify-content: center;");
    });

    it("keeps the reaction and screen share buttons in narrow calls", () => {
        const selector = `${controls} > [class*="_raiseHand_"],\n${controls} > [class*="_shareScreen_"] {`;
        expect(rulesFor(ourCss, selector)).toContain("display: flex;");
    });

    it("fits more controls on one row in narrow calls", () => {
        const narrow = ourCss.slice(ourCss.indexOf("@container element-call (width <= 500px)"));
        expect(narrow).toContain("var(--cpd-space-3x)");
        expect(rulesFor(narrow, `${controls} {`)).toContain("gap: var(--cpd-space-2x);");
    });

    describe("matches the bundled Element Call", () => {
        const theirCss = elementCallAssets(".css");
        const theirJs = elementCallAssets(".js");

        it("still sizes its call page as the element-call container", () => {
            expect(theirCss).toContain("[data-element-call-root]{container:element-call/size}");
        });

        it("still has the controls container, reaction and screen share class names", () => {
            expect(theirJs).toContain("`footer-container`");
            expect(theirCss).toMatch(/\._buttons_[a-z0-9]+_\d+\{[^}]*display:flex/);
            expect(theirCss).toMatch(/\._raiseHand_[a-z0-9]+_\d+\{display:none\}/);
            expect(theirCss).toMatch(/\._shareScreen_[a-z0-9]+_\d+\{display:none\}/);
        });

        it("still renders the controls as compound buttons that use display: flex", () => {
            expect(theirJs).toMatch(/className:\w+\.raiseHand/);
            expect(theirJs).toMatch(/className:\w+\.shareScreen/);
            expect(theirCss).toMatch(/\._button_[a-z0-9]+_\d+\{[^}]*display:flex\}/);
        });
    });
});
