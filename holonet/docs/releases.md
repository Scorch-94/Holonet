# Builds and releases

Builds and releases are done by [`.github/workflows/holonet-build.yml`](../../.github/workflows/holonet-build.yml)
("Holonet build"). [`holonet-release-notes.yml`](../../.github/workflows/holonet-release-notes.yml) only updates the notes
on releases that are already out.

## What the workflow does

| Job       | Runs on | Does                                                                                                                                                   |
| --------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `check`   | Ubuntu  | Type checks (web, shared components, desktop) and the Holonet unit tests                                                                               |
| `web`     | Ubuntu  | `pnpm install`, copies `holonet/config.json` in, builds `apps/web`, checks the soundboard script is in the Element Call page, uploads `holonet-webapp` |
| `windows` | Windows | Sets the version, packages the web app into Electron, builds the Squirrel installer with `holonet/build.json`, uploads `holonet-windows-x64`           |
| `release` | Ubuntu  | Only for a manual run on `holonet` with **Publish** ticked: creates the GitHub Release                                                                 |

Triggers:

- **Every push to `holonet`** builds and tests (artifacts kept 14 days). Changes only under `holonet/server/**` don't
  trigger a build.
- **Manual run** (Actions → Holonet build → Run workflow, branch `holonet`, tick "Publish this build as a GitHub
  Release") publishes a release. Same thing from the API:
    ```sh
    gh api -X POST repos/Scorch-94/Holonet/actions/workflows/holonet-build.yml/dispatches \
        -f ref=holonet -F 'inputs[publish_release]=true'
    ```
    A run takes about 10 minutes.

## Versions

- Version = **`2.<workflow run number>.0`**, set in CI (no version-bump commits). Tag `v2.N.0`. Run numbers only go
  up, so every build is newer than the last, which Squirrel needs to auto-update.
- 2.x started at run 14; earlier releases were `v1.12.36-holonet.N`. The Element version it's based on goes in the
  release notes.
- Because the number comes from the run, the next version isn't known until the run starts. Gaps (e.g. 2.33 → 2.38)
  are normal: pushes to `holonet` use up run numbers too.

## Release assets

- `Holonet-Setup-<version>.exe`: the installer for new installs. **Not code-signed**, so Windows SmartScreen shows a
  prompt ("More info → Run anyway").
- `RELEASES` and `holonet-desktop-<version>-full.nupkg`: what installed copies update from. Names must stay as built.
- `holonet-webapp-<version>.tar.gz`: the static web app, for hosting.

Installed copies check `https://github.com/Scorch-94/Holonet/releases/latest/download/` and update to the repo's
**latest** release. So:

- Never publish anything else as the repo's latest release (mark test/spinoff builds as pre-releases).
- Only the `holonet` branch can publish (enforced in the workflow).

## Release notes

The release page starts with what's new, then the standard install text ("Based on Element X… download
Holonet-Setup…"). What's new comes from the run's **Release notes** box (`release_notes` input) if filled in,
otherwise from [`holonet/CHANGELOG.md`](../CHANGELOG.md): the new version's section, or else "Unreleased". The same
text, bundled into the app at build time, is what the "What's new" window shows after an update (see
[features.md](features.md#desktop-updates)).

PRs don't edit the changelog: each adds its own file in [`holonet/changelog.d/`](../changelog.d/README.md), so PRs
open at the same time never conflict. Those files count as part of "Unreleased" for both the release page and the
app. Before releasing, check that "Unreleased" plus `changelog.d/` read well:
`python3 -I holonet/scripts/release_notes.py holonet/CHANGELOG.md next --fallback-unreleased`. After the release is
published, record it in a PR with
`python3 -I holonet/scripts/release_notes.py holonet/CHANGELOG.md 2.<N>.0 --collect`, which moves "Unreleased" and
the entry files into a `## 2.<N>.0 (date)` section and deletes the files. Run it on the commit the release was built
from (or check the result): an entry file merged after the build would otherwise be recorded under a release it isn't
in.

To fill in or fix the notes of a release that's already out, update its changelog section, merge, then run the
**Holonet release notes** workflow on `holonet` with the tag (or `all` for every Holonet release). It replaces only
the notes part of the page. Both workflows use `holonet/scripts/release_notes.py` to read the changelog.

```sh
gh api -X POST repos/Scorch-94/Holonet/actions/workflows/holonet-release-notes.yml/dispatches \
    -f ref=holonet -f 'inputs[tag]=all'
```

## Security review

Required before **every** release (owner's standing rule):

1. List every commit since the previous release tag: `git log v2.<prev>.0..origin/holonet`.
2. Check authorship on GitHub, not just `git log` (names can be faked): `gh api repos/Scorch-94/Holonet/pulls/<n>/commits`
   shows verified signatures. Expected authors: Claude (GitHub-verified signature), Scorch-94, tpz84. **Flag anything
   else.**
3. Read the diff for anything questionable: unexpected network calls, obfuscated code, access to credentials or tokens,
   new or changed dependencies (`package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `patches/`), changes to
   `.github/workflows/` or build scripts (`webpack.config.ts`, `apps/desktop` build config).
4. Report the findings to the owner and wait for the go-ahead before running the publish.

At the time of writing, everything up to
`205b616` (v2.38.0) was reviewed and clean.

## Hosting the web app

The `holonet-webapp-<version>.tar.gz` asset (or the `holonet-webapp` CI artifact) is a static site. Extract it into
a folder served by Caddy (or any web server). `config.json` is already inside. Serve it over HTTPS; Element Call
needs a secure context for the microphone.
