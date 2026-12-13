/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { getWindowsFeedUrl } from "./holonet-update-feed.js";

describe("getWindowsFeedUrl", () => {
    it("uses a GitHub latest-release download URL as the feed directly", () => {
        const url = "https://github.com/Scorch-94/Holonet/releases/latest/download/";
        expect(getWindowsFeedUrl(url, "x64")).toBe(url);
    });

    it("uses a rolling channel release (tag ending in -latest) as the feed directly", () => {
        const url = "https://github.com/Scorch-94/Holonet/releases/download/holocord-latest/";
        expect(getWindowsFeedUrl(url, "x64")).toBe(url);
    });

    it("keeps Element's per-platform folders for other update servers", () => {
        expect(getWindowsFeedUrl("https://packages.element.io/desktop/update/", "x64")).toBe(
            "https://packages.element.io/desktop/update/win32/x64/",
        );
    });

    it("does not treat a specific GitHub release as the latest-release feed", () => {
        expect(getWindowsFeedUrl("https://github.com/o/r/releases/download/v1/", "arm64")).toBe(
            "https://github.com/o/r/releases/download/v1/win32/arm64/",
        );
    });
});
