/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** Tags that load the Holonet hologram (projector under camera-off avatars) into the embedded Element Call page. */
export const HOLOGRAM_TAGS =
    '<link rel="stylesheet" href="./holonet-hologram.css"><script src="./holonet-hologram.js" defer></script>';

/**
 * Adds the Holonet hologram style and script to the embedded Element Call page, at the end of its head so the
 * style comes after Element Call's own stylesheet. Used by the web build (webpack.config.ts).
 * @param html - The Element Call index.html.
 * @returns The page with the hologram tags added once.
 */
export function injectHolonetHologram(html: string): string {
    if (html.includes(HOLOGRAM_TAGS)) return html;
    const end = /<\/head>/i.exec(html);
    if (!end) return html + HOLOGRAM_TAGS;
    return html.slice(0, end.index) + HOLOGRAM_TAGS + html.slice(end.index);
}
