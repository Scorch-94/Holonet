/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/**
 * Holonet theme styles.
 *
 * A custom theme in config.json can only set colours and fonts. A theme that also sets `holonet_style` gets the
 * extra Holonet CSS for that style (backgrounds, glows and the like, in `res/css/holonet/_HolonetThemes.pcss` or a `_HolonetTheme<Style>.pcss` file).
 * The style is put on `<body data-holonet-theme="...">` so that CSS can target it, and taken off again when the
 * user switches to a theme without one.
 */

/** The body attribute the theme CSS keys on. */
export const HOLONET_THEME_ATTRIBUTE = "data-holonet-theme";

/** Styles that have CSS in `res/css/holonet/`. Anything else is ignored so a typo can't leave half a theme. */
export const HOLONET_THEME_STYLES = ["kyber", "empire", "broadcast", "titanic", "spellbook", "sanctum"] as const;

/** One of {@link HOLONET_THEME_STYLES}. */
export type HolonetThemeStyle = (typeof HOLONET_THEME_STYLES)[number];

/** Whether `style` is a style Holonet has CSS for. */
export function isHolonetThemeStyle(style: unknown): style is HolonetThemeStyle {
    return typeof style === "string" && (HOLONET_THEME_STYLES as readonly string[]).includes(style);
}

/**
 * Put the theme's Holonet style on the page, or clear it.
 *
 * @param style - the `holonet_style` of the theme being applied, or undefined for themes without one
 * @param body - the element to mark; the document body unless a test passes its own
 */
export function applyHolonetThemeStyle(style: unknown, body: HTMLElement = document.body): void {
    if (isHolonetThemeStyle(style)) {
        body.setAttribute(HOLONET_THEME_ATTRIBUTE, style);
    } else {
        body.removeAttribute(HOLONET_THEME_ATTRIBUTE);
    }
}
