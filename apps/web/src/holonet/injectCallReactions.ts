/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** Tags that load Holonet's sound emojis (see callReactions.ts) into the embedded Element Call page. */
export const CALL_REACTIONS_TAGS =
    '<link rel="stylesheet" href="./holonet-call-reactions.css"><script src="./holonet-call-reactions.js" defer></script>';

/**
 * Adds the sound emoji style and script to the embedded Element Call page, at the end of its head so the style comes
 * after Element Call's own stylesheet. Used by the web build (webpack.config.ts).
 * @param html - The Element Call index.html.
 * @returns The page with the sound emoji tags added once.
 */
export function injectHolonetCallReactions(html: string): string {
    if (html.includes(CALL_REACTIONS_TAGS)) return html;
    const end = /<\/head>/i.exec(html);
    if (!end) return html + CALL_REACTIONS_TAGS;
    return html.slice(0, end.index) + CALL_REACTIONS_TAGS + html.slice(end.index);
}
