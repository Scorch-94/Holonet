# Copyright 2026 Holonet contributors
#
# SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
# Please see LICENSE files in the repository root for full details.

"""Print one version's section of holonet/CHANGELOG.md as release notes.

Usage: release_notes.py <changelog> <version> [--fallback-unreleased]
       release_notes.py <changelog> <version> --collect [--date=YYYY-MM-DD]

Finds the "## <version> (date)" section (or "## Unreleased" when the version has none and
--fallback-unreleased is given) and prints its body with wrapped lines joined, because GitHub
release pages show every newline as a line break. Prints nothing when there is no such section.

Each PR adds its changelog lines as a small file in changelog.d/ beside the changelog instead of
editing the changelog, so parallel PRs don't conflict. Those files count as part of "Unreleased"
here, as they do in the app's "What's new" window (apps/web/src/holonet/changelogEntries.ts; keep
the two in step).

--collect records a release: it moves "Unreleased" and the changelog.d/ files into a new
"## <version> (date)" section (today's date unless --date is given), leaves an empty "Unreleased"
above it and deletes the files.
"""

import datetime
import os
import re
import sys

UNGROUPED_TITLE = "Other"


def entry_files(changelog: str) -> list:
    """The changelog.d/*.md files beside the changelog, in name order (its README isn't an entry)."""
    folder = os.path.join(os.path.dirname(os.path.abspath(changelog)), "changelog.d")
    if not os.path.isdir(folder):
        return []
    names = sorted(n for n in os.listdir(folder) if n.endswith(".md") and n.lower() != "readme.md")
    return [os.path.join(folder, n) for n in names]


def add_groups(groups: dict, text: str) -> None:
    """Adds Markdown's "### Heading" groups of lines to groups, merging groups with the same heading.

    Blank lines are dropped so lines from different files sit together under their heading.
    """
    title = None
    for line in text.replace("\r", "").split("\n"):
        heading = re.match(r"^#+\s+(.*)$", line.strip())
        if heading:
            title = heading.group(1).strip()
            groups.setdefault(title, [])
            continue
        if not line.strip():
            continue
        groups.setdefault(title or UNGROUPED_TITLE, []).append(line.rstrip())


def format_groups(groups: dict) -> str:
    out = []
    for title, lines in groups.items():
        if lines:
            out += ["### " + title, *lines, ""]
    return "\n".join(out)


def merge_entries(text: str, entries: list, heading: str = "Unreleased") -> str:
    """Folds entry texts into "## Unreleased" (adding it above the first version if missing).

    The merged section gets the given heading; with --collect that's the version, and an empty
    "## Unreleased" goes above it.
    """
    if not any(e.strip() for e in entries) and heading == "Unreleased":
        return text
    parts = re.split(r"^(?=## )", text, flags=re.MULTILINE)
    index = next(
        (i for i, p in enumerate(parts) if re.match(r"^## Unreleased\s*$", p.split("\n")[0])), None
    )
    groups = {}
    if index is not None:
        add_groups(groups, parts[index].partition("\n")[2])
    for entry in entries:
        add_groups(groups, entry)
    section = "## %s\n\n%s\n" % (heading, format_groups(groups))
    if heading != "Unreleased":
        section = "## Unreleased\n\n" + section
    if index is not None:
        parts[index] = section
    else:
        first = next((i for i, p in enumerate(parts) if p.startswith("## ")), len(parts))
        parts.insert(first, section)
    return "".join(parts)


def read_entries(paths: list) -> list:
    entries = []
    for path in paths:
        with open(path, encoding="utf-8") as f:
            entries.append(f.read())
    return entries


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
    paths = entry_files(changelog)

    if "--collect" in sys.argv:
        if find_section(merge_entries(text, read_entries(paths)), "Unreleased", False).strip() == "":
            sys.exit("Nothing to record: Unreleased and changelog.d/ are empty")
        date = next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--date=")), None)
        date = date or datetime.date.today().isoformat()
        text = merge_entries(text, read_entries(paths), "%s (%s)" % (version, date))
        with open(changelog, "w", encoding="utf-8") as f:
            f.write(text)
        for path in paths:
            os.remove(path)
        return

    text = merge_entries(text, read_entries(paths))
    notes = unwrap(find_section(text, version, "--fallback-unreleased" in sys.argv))
    if notes:
        print(notes)


if __name__ == "__main__":
    main()
