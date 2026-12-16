# Copyright 2026 Holonet contributors
#
# SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
# Please see LICENSE files in the repository root for full details.

"""Print one version's section of holonet/CHANGELOG.md as release notes.

Usage: release_notes.py <changelog> <version> [--fallback-unreleased]

Finds the "## <version> (date)" section (or "## Unreleased" when the version has none and
--fallback-unreleased is given) and prints its body with wrapped lines joined, because GitHub
release pages show every newline as a line break. Prints nothing when there is no such section.
"""

import re
import sys


def find_section(text: str, version: str, fallback_unreleased: bool) -> str:
    sections = re.split(r"^## ", text, flags=re.MULTILINE)[1:]
    by_heading = {}
    for section in sections:
        heading, _, body = section.partition("\n")
        name = heading.split(" (")[0].strip()
        by_heading.setdefault(name, body)
    body = by_heading.get(version)
    if body is None and fallback_unreleased:
        body = by_heading.get("Unreleased")
    return body or ""


def unwrap(body: str) -> str:
    lines = []
    for line in body.strip().splitlines():
        stripped = line.strip()
        joinable = (
            lines
            and stripped
            and lines[-1].strip()
            and not lines[-1].lstrip().startswith("#")
            and not stripped.startswith(("-", "*", "#", "|", "```"))
            and not re.match(r"\d+\. ", stripped)
        )
        if joinable:
            lines[-1] = lines[-1].rstrip() + " " + stripped
        else:
            lines.append(line.rstrip())
    return "\n".join(lines).strip()


def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) != 2:
        sys.exit(__doc__)
    changelog, version = args
    version = version.removeprefix("v")
    with open(changelog, encoding="utf-8") as f:
        text = f.read()
    notes = unwrap(find_section(text, version, "--fallback-unreleased" in sys.argv))
    if notes:
        print(notes)


if __name__ == "__main__":
    main()
