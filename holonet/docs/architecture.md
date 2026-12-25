# Architecture: how Holonet sits on top of Element

## The fork

- Upstream: [element-hq/element-web](https://github.com/element-hq/element-web), a pnpm + nx monorepo containing
  Element Web (`apps/web`), Element Desktop (`apps/desktop`), shared components and modules. See the upstream
  [AGENTS.md](../../AGENTS.md) for how that monorepo works.
- Holonet forked from upstream at commit `86e9d6c` (Element **1.12.36**, 2026-11-17). Every Holonet commit since is on
  top of that. Upstream **1.12.38** (2026-12-17) was merged in on 2026-12-21.
- Default branch: **`holonet`**. All Holonet work lands there through pull requests. `develop` is upstream's branch
  and is not used for Holonet.
- The obsolete `holocord` branch held a Discord-style test spinoff ("Holocord"). Its layout became the main Holonet app
  in PR 9; the branch is no longer built or released. Don't base work on it.

## Design principles used so far

1. **Keep upstream edits small.** Logic goes into new Holonet files (`apps/web/src/holonet/`, `Holonet*.tsx`
   components, `apps/web/res/css/holonet/`), and upstream files get a few lines that call into them. That keeps
   merges from upstream Element manageable.
2. **Mark every upstream edit with a `Holonet:` comment**, so `grep -rn "Holonet:" apps packages` finds them all.
3. **Shared state lives in Matrix**, not in the app: voice rooms, call banners and soundboard sounds are room state
   events; favourites and the Help section bookkeeping are account data. Every member and device sees the same thing,
   and other Matrix clients ignore what they don't understand.
4. **Namespaced identifiers.** Custom event types are `cloud.trevors.holonet.*`. Config keys are `holonet_*`.
   Translation keys are `holonet_*` or `slash_command|holonet_*`. CSS classes are `mx_Holonet*`.
5. **Config over code.** Server-specific values (homeserver, Help rooms, signup URL, soundboard room, sound clipper URL)
   are in `holonet/config.json`, not hard-coded.
6. **Pure functions + tests.** Most files in `apps/web/src/holonet/` are small, framework-free helpers with a co-located
   `*.test.ts`.

New Holonet files use this header (not Element's):

```
/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/
```

## Holonet-only files

| Path                                                                                             | Purpose                                                                                                   |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `holonet/config.json`                                                                            | The shipped `config.json`: homeserver, theme, Help rooms, branding, update URL, Holonet keys              |
| `holonet/build.json`                                                                             | electron-builder variant: app id `cloud.trevors.holonet`, product name, `holonet://` protocol             |
| `holonet/icon/holonet-icon.svg`                                                                  | Icon source (PNG/ICO renders live in `apps/web/res/vector-icons/` and `apps/desktop/build/`)              |
| `holonet/server/**`                                                                              | Server setup. Ignored by the build workflow. See [servers.md](servers.md)                                 |
| `apps/web/src/holonet/HelpSectionSeeder.ts`                                                      | Creates the Help section in each member's room list                                                       |
| `apps/web/src/holonet/UpdatePrompt.tsx`, `updatePrompt.ts`                                       | Floating "Update ready" box (desktop)                                                                     |
| `apps/web/src/holonet/whatsNew.ts`, `WhatsNewDialog.tsx`, `showWhatsNew.ts`                      | "What's new" window after an update, from the bundled `holonet/CHANGELOG.md`                              |
| `apps/web/src/holonet/changelogEntries.ts`, `readChangelog.ts`                                   | Folds `holonet/changelog.d/` entry files into the changelog at build time                                 |
| `apps/web/src/holonet/callBanner.ts`                                                             | Call banner state event: read, set, clear                                                                 |
| `apps/web/src/holonet/roomDescription.ts`                                                        | Room description (or topic) shown in the bar beside a hovered room; reads and saves it                    |
| `apps/web/src/holonet/callParticipants.ts`                                                       | Lists people in a room's call for the room list                                                           |
| `apps/web/src/holonet/voiceRooms.ts`                                                             | Voice room marker: `isVoiceRoom`, `setVoiceRoom`                                                          |
| `apps/web/src/holonet/roomOrder.ts`, `ManualRoomSorter.ts`                                       | Custom room order: account data, moving a room, the "Custom order" sorter                                 |
| `apps/web/src/holonet/memberGroups.ts`                                                           | Splits the member list into Online / Away / Offline                                                       |
| `apps/web/src/holonet/voiceControls.ts`                                                          | Mute / deafen state shared by the status bar and calls                                                    |
| `apps/web/src/holonet/callHotkeys.ts`, `callHotkey.ts`, `.../settings/HolonetCallHotkeys.tsx`    | Push-to-talk, mute and deafen keys: settings and what they do in a call                                   |
| `apps/web/src/holonet/callDock.ts`, `.../right_panel/HolonetCallDock*.tsx`                       | Where the call window docks in the right sidebar, and its compact/expanded view                           |
| `apps/web/src/holonet/sounds.ts`                                                                 | Soundboard sounds: list, add (link, file, YouTube), remove, play, permissions                             |
| `apps/web/src/holonet/soundboardRoom.ts`                                                         | Finds, joins or creates the shared soundboard room                                                        |
| `apps/web/src/holonet/soundFavourites.ts`                                                        | Starred sounds in account data                                                                            |
| `apps/web/src/holonet/injectSoundboard.ts`                                                       | Build-time helper: adds the soundboard script to Element Call's `index.html`                              |
| `apps/web/res/holonet/holonet-soundboard.js`                                                     | Runs inside the Element Call page; mixes sounds into the mic track                                        |
| `apps/web/src/holonet/injectHologram.ts`                                                         | Build-time helper: links the hologram style and script into Element Call's `index.html`                   |
| `apps/web/res/holonet/holonet-hologram.{css,js}`                                                 | Runs inside the Element Call page; projector and hologram look for camera-off avatars                     |
| `apps/web/src/holonet/callReactions.ts`                                                          | Sound emojis: pictures on sounds, the bridge for the call page, showing other people's                    |
| `apps/web/src/holonet/injectCallReactions.ts`                                                    | Build-time helper: links the sound emoji style and script into Element Call's `index.html`                |
| `apps/web/res/holonet/holonet-call-reactions.{css,js}`                                           | Runs inside the Element Call page; sound emojis, and keeps the reaction button in narrow calls            |
| `apps/web/src/holonet/watchTogether.ts`, `watchTogetherBridge.ts`                                | Shared YouTube videos in calls: the rules and votes; sending, receiving, and the bridge for the call page |
| `apps/web/src/holonet/musicQueue.ts`                                                             | The music queue in calls: the rules, skip votes, waiting for a video, song names from YouTube             |
| `apps/web/src/holonet/injectWatchTogether.ts`                                                    | Build-time helper: links the shared YouTube player into Element Call's `index.html`                       |
| `apps/web/res/holonet/holonet-watch.{css,js}`                                                    | Runs inside the Element Call page; the "Videos and music" window, both players, their controls and votes  |
| `apps/web/src/holonet/hologramColours.ts`                                                        | Hologram colours: the palette, reading/saving the profile field, the bridge for the call page             |
| `apps/web/src/holonet/notificationSounds.ts`, `.../settings/HolonetNotificationSound.tsx`        | Notification sound picker: bundled sounds, your own file, account data                                    |
| `apps/web/src/holonet/phonePushPause.ts`, `.../HolonetPhonePushPause.tsx`                        | Pauses phone pushers while the desktop app is used                                                        |
| `holonet/scripts/make_notification_sounds.py`                                                    | Makes the bundled notification sounds in `apps/web/res/media/holonet/`                                    |
| `apps/web/src/holonet/avatarStyle.ts`                                                            | Profile picture shape and framing: profile field, page stylesheet, bridge for the call page               |
| `apps/web/src/components/views/rooms/RoomListPanel/HolonetStatusBar.tsx`                         | Bottom-left bar: presence, voice connected, hologram colour, mute, deafen, disconnect, soundboard         |
| `apps/web/src/components/views/dialogs/HolonetCustomStatusDialog.tsx`                            | Window for writing a custom status (message and emoji)                                                    |
| `apps/web/src/components/views/rooms/RoomListPanel/HolonetSoundboardPanel.tsx`                   | The soundboard panel                                                                                      |
| `apps/web/src/components/views/rooms/RoomListPanel/HolonetSoundboardIcon.tsx`                    | Custom mixing-desk icon                                                                                   |
| `apps/web/src/components/views/avatars/PresenceBadge.tsx`                                        | Presence badge drawn on avatar corners                                                                    |
| `apps/web/src/slash-commands/sound.tsx`, `voiceroom.ts`, `callbanner.ts`, `watch.ts`, `music.ts` | `/sound`, `/voiceroom`, `/callbanner`, `/watch`, `/music`                                                 |
| `apps/web/res/css/holonet/*.pcss`                                                                | Timeline and update-prompt CSS                                                                            |
| `packages/shared-components/src/room-list/VirtualizedRoomListView/CallParticipantsView/`         | View for call participants (and banner) under a room                                                      |
| `apps/desktop/src/holonet-update-feed.ts`                                                        | Turns `update_base_url` into a Squirrel feed URL for GitHub Releases                                      |
| `apps/desktop/src/holonet-zoom.ts`                                                               | Ctrl + scroll zoom; saves the zoom level between restarts                                                 |
| `apps/desktop/src/holonet-hotkeys.ts`                                                            | Reads the chosen call hotkeys while another app is in front (Windows)                                     |
| `apps/desktop/src/holonet-youtube.ts`                                                            | Tells YouTube which app its embedded player is in, or it refuses to play                                  |
| `apps/desktop/src/holonet-app-user-model-id.ts`                                                  | Squirrel taskbar ID; updates old taskbar pins to it so the window opens on them                           |
| `.github/workflows/holonet-build.yml`                                                            | Build, test and release workflow                                                                          |
| `.github/workflows/holonet-release-notes.yml`                                                    | Fills in notes on published releases from the changelog                                                   |
| `holonet/scripts/release_notes.py`                                                               | Reads a version's changelog section (with `changelog.d/`); `--collect` records a release                  |
| `patches/@element-hq__element-call-{component,embedded}.patch`                                   | Element Call patches: camera off on join, mic fix, screen share switching, docked call fixes              |

## Upstream files Holonet changes

Run `git diff 86e9d6c HEAD --stat -- apps packages` for the current list. As of December 2026:

| File                                                                                               | Change                                                                                                                                           |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/web/src/IConfigOptions.ts`                                                                   | Adds the `holonet_*` config keys (typed, documented)                                                                                             |
| `apps/web/src/settings/Settings.tsx`                                                               | `enableLegacyCallsVoip`, `showAvatarChanges`, `showJoinLeaves` default `false`; `useCompactLayout` from config; `Holonet.*` call hotkey settings |
| `apps/web/src/slash-commands/SlashCommands.tsx`                                                    | Registers `/callbanner`, `/voiceroom`, `/sound`, `/watch`, `/music`                                                                              |
| `apps/web/src/components/structures/MatrixChat.tsx`                                                | Starts Help seeder, achievements, avatar rotation/style, phone push pause, call hotkeys, What's new on sync; mounts `UpdatePrompt`               |
| `apps/web/src/components/views/settings/UserProfileSettings.tsx`                                   | Shows `HolonetAvatarShape`, `HolonetAvatarRotation`, `HolonetHologramColour` under the picture                                                   |
| `apps/web/src/Notifier.ts`                                                                         | Plays the notification sound picked in settings when the room has none of its own                                                                |
| `apps/web/src/components/views/settings/tabs/user/NotificationUserSettingsTab.tsx`                 | Shows `HolonetNotificationSound`, `HolonetPhonePushPause`                                                                                        |
| `apps/web/src/toasts/UpdateToast.tsx`                                                              | Desktop "update downloaded" now shows the floating prompt instead of a toast                                                                     |
| `apps/web/src/components/views/settings/tabs/user/VoiceUserSettingsTab.tsx`                        | Shows `HolonetCallHotkeys`                                                                                                                       |
| `apps/web/src/components/structures/auth/Login.tsx`, `views/auth/PasswordLogin.tsx`                | One-step sign-in, signup URL                                                                                                                     |
| `apps/web/src/hooks/room/useRoomCall.ts`                                                           | Call buttons start a call immediately, Matrix calls first; shift-click opens the lobby                                                           |
| `apps/web/src/components/views/rooms/RoomHeader/RoomHeader.tsx`                                    | No call-type picker; expand/collapse icons; phone icon on Join                                                                                   |
| `apps/web/src/models/Call.ts`                                                                      | Tracks Element Call's mic state; `setMicrophoneEnabled` for the status bar                                                                       |
| `apps/web/src/components/views/room_settings/RoomProfileSettings.tsx`                              | Room Description field under the topic                                                                                                           |
| `apps/web/src/createRoom.ts`                                                                       | New rooms let everyone (PL 0) send `cloud.trevors.holonet.sound`                                                                                 |
| `apps/web/src/theme.ts`                                                                            | Custom themes can set `holonet_style`; `setTheme` marks the body with it                                                                         |
| `apps/web/src/stores/right-panel/RightPanelStore.ts`                                               | Rooms open with the member list showing                                                                                                          |
| `apps/web/src/viewmodels/structures/auto-collapse/behaviours/behaviours.ts`                        | Room list no longer collapses when a call starts                                                                                                 |
| `apps/web/src/stores/room-list-v3/section.ts`, `skip-list/filters/SectionFilter.ts`                | Adds the Voice rooms section (`holonet.voice`)                                                                                                   |
| `apps/web/src/stores/room-list-v3/RoomListStoreV3.ts`, `skip-list/sorters/index.ts`                | "Custom order" sort (`SortingAlgorithm.Manual`) and `moveRoom`; `PosthogTrackers.ts` leaves it out                                               |
| `apps/web/src/viewmodels/room-list/RoomListViewModel.ts`, `RoomListHeaderViewModel.ts`             | `moveRoom`; a dragged room's section stays open; the sort menu follows the setting                                                               |
| `packages/shared-components/.../VirtualizedRoomListView`, `RoomListHeaderView/menu`                | Rooms are drop targets for rooms of their section, with a line; "Custom order" in the sort menu                                                  |
| `apps/web/src/viewmodels/room-list/RoomListItemViewModel.ts` (+ section header / list VMs)         | Call participants and banner under rooms; room description; voice room click / double-click join a call                                          |
| `apps/web/src/components/viewmodels/memberlist/MemberListViewModel.ts`, `views/rooms/MemberList/*` | Presence-grouped member list with headings, custom status under the name                                                                         |
| `apps/web/src/components/views/avatars/MemberAvatar.tsx`                                           | `animated` prop: loads the original image so GIF avatars play                                                                                    |
| `apps/web/src/components/views/avatars/BaseAvatar.tsx`                                             | Marks people's avatars with `data-holonet-user` for shapes and framing                                                                           |
| `.../right_panel/user_info/UserInfoHeaderView.tsx`, `.../EventTile/EventTileAvatarAdapter.tsx`     | Use `animated` avatars                                                                                                                           |
| `.../avatars/DecoratedRoomAvatarView.tsx`, `.../MemberList/tiles/common/PresenceIconView.tsx`      | Use `PresenceBadge`                                                                                                                              |
| `apps/web/src/components/views/rooms/RoomListPanel/RoomListPanel.tsx`                              | Mounts `HolonetStatusBar`                                                                                                                        |
| `apps/web/src/Presence.ts`                                                                         | Sends the status picked in the status bar instead of the activity-based presence                                                                 |
| `apps/web/src/components/structures/PipContainer.tsx`                                              | Renders the call (and the compact/expanded button) into the sidebar's dock slot instead of the floating window                                   |
| `apps/web/src/components/structures/RightPanel.tsx`                                                | Renders `HolonetCallDockSlot` above the panel's card and wraps the card in `HolonetCallDockCard`                                                 |
| `apps/web/src/components/structures/RoomView.tsx`                                                  | Shows a call-only sidebar when the right panel is closed and a call needs docking                                                                |
| `apps/web/webpack.config.ts`                                                                       | Injects the soundboard, hologram, sound emoji and shared YouTube player files into the bundled Element Call page                                 |
| `apps/web/webpack.config.ts`, `vitest.config.ts`                                                   | Define `__HOLONET_CHANGELOG__` (changelog with `changelog.d/`) for "What's new"                                                                  |
| `apps/web/res/css/**`                                                                              | Holonet layout styles (room list, member list, presence)                                                                                         |
| `apps/web/src/i18n/strings/en_EN.json`                                                             | Holonet strings (English only)                                                                                                                   |
| `apps/desktop/src/media-auth.ts`                                                                   | Calls `withYouTubeReferer` (Electron keeps only one listener for request headers)                                                                |
| `apps/desktop/src/updater.ts`                                                                      | Uses `getWindowsFeedUrl`                                                                                                                         |
| `apps/desktop/src/preload.cts`, `apps/web/src/@types/global.d.ts`, `apps/desktop/package.json`     | `holonetHotkeys` IPC channel; koffi dependency                                                                                                   |
| `apps/desktop/src/electron-main.ts`, `store.ts`                                                    | Calls `setupHolonetZoom`, `setupHolonetHotkeys`, `getHolonetAppUserModelId`, `setupHolonetTaskbarPins`; adds the `holonetZoomLevel` store key    |
| `apps/desktop/build/icon.*`, `apps/web/res/vector-icons/*`                                         | Holonet icons                                                                                                                                    |
| `packages/shared-components/.../RoomListItemView`, `RoomListItemWrapper`                           | Renders `CallParticipantsView`; room description bar (`HolonetRoomDescriptionTooltip`) and start call phone on hover; no full-name tooltip       |
| `pnpm-workspace.yaml`                                                                              | Registers the Element Call patches                                                                                                               |

## How the web app and desktop app relate

- **Web app** (`apps/web`): built with webpack. CI copies `holonet/config.json` to `apps/web/config.json` first. The
  output (`apps/web/webapp`) is a static site that can be served from any web server (Caddy on the Mac Studio is the
  plan).
- **Desktop app** (`apps/desktop`): Electron wrapper. CI puts the built web app plus `holonet/config.json` into it
  (`asar-webapp`) and builds a Squirrel.Windows installer with `VARIANT_PATH=holonet/build.json`, which gives it the
  Holonet app id/name so it installs separately from Element. Only Windows x64 is built.
- **Element Call** is bundled (`@element-hq/element-call-embedded`) and served from `webapp/widgets/element-call/`.
  Holonet's soundboard script is added to that page at build time, and it runs same-origin with Holonet, which is
  what lets the status bar mute/deafen the call and the soundboard push audio into it.

## Merging upstream Element

Last done for Element 1.12.38 (2026-12-21). Next time:

1. Merge an upstream release tag into a branch off `holonet`, never the other way round.
2. Expect conflicts in the files listed above. Search for `Holonet:` comments to find each edit and re-apply its intent.
3. Re-check the ground rules in [README.md](README.md#ground-rules-owner-decisions): Matrix calls default, no call-type
   prompt, legacy calls opt-in.
4. If `@element-hq/element-call-*` changes version, the patches in `patches/` and the version pins in
   `pnpm-workspace.yaml` must be redone (check `calculateInitialMuteState` in Element Call's
   `src/state/initialMuteState.ts`, and the `SpotlightTile` arrows in `src/tile/SpotlightTile.tsx`, which
   `apps/web/src/holonet/screenShareSwitching.test.ts` checks for). Also confirm the soundboard script still lands in
   the Element Call `index.html`; the build workflow checks this.
5. Run the Holonet tests (see [development.md](development.md)) and the type checks.
6. Leave the root `CHANGELOG.md` and the upstream parts of `README.md` as upstream has them; record the merge in
   [`holonet/CHANGELOG.md`](../CHANGELOG.md).
