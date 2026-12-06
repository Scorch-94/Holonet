/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** Matches a GitHub "latest release" download folder, e.g. https://github.com/owner/repo/releases/latest/download/ */
const GITHUB_LATEST_DOWNLOAD = /^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\/latest\/download\/$/;

/**
 * Works out the Squirrel.Windows feed URL from the configured update base URL.
 *
 * Element's update server keeps each platform's files in its own folder (`win32/x64/`). Holonet
 * publishes updates as GitHub release assets, which can't live in folders, so a GitHub "latest
 * release" download URL is used as the feed as it is. Squirrel then fetches `RELEASES` and the
 * package from the newest release.
 * @param updateBaseUrl - The configured `update_base_url`, ending in `/`.
 * @param arch - The process architecture, e.g. `x64`.
 */
export function getWindowsFeedUrl(updateBaseUrl: string, arch: string): string {
    if (GITHUB_LATEST_DOWNLOAD.test(updateBaseUrl)) return updateBaseUrl;
    return `${updateBaseUrl}win32/${arch}/`;
}
