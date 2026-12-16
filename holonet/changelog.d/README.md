# Changelog entries

Each PR with a user-visible change adds **one new file here** instead of editing [`../CHANGELOG.md`](../CHANGELOG.md),
so PRs worked on at the same time never change the same lines and never conflict.

- Name the file after the change, such as `avatar-shapes.md`. Any name ending in `.md` works; pick one no other open
  PR is likely to use.
- Write it the way the changelog reads: a `###` group heading (Calls, Room list, Profile, Desktop, …) and bullets in
  plain, friendly words. This text is what people see in the app's "What's new" window and on the release page.

    ```md
    ### Profile

    - Pick a shape for your profile picture: circle, square, diamond or hexagon.
    ```

- Lines under the same heading in different files end up under one heading.

Until a release is recorded, these files count as part of the changelog's "Unreleased" section everywhere it's read:
the release page (`holonet/scripts/release_notes.py`) and the "What's new" window bundled into the app
(`apps/web/src/holonet/changelogEntries.ts`). After a release is published, record it with

```sh
python3 -I holonet/scripts/release_notes.py holonet/CHANGELOG.md 2.<N>.0 --collect
```

which moves "Unreleased" and every file here into a `## 2.<N>.0 (date)` section and deletes the files. Commit that in
its own PR.
