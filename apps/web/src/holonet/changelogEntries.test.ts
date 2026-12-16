/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, it, expect } from "vitest";

import { isChangelogEntryFile, mergeChangelogEntries } from "./changelogEntries";
import { findChangelogSection, parseChangelogSection } from "./whatsNew";

const CHANGELOG = `# Holonet changelog

Intro.

## Unreleased

### Calls
- Sound emojis.

## 2.81.0 (2026-12-16)

### Desktop
- Zoom.
`;

describe("mergeChangelogEntries", () => {
    it("leaves the changelog as it is without entries", () => {
        expect(mergeChangelogEntries(CHANGELOG, [])).toBe(CHANGELOG);
        expect(mergeChangelogEntries(CHANGELOG, ["\n"])).toBe(CHANGELOG);
    });

    it("adds entries to Unreleased, under matching headings", () => {
        const merged = mergeChangelogEntries(CHANGELOG, [
            "### Calls\n- Second call line,\n  wrapped.\n\n",
            "### Room list\n- Phone stays put.\n",
        ]);
        expect(merged).toBe(
            CHANGELOG.replace(
                "### Calls\n- Sound emojis.\n",
                "### Calls\n- Sound emojis.\n- Second call line,\n  wrapped.\n\n### Room list\n- Phone stays put.\n",
            ),
        );
        expect(parseChangelogSection(findChangelogSection(merged, "2.85.0"))).toEqual([
            {
                title: "Calls",
                items: [
                    { text: "Sound emojis.", children: [] },
                    { text: "Second call line, wrapped.", children: [] },
                ],
            },
            { title: "Room list", items: [{ text: "Phone stays put.", children: [] }] },
        ]);
        // Released versions keep their own sections
        expect(findChangelogSection(merged, "2.81.0")).toContain("Zoom.");
    });

    it("adds an Unreleased section above the first version when there is none", () => {
        const withoutUnreleased = CHANGELOG.replace("## Unreleased\n\n### Calls\n- Sound emojis.\n\n", "");
        const merged = mergeChangelogEntries(withoutUnreleased, ["- No heading.\r\n"]);
        expect(merged).toBe(
            withoutUnreleased.replace("## 2.81.0", "## Unreleased\n\n### Other\n- No heading.\n\n## 2.81.0"),
        );
    });

    it("adds an Unreleased section at the end when there are no versions", () => {
        expect(mergeChangelogEntries("# Changelog\n\n", ["### Calls\n- New.\n"])).toBe(
            "# Changelog\n\n## Unreleased\n\n### Calls\n- New.\n\n",
        );
    });
});

describe("isChangelogEntryFile", () => {
    it("takes Markdown files other than the README", () => {
        expect(isChangelogEntryFile("avatar-shapes.md")).toBe(true);
        expect(isChangelogEntryFile("README.md")).toBe(false);
        expect(isChangelogEntryFile(".gitkeep")).toBe(false);
    });
});
