/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** Script tag that loads the Holonet soundboard into the embedded Element Call page. */
export const SOUNDBOARD_SCRIPT_TAG = '<script src="./holonet-soundboard.js"></script>';

/**
 * Adds the Holonet soundboard script to the embedded Element Call page, at the start of its head so
 * it runs before Element Call asks for the microphone. Used by the web build (webpack.config.ts).
 * @param html - The Element Call index.html.
 * @returns The page with the soundboard script added once.
 */
export function injectHolonetSoundboard(html: string): string {
    if (html.includes(SOUNDBOARD_SCRIPT_TAG)) return html;
    const head = /<head(\s[^>]*)?>/i.exec(html);
    if (!head) return SOUNDBOARD_SCRIPT_TAG + html;
    const at = head.index + head[0].length;
    return html.slice(0, at) + SOUNDBOARD_SCRIPT_TAG + html.slice(at);
}
