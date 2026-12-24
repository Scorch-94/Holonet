/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { withYouTubeReferer, YOUTUBE_REFERER } from "./holonet-youtube.js";

describe("withYouTubeReferer", () => {
    it.each(["https://www.youtube-nocookie.com/embed/jNQXAC9IVRw?autoplay=1", "https://www.youtube.com/embed/abc"])(
        "tells YouTube's player which app this is: %s",
        (url) => {
            expect(
                withYouTubeReferer({ url, requestHeaders: { "referer": "vector://vector/", "User-Agent": "x" } }),
            ).toEqual({ "User-Agent": "x", "Referer": YOUTUBE_REFERER });
        },
    );

    it.each([
        "https://www.youtube.com/watch?v=abc",
        "http://www.youtube.com/embed/abc",
        "https://www.youtube.com.evil.example/embed/abc",
        "https://matrix.trevors.cloud/embed/abc",
        "vector://vector/webapp/",
    ])("leaves other requests alone: %s", (url) => {
        expect(withYouTubeReferer({ url, requestHeaders: {} })).toBeNull();
    });
});
