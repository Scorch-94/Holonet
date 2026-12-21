# Holonet documentation

Holonet is the chat app for the trevors.cloud Matrix community. It is a fork of
[Element Web / Element Desktop](https://github.com/element-hq/element-web) with a Discord-style layout, drop-in voice
rooms, a soundboard and a few community-specific tweaks. It ships as a Windows desktop app (auto-updating from this
repo's GitHub Releases) and as a static web app.

These docs describe **what Holonet changes on top of Element and how it all fits together**. Anything not covered here
behaves like upstream Element; for that, see the upstream docs in [`docs/`](../../docs) and
[`AGENTS.md`](../../AGENTS.md).

> **For AI assistants:** read this file, then [architecture.md](architecture.md) and [status.md](status.md) before
> changing anything. The rules in "Ground rules" below are the owners' standing decisions; keep to them.

## Contents

| Doc                                          | What's in it                                                                                                        |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| [architecture.md](architecture.md)           | How the fork is laid out, every upstream file Holonet touches and why, naming conventions, merging upstream Element |
| [features.md](features.md)                   | Each Holonet feature: what users see, how it works, which files implement it                                        |
| [matrix-and-config.md](matrix-and-config.md) | Reference: custom Matrix event types, account data, config.json keys, slash commands, settings changed              |
| [development.md](development.md)             | Installing, running, testing, CI, and the quirks of this repo                                                       |
| [releases.md](releases.md)                   | How builds, versions, releases, auto-updates and the pre-release security review work                               |
| [servers.md](servers.md)                     | The server side: trevors.cloud Synapse, voice (LiveKit), the sound clipper, the test stack                          |
| [status.md](status.md)                       | What's released, what's merged but unreleased, open work and branches                                               |
| [wishlist.md](wishlist.md)                   | Feature ideas not yet built, each with its status (mirrors the owner's wishlist doc)                                |
| [../CHANGELOG.md](../CHANGELOG.md)           | Holonet's own changelog (the root `CHANGELOG.md` is Element's)                                                      |

## People

| Who        | GitHub                                    | Role                                                             |
| ---------- | ----------------------------------------- | ---------------------------------------------------------------- |
| Scorch     | [Scorch-94](https://github.com/Scorch-94) | Owner. Decides features, merges PRs, approves releases.          |
| TP (Teeps) | [tpz84](https://github.com/tpz84)         | Collaborator. Server admin on trevors.cloud, helps with hosting. |

Most code so far was written by Claude (Anthropic's coding agent) in branches named `claude/...`, opened as PRs into
`holonet` and merged by Scorch-94.

## Ground rules (owner decisions)

These were decided by the owner and apply to every build, prototype or spinoff:

1. **Matrix calls (Element Call) are always the default.** The call button starts a call straight away with no
   "Matrix or legacy?" prompt. Legacy calls (1:1 WebRTC / Jitsi) are only an opt-in in
   Settings → Voice & video ("Use legacy calls instead of Matrix calls", setting `enableLegacyCallsVoip`, default
   `false`). Keep this when merging upstream.
2. **Calls start with the microphone on and the camera off**, on desktop and mobile. This is done with pnpm patches to
   Element Call (see [features.md](features.md#calls)); re-apply them whenever Element Call is bumped.
3. **One shared soundboard for the whole server.** Everyone can add sounds; only the soundboard room's admins can
   remove or replace them.
4. **Sign-in is email/username + password only**, locked to `matrix.trevors.cloud`. New accounts are made on
   `https://signup.trevors.cloud`.
5. **Security review before every release.** Every commit since the previous release tag is reviewed: anything not
   authored by Claude, Scorch-94 or tpz84 is flagged, and so is anything suspicious (unexpected network calls,
   obfuscation, credential or token access, new or changed dependencies, CI/workflow or build-script changes). The
   owner gives the go-ahead before publishing. See [releases.md](releases.md#security-review).
6. **Holonet is the "latest release" of this repo.** Installed copies auto-update from it, so nothing else (test
   builds, spinoffs) may ever be published as the repo's latest release.
7. No Discord art, logos or names. The layout borrows generic patterns only, in Holonet's own colours.

## Where things live (quick map)

```
holonet/                     Holonet-only files
  config.json                The app's config.json (copied into the build by CI)
  build.json                 Desktop identity: app id, name, protocol (electron-builder variant)
  icon/holonet-icon.svg      Icon source
  CHANGELOG.md               Holonet changelog
  docs/                      These docs
  server/                    Server-side setup; not part of the app build
    matrixrtc/               Voice backend runbook (LiveKit + lk-jwt-service + Caddy)
    test-stack/              Throwaway TrueNAS test server for voice
    sound-clipper/           Small Python service that cuts YouTube clips for /sound add
apps/web/src/holonet/        Most Holonet logic (pure functions + tests)
apps/web/src/components/views/rooms/RoomListPanel/Holonet*.tsx   Status bar + soundboard panel
apps/web/src/slash-commands/{sound,voiceroom,callbanner}*        Holonet slash commands
apps/web/res/holonet/holonet-soundboard.js   Script injected into the Element Call page
apps/web/res/holonet/holonet-hologram.*      Hologram avatar style + script injected into the Element Call page
apps/web/res/css/holonet/    Holonet-only CSS
apps/desktop/src/holonet-update-feed.ts      GitHub Releases update feed for Squirrel
apps/desktop/src/holonet-zoom.ts             Ctrl + scroll zoom in the desktop app
.github/workflows/holonet-build.yml          Build + release workflow
.github/workflows/holonet-release-notes.yml  Fills in notes on published releases
patches/@element-hq__element-call-*.patch    Mic on / camera off, screen share switching patches
```
