/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** Tags that load Holonet's shared YouTube player (see watchTogether.ts) into the embedded Element Call page. */
export const WATCH_TOGETHER_TAGS =
    '<link rel="stylesheet" href="./holonet-watch.css"><script src="./holonet-watch.js" defer></script>';

/**
 * Adds the shared YouTube player's style and script to the embedded Element Call page, at the end of its head so the
 * style comes after Element Call's own stylesheet. Used by the web build (webpack.config.ts).
 * @param html - The Element Call index.html.
 * @returns The page with the player's tags added once.
 */
export function injectHolonetWatchTogether(html: string): string {
    if (html.includes(WATCH_TOGETHER_TAGS)) return html;
    const end = /<\/head>/i.exec(html);
    if (!end) return html + WATCH_TOGETHER_TAGS;
    return html.slice(0, end.index) + WATCH_TOGETHER_TAGS + html.slice(end.index);
}
