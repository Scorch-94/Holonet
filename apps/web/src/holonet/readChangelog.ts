/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import fs from "node:fs";
import path from "node:path";

import { isChangelogEntryFile, mergeChangelogEntries } from "./changelogEntries.ts";

/**
 * Reads `holonet/CHANGELOG.md` with the entry files from `holonet/changelog.d/` folded into "Unreleased". Runs in
 * Node at build time (webpack.config.ts), which bakes the result into the app for the "What's new" window.
 * @param holonetDir - The repository's `holonet` folder.
 */
export function readHolonetChangelog(holonetDir: string): string {
    const changelog = fs.readFileSync(path.join(holonetDir, "CHANGELOG.md"), "utf8");
    const entriesDir = path.join(holonetDir, "changelog.d");
    const names = fs.existsSync(entriesDir) ? fs.readdirSync(entriesDir).filter(isChangelogEntryFile).sort() : [];
    const entries = names.map((name) => fs.readFileSync(path.join(entriesDir, name), "utf8"));
    return mergeChangelogEntries(changelog, entries);
}
