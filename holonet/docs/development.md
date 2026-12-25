# Development

Upstream's [AGENTS.md](../../AGENTS.md) and [CONTRIBUTING.md](../../CONTRIBUTING.md) cover the monorepo in general.
This page covers what is specific to Holonet or easy to trip over.

## Requirements

- Node 26 (`.node-version`; `engines` requires ≥ 22.18).
- **pnpm 12.18.0** (`devEngines.packageManager` in `package.json`). Older pnpm (10.x) reports the lockfile as broken.
  If your system pnpm is older: `npm i -g pnpm@12.18.0` or run it from a scratch dir with `npx pnpm@12.18.0`.

## Install and run

```sh
pnpm install --frozen-lockfile
cp holonet/config.json apps/web/config.json   # use Holonet's config, as CI does
cd apps/web && pnpm start                     # dev server on http://localhost:8080
```

`apps/web/config.json` is git-ignored; `holonet/config.json` is the source of truth.

Desktop (Windows installer) builds are normally left to CI; see `.github/workflows/holonet-build.yml` for the exact
steps (`asar-webapp`, then `pnpm run build -w squirrel` with `VARIANT_PATH=../../holonet/build.json`).

## Tests

CI runs exactly these (see the `check` job of `holonet-build.yml`); run them before opening a PR:

```sh
# Type checks
(cd apps/web && pnpm run lint:types)
(cd packages/shared-components && pnpm run lint:types)
(cd apps/desktop && pnpm run lint:types:src)

# Unit tests (web): first build what the tests import
pnpm exec nx run-many -t test:unit:prepare -p
pnpm vitest run apps/web/src/holonet apps/web/src/viewmodels/room-list/RoomListItemViewModel.test.ts

# Shared components (runs in a real browser; needs `pnpm exec playwright install chromium` once)
(cd packages/shared-components && pnpm exec vitest run --project unit src/room-list/VirtualizedRoomListView/RoomListItemWrapper)

# Desktop
(cd apps/desktop && pnpm exec vitest run src/holonet-update-feed.test.ts src/holonet-zoom.test.ts src/holonet-app-user-model-id.test.ts src/holonet-hotkeys.test.ts src/holonet-youtube.test.ts)
```

Other Holonet tests outside `apps/web/src/holonet/` that are worth running when touching those areas:

- `apps/web/src/components/views/rooms/RoomListPanel/HolonetStatusBar.test.tsx`, `HolonetSoundboardPanel.test.tsx`
- `apps/web/src/components/views/dialogs/HolonetCustomStatusDialog.test.tsx`
- `apps/web/src/slash-commands/sound.test.ts`
- `apps/web/src/components/views/settings/HolonetAvatarRotation.test.tsx`, `UserProfileSettings.test.tsx`
- `apps/web/src/components/views/settings/HolonetNotificationSound.test.tsx`, `apps/web/src/Notifier.test.ts`
- `apps/web/src/components/views/settings/HolonetPhonePushPause.test.tsx`, `HolonetCallHotkeys.test.tsx`
- `apps/web/src/components/structures/auth/Login.test.tsx`
- `apps/web/src/components/views/rooms/RoomHeader/RoomHeader.test.tsx`, `apps/web/src/hooks/useRoomCall.test.ts`
- `apps/web/src/components/views/avatars/PresenceBadge.test.tsx`, `MemberAvatar.test.tsx`
- `apps/web/src/stores/room-list-v3/` (`section.test.ts`, `SectionFilter.voice.test.ts`, `RoomListStoreV3.test.ts`)
- `apps/web/src/stores/right-panel/RightPanelStore.test.ts`, `apps/web/src/createRoom.test.ts`
- Sound clipper (Python): `cd holonet/server/sound-clipper && python3 -m unittest test_sound_clipper.py`
- Achievements bot (Node 22): `cd holonet/server/achievements-bot && npm ci && npm test`
- Release notes script (Python): `cd holonet/scripts && python3 -m unittest test_release_notes.py`

Upstream's full suites (`pnpm test:unit`, Playwright e2e) still exist but are not run by Holonet CI.

## Conventions

- Follow [architecture.md](architecture.md#design-principles-used-so-far): new logic in Holonet files, small
  `Holonet:`-commented hooks in upstream files, `cloud.trevors.holonet.*` event types, `holonet_*` config keys.
- Code style is upstream's (oxfmt, 4 spaces, 120 columns, named exports, TSDoc on exports). Format with
  `pnpm lint:fmt:fix`.
- New Holonet files use the "Holonet contributors" copyright header (see architecture.md), not Element's.
- User-facing text: plain, friendly English; explain _why_ something can't be done instead of hiding the button.
- One concern per commit; short imperative subject, no `feat:` prefixes.
- Every behaviour change gets a unit test.

## Workflow

1. Branch from `holonet`.
2. Make the change with tests; run the checks above.
3. Open a PR into `holonet`. Scorch-94 reviews and merges. (Upstream's AGENTS.md says agents should not open PRs;
   in this fork, Claude sessions open PRs on the owner's behalf, and the owner merges.)
4. Every push to `holonet` triggers a CI build (not a release). Releases are separate: see [releases.md](releases.md).
5. For a user-visible change, add a new file in [`holonet/changelog.d/`](../changelog.d/README.md) rather than editing
   `holonet/CHANGELOG.md`, so PRs open at the same time don't conflict.

## Gotchas

- **The root `.gitignore` hides `.env.*` and `package-lock.json`.** Use `git add -f` for things like
  `.env.example` under `holonet/server/`.
- **Element Call is patched.** After any `pnpm` change touching `@element-hq/element-call-*`, check
  `pnpm-workspace.yaml` `patchedDependencies` still match the installed version, or install fails.
- **The soundboard depends on the Element Call page being same-origin.** If Element Call is ever loaded from another
  origin (e.g. `element_call.url` set to a hosted instance), mute/deafen of others and the soundboard stop working.
- **`eslint-plugin-element-call` is a GitHub tarball dependency.** Networks that block GitHub codeload break
  `pnpm install`; without it oxlint can't load its config. Type checks and oxfmt still work.
- **Presence must be enabled on Synapse** or the member list groups and badges show everyone offline.
- **Real calls can be tested locally**, though CI doesn't: run Synapse (`pip install matrix-synapse`) with
  `matrix_rtc.transports` pointing at a small token service, `livekit-server --dev` (build it from the Go module), and a
  web build, then join from two Playwright browsers started with `--use-fake-device-for-media-stream`. Watch together
  and the music queue were tested this way, with a stand-in for YouTube's player.
- **Voice can't be tested end-to-end in CI** (no LiveKit). Mute/deafen and soundboard playback have only been tested
  by hand on real calls. For screenshots, a local Synapse (`pip install matrix-synapse`, shared-secret registration)
  plus a web build pointed at `http://localhost:8008` works; call participants can be faked with `call.member` state
  events.
- **Translations:** only `en_EN.json` gets Holonet strings; other languages fall back to English.
