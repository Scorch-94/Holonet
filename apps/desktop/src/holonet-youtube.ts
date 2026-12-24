/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/**
 * What the app tells YouTube it is. YouTube asks desktop apps to send their app ID, as an https address, in the Referer
 * header: https://developers.google.com/youtube/terms/required-minimum-functionality
 */
export const YOUTUBE_REFERER = "https://cloud.trevors.holonet/";

const PLAYER_HOSTS = new Set(["www.youtube.com", "www.youtube-nocookie.com"]);

/**
 * YouTube's embedded player refuses to play (error 153) when it can't tell which site or app it's in. Holonet's pages
 * have a vector:// address, which browsers never send, so the app has to say it itself.
 * @param request - A request the app is about to send.
 * @returns The headers to send when it's for the embedded player's page, or null to leave the request alone.
 */
export function withYouTubeReferer(request: {
    url: string;
    requestHeaders: Record<string, string>;
}): Record<string, string> | null {
    const url = new URL(request.url);
    if (url.protocol !== "https:" || !PLAYER_HOSTS.has(url.hostname) || !url.pathname.startsWith("/embed/"))
        return null;
    const headers = Object.entries(request.requestHeaders).filter(([name]) => name.toLowerCase() !== "referer");
    return { ...Object.fromEntries(headers), Referer: YOUTUBE_REFERER };
}
