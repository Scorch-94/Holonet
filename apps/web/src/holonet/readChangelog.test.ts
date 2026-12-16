/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

import { readHolonetChangelog } from "./readChangelog";

describe("readHolonetChangelog", () => {
    let dir: string;
    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "holonet-changelog-"));
        fs.writeFileSync(path.join(dir, "CHANGELOG.md"), "# Changelog\n\n## 2.81.0 (2026-12-16)\n\n- Zoom.\n");
    });
    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

    it("reads the changelog alone when there is no changelog.d folder", () => {
        expect(readHolonetChangelog(dir)).toBe("# Changelog\n\n## 2.81.0 (2026-12-16)\n\n- Zoom.\n");
    });

    it("folds in the entry files in name order, skipping the README", () => {
        const entries = path.join(dir, "changelog.d");
        fs.mkdirSync(entries);
        fs.writeFileSync(path.join(entries, "README.md"), "### Not an entry\n- Ignore me\n");
        fs.writeFileSync(path.join(entries, "b.md"), "### Calls\n- Second.\n");
        fs.writeFileSync(path.join(entries, "a.md"), "### Calls\n- First.\n");
        expect(readHolonetChangelog(dir)).toBe(
            "# Changelog\n\n## Unreleased\n\n### Calls\n- First.\n- Second.\n\n## 2.81.0 (2026-12-16)\n\n- Zoom.\n",
        );
    });
});
