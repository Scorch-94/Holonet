# Copyright 2026 Holonet contributors
#
# SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
# Please see LICENSE files in the repository root for full details.

"""Tests for release_notes.py. Run: cd holonet/scripts && python3 -m unittest test_release_notes.py"""

import os
import subprocess
import sys
import tempfile
import unittest

SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "release_notes.py")

CHANGELOG = """# Holonet changelog

Intro.

## Unreleased

### Calls
- Sound emojis.

## 2.81.0 (2026-12-16)

### Desktop
- Zoom.
"""


class ReleaseNotesTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.changelog = os.path.join(self.dir.name, "CHANGELOG.md")
        self.entries = os.path.join(self.dir.name, "changelog.d")
        os.mkdir(self.entries)
        self.write(self.changelog, CHANGELOG)
        self.write(os.path.join(self.entries, "README.md"), "# Not an entry\n\n- Ignore me\n")

    def tearDown(self):
        self.dir.cleanup()

    def write(self, path, text):
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)

    def read(self, path):
        with open(path, encoding="utf-8") as f:
            return f.read()

    def run_script(self, *args):
        result = subprocess.run(
            [sys.executable, "-I", SCRIPT, self.changelog, *args], capture_output=True, text=True, check=True
        )
        return result.stdout

    def test_unreleased_without_entries(self):
        self.assertEqual(self.run_script("2.85.0", "--fallback-unreleased"), "### Calls\n- Sound emojis.\n")

    def test_entries_join_unreleased(self):
        self.write(os.path.join(self.entries, "b-phone.md"), "### Room list\n- Phone stays put.\n")
        self.write(os.path.join(self.entries, "a-shapes.md"), "### Calls\n- Second call line,\n  wrapped.\n")
        self.assertEqual(
            self.run_script("2.85.0", "--fallback-unreleased"),
            "### Calls\n- Sound emojis.\n- Second call line, wrapped.\n\n### Room list\n- Phone stays put.\n",
        )

    def test_entries_without_unreleased_section(self):
        self.write(self.changelog, CHANGELOG.replace("## Unreleased\n\n### Calls\n- Sound emojis.\n\n", ""))
        self.write(os.path.join(self.entries, "x.md"), "- No heading.\n")
        self.assertEqual(self.run_script("2.85.0", "--fallback-unreleased"), "### Other\n- No heading.\n")

    def test_versions_ignore_entries(self):
        self.write(os.path.join(self.entries, "x.md"), "### Desktop\n- New.\n")
        self.assertEqual(self.run_script("v2.81.0"), "### Desktop\n- Zoom.\n")

    def test_collect(self):
        entry = os.path.join(self.entries, "shapes.md")
        self.write(entry, "### Profile\n- Shapes.\n")
        self.run_script("v2.85.0", "--collect", "--date=2026-12-17")
        self.assertFalse(os.path.exists(entry))
        self.assertTrue(os.path.exists(os.path.join(self.entries, "README.md")))
        self.assertEqual(
            self.read(self.changelog),
            CHANGELOG.replace(
                "## Unreleased\n\n### Calls\n- Sound emojis.\n",
                "## Unreleased\n\n## 2.85.0 (2026-12-17)\n\n### Calls\n- Sound emojis.\n\n### Profile\n- Shapes.\n",
            ),
        )
        self.assertEqual(self.run_script("2.85.0"), "### Calls\n- Sound emojis.\n\n### Profile\n- Shapes.\n")
        self.assertEqual(self.run_script("2.86.0", "--fallback-unreleased"), "")


if __name__ == "__main__":
    unittest.main()
