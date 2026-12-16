/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Each PR adds its changelog lines as its own small file in `holonet/changelog.d/` instead of editing
 * `holonet/CHANGELOG.md`, so parallel PRs never change the same lines. These helpers fold those files into the
 * changelog's "Unreleased" section. `holonet/scripts/release_notes.py` does the same for the release page; keep
 * the two in step.
 */

/** Name of the "### " group for entry lines that come before any heading. */
const UNGROUPED_TITLE = "Other";

/** Splits Markdown into "### Heading" groups of lines, in order, merging groups with the same heading. */
function addGroups(groups: Map<string, string[]>, text: string): void {
    let title: string | null = null;
    for (const line of text.replace(/\r/g, "").split("\n")) {
        const heading = /^#+\s+(.*)$/.exec(line.trim());
        if (heading) {
            title = heading[1].trim();
            if (!groups.has(title)) groups.set(title, []);
            continue;
        }
        // Blank lines are dropped so lines from different files sit together under their heading
        if (!line.trim()) continue;
        const key = title ?? UNGROUPED_TITLE;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(line.trimEnd());
    }
}

/** Writes groups back out as "### Heading" sections, dropping empty groups. */
function formatGroups(groups: Map<string, string[]>): string {
    const out: string[] = [];
    for (const [title, lines] of groups) {
        if (lines.length > 0) out.push(`### ${title}`, ...lines, "");
    }
    return out.join("\n");
}

/**
 * Folds changelog entry files into the changelog's "Unreleased" section (adding the section above the first
 * version if there isn't one). Lines under a heading the section already has go under that heading.
 * @param changelog - The text of `holonet/CHANGELOG.md`.
 * @param entries - The texts of the files in `holonet/changelog.d/`, in file name order.
 * @returns The changelog with the entries in "Unreleased", or the changelog unchanged when there are no entries.
 */
export function mergeChangelogEntries(changelog: string, entries: string[]): string {
    if (!entries.some((entry) => entry.trim())) return changelog;

    const parts = changelog.split(/^(?=## )/m);
    const unreleasedIndex = parts.findIndex((part) => /^## Unreleased\s*$/m.test(part.split("\n")[0]));
    const groups = new Map<string, string[]>();
    if (unreleasedIndex !== -1) {
        addGroups(groups, parts[unreleasedIndex].slice(parts[unreleasedIndex].indexOf("\n") + 1));
    }
    for (const entry of entries) addGroups(groups, entry);
    const section = `## Unreleased\n\n${formatGroups(groups)}\n`;

    if (unreleasedIndex !== -1) {
        parts[unreleasedIndex] = section;
    } else {
        // Before the first version heading, or at the end when there are no versions yet
        const firstVersion = parts.findIndex((part) => part.startsWith("## "));
        parts.splice(firstVersion === -1 ? parts.length : firstVersion, 0, section);
    }
    return parts.join("");
}

/** Whether a file in `holonet/changelog.d/` is a changelog entry (its README explains the folder and isn't one). */
export function isChangelogEntryFile(name: string): boolean {
    return name.endsWith(".md") && name.toLowerCase() !== "readme.md";
}
