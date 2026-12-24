/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, expect, it } from "vitest";

import { applyHolonetThemeStyle, HOLONET_THEME_ATTRIBUTE, isHolonetThemeStyle } from "./themeStyle";

describe("isHolonetThemeStyle", () => {
    it("accepts styles that have CSS", () => {
        expect(isHolonetThemeStyle("kyber")).toBe(true);
        expect(isHolonetThemeStyle("empire")).toBe(true);
        expect(isHolonetThemeStyle("broadcast")).toBe(true);
        expect(isHolonetThemeStyle("titanic")).toBe(true);
        expect(isHolonetThemeStyle("spellbook")).toBe(true);
        expect(isHolonetThemeStyle("sanctum")).toBe(true);
    });

    it("rejects anything else", () => {
        expect(isHolonetThemeStyle("Kyber")).toBe(false);
        expect(isHolonetThemeStyle("nope")).toBe(false);
        expect(isHolonetThemeStyle(undefined)).toBe(false);
        expect(isHolonetThemeStyle(42)).toBe(false);
    });
});

describe("applyHolonetThemeStyle", () => {
    it("marks the body with the theme's style", () => {
        const body = document.createElement("body");
        applyHolonetThemeStyle("kyber", body);
        expect(body.getAttribute(HOLONET_THEME_ATTRIBUTE)).toBe("kyber");
    });

    it("clears the mark for a theme without a style", () => {
        const body = document.createElement("body");
        applyHolonetThemeStyle("kyber", body);
        applyHolonetThemeStyle(undefined, body);
        expect(body.hasAttribute(HOLONET_THEME_ATTRIBUTE)).toBe(false);
    });

    it("clears the mark for an unknown style", () => {
        const body = document.createElement("body");
        applyHolonetThemeStyle("kyber", body);
        applyHolonetThemeStyle("not-a-style", body);
        expect(body.hasAttribute(HOLONET_THEME_ATTRIBUTE)).toBe(false);
    });

    it("uses the document body by default", () => {
        applyHolonetThemeStyle("kyber");
        expect(document.body.getAttribute(HOLONET_THEME_ATTRIBUTE)).toBe("kyber");
        applyHolonetThemeStyle(undefined);
        expect(document.body.hasAttribute(HOLONET_THEME_ATTRIBUTE)).toBe(false);
    });
});
