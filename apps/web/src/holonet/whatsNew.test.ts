/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect, beforeEach } from "vitest";

import {
    WHATS_NEW_SEEN_KEY,
    findChangelogSection,
    getWhatsNew,
    isHolonetVersion,
    parseChangelogSection,
    takeWhatsNewToShow,
} from "./whatsNew";

const CHANGELOG = `# Holonet changelog

Intro text with [a link](docs/releases.md).

## Unreleased

### Calls
- Click the phone to join a call
  straight away.
- Second item

## 2.57.0 (2026-12-16)

### Look
- New icon. (PR 26)

## 2.38.0 (2026-12-15)

- **New layout:** the Discord-style layout:
  - member list on the right,
    open by default;
  - \`/voiceroom on|off\` marks a room.
- Soundboard panel.
`;

describe("findChangelogSection", () => {
    it("finds the version's own section", () => {
        expect(findChangelogSection(CHANGELOG, "2.57.0")).toContain("New icon");
        expect(findChangelogSection(CHANGELOG, "v2.57.0")).toContain("New icon");
    });

    it("falls back to Unreleased for a version with no section yet", () => {
        expect(findChangelogSection(CHANGELOG, "2.61.0")).toContain("Click the phone");
    });

    it("is empty when there is neither", () => {
        expect(findChangelogSection("# Changelog\n\n## 2.1.0\n- x\n", "2.2.0")).toBe("");
    });
});

describe("parseChangelogSection", () => {
    it("groups bullets under their headings and joins wrapped lines", () => {
        expect(parseChangelogSection(findChangelogSection(CHANGELOG, "2.61.0"))).toEqual([
            {
                title: "Calls",
                items: [
                    { text: "Click the phone to join a call straight away.", children: [] },
                    { text: "Second item", children: [] },
                ],
            },
        ]);
    });

    it("keeps nested bullets and bullets with no heading", () => {
        expect(parseChangelogSection(findChangelogSection(CHANGELOG, "2.38.0"))).toEqual([
            {
                title: null,
                items: [
                    {
                        text: "**New layout:** the Discord-style layout:",
                        children: ["member list on the right, open by default;", "`/voiceroom on|off` marks a room."],
                    },
                    { text: "Soundboard panel.", children: [] },
                ],
            },
        ]);
    });

    it("drops headings with nothing under them", () => {
        expect(parseChangelogSection("### Empty\n\n### Calls\n- One\n")).toEqual([
            { title: "Calls", items: [{ text: "One", children: [] }] },
        ]);
    });
});

describe("getWhatsNew", () => {
    it("names Holonet versions only", () => {
        expect(isHolonetVersion("2.61.0")).toBe(true);
        expect(isHolonetVersion("1.12.36")).toBe(false);
        expect(isHolonetVersion("dev")).toBe(false);
        expect(getWhatsNew(CHANGELOG, "2.61.0")?.version).toBe("2.61.0");
        expect(getWhatsNew(CHANGELOG, "1.12.36")?.version).toBeNull();
    });

    it("is null when there's nothing to show", () => {
        expect(getWhatsNew("## Unreleased\n\n## 2.57.0\n- x\n", "2.61.0")).toBeNull();
    });
});

describe("takeWhatsNewToShow", () => {
    beforeEach(() => localStorage.clear());

    it("shows once after an update, then not again", () => {
        localStorage.setItem(WHATS_NEW_SEEN_KEY, "2.57.0:abc");
        expect(takeWhatsNewToShow(CHANGELOG, "2.61.0", localStorage, true)?.version).toBe("2.61.0");
        expect(takeWhatsNewToShow(CHANGELOG, "2.61.0", localStorage, true)).toBeNull();
    });

    it("shows again for the next version", () => {
        takeWhatsNewToShow(CHANGELOG, "2.61.0", localStorage, true);
        expect(takeWhatsNewToShow(CHANGELOG, "2.62.0", localStorage, true)).not.toBeNull();
    });

    it("shows again when the notes change but the version doesn't (the web app)", () => {
        takeWhatsNewToShow(CHANGELOG, "1.12.36", localStorage, true);
        const updated = CHANGELOG.replace("Second item", "A different item");
        expect(takeWhatsNewToShow(updated, "1.12.36", localStorage, true)).not.toBeNull();
    });

    it("shows on the first run for someone who was already signed in before the update", () => {
        expect(takeWhatsNewToShow(CHANGELOG, "2.61.0", localStorage, true)).not.toBeNull();
    });

    it("doesn't show on a fresh install, but remembers the version", () => {
        expect(takeWhatsNewToShow(CHANGELOG, "2.61.0", localStorage, false)).toBeNull();
        expect(localStorage.getItem(WHATS_NEW_SEEN_KEY)).toMatch(/^2\.61\.0:/);
        expect(takeWhatsNewToShow(CHANGELOG, "2.62.0", localStorage, false)).not.toBeNull();
    });

    it("shows nothing and remembers nothing when there are no notes", () => {
        expect(takeWhatsNewToShow("## Unreleased\n", "2.61.0", localStorage, true)).toBeNull();
        expect(localStorage.getItem(WHATS_NEW_SEEN_KEY)).toBeNull();
    });
});
