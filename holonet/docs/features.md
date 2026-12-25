# Holonet features

Each section: what members see, how it works, and where the code is. Event types and config keys are collected in
[matrix-and-config.md](matrix-and-config.md). Release versions are in [../CHANGELOG.md](../CHANGELOG.md).

## Branding and identity

- Name "Holonet", purple "Holonet Dark" custom theme (default), Holonet logo on sign-in/home, icons for web and desktop.
- Signup guide and Help Desk links replace element.io links. Labs settings hidden; guests disabled; custom homeserver
  URLs disabled.
- Desktop identity comes from `holonet/build.json` (app id `cloud.trevors.holonet`, `holonet://` links), so it
  installs alongside Element without clashing.
- Files: `holonet/config.json`, `holonet/build.json`, `apps/web/res/vector-icons/`, `apps/desktop/build/icon.*`.

## Themes

- **Holonet Dark** is the default. Members can switch to **Holonet Kyber** (Star Wars: deep space, purple kyber glow,
  a lightsaber blade on the open room) or **Holonet Empire** (Imperial: black panels, gunmetal hull-plate lines, square corners,
  Imperial red) or **Holonet Broadcast** (cyan and sky-blue hologram
  lines on black: broadcast grid, test-pattern rings, HUD corner brackets) or **Holonet Titanic** (midnight navy and
  brass: the lit ship and an iceberg on a starry sea behind the chat, porthole rings, a riveted header rail) or **Holonet Spellbook** (trading card game: warm
  black, gold card frames, a ring of five coloured gems behind the chat) or **Holonet Sanctum** (an old stone hall by lantern light: bronze trim,
  woven cloth behind the room list, columns leading to a lit archway behind the chat) from Quick settings → Theme, or Settings → Appearance. Element's Light and Dark stay available.
- Themes are Element custom themes in `setting_defaults.custom_themes`. A theme can also set `holonet_style`; the
  app then puts `data-holonet-theme="<style>"` on `<body>` and the matching rules in `_HolonetThemes.pcss` add what a
  colour list can't (star fields, glows, header type). Only styles listed in `HOLONET_THEME_STYLES` are applied.
- Each style also sets a display font for headings, room names and usernames (Kyber: Orbitron, Empire: Audiowide, Broadcast:
  Oxanium, Titanic and Spellbook: Cinzel, Sanctum: Marcellus);
  message text keeps Inter. The fonts are bundled in `apps/web/res/fonts/Holonet/` (SIL Open Font License, licence
  files alongside, from @fontsource 5.3.1) so nothing is fetched from the web.
- Titanic's CSS is in its own file, `_HolonetThemeTitanic.pcss`, imported next to the shared one.
- Titanic's pictures are our own drawings in `apps/web/res/img/holonet/` (`titanic-ship.svg`, `titanic-sea.svg`).
- Spellbook's CSS is in its own file too, `_HolonetThemeSpellbook.pcss`; its gem ring is our own drawing
  (`spellbook-ring.svg`). It also recolours usernames and default avatars, by setting `--cpd-color-text-decorative-1`
  to `-6` and `--cpd-color-bg-decorative-1` to `-6` in its `compound` section, as does Sanctum. The other themes keep Compound's
  colours there.
- Sanctum's CSS is in `_HolonetThemeSanctum.pcss`; the hall and the cloth pattern are our own drawings
  (`sanctum-hall.svg`, `sanctum-weave.svg`).
- To add a theme: add an entry to `custom_themes` in `holonet/config.json`; for extra CSS, add its style name to
  `HOLONET_THEME_STYLES` and a `body[data-holonet-theme="<style>"]` block to the CSS file or a new
  `_HolonetTheme<Style>.pcss` next to it.
- Files: `holonet/config.json`, `apps/web/src/holonet/themeStyle.ts`, `apps/web/src/theme.ts` (one call in
  `setTheme`), `apps/web/res/css/holonet/_HolonetThemes.pcss`, `apps/web/res/fonts/Holonet/`.

## Sign-in

- One-step sign-in: the page asks only for **Email or username** and a password. No homeserver box, no "Edit" link,
  no "Sign in with" dropdown. Anything with an `@` in the middle is sent as an email address, anything else as a
  username on `matrix.trevors.cloud`.
- "Create account" opens `https://signup.trevors.cloud` instead of the homeserver's own registration.
- Config: `holonet_simple_login: true`, `holonet_signup_url`.
- Files: `apps/web/src/components/structures/auth/Login.tsx`, `apps/web/src/components/views/auth/PasswordLogin.tsx`
  (tests in `Login.test.tsx`).

## Layout (formerly "Holocord")

A Discord-style layout, first built as a separate test app called Holocord and made the main Holonet layout in PR 9.

- **Member list on the right, open by default** in every room (not spaces). Members are grouped under **Online**,
  **Away** and **Offline** headings with counts; busy (do not disturb) counts as online. If the server doesn't share
  presence, everyone is under one **Members** heading. Invited people keep their own group.
    - `apps/web/src/holonet/memberGroups.ts`, `MemberListViewModel.ts`, `MemberList/MemberListHeadingView.tsx`,
      `RightPanelStore.ts`.
- **Voice rooms section** in the room list, after the text rooms. See [Voice rooms](#voice-rooms).
- **Status bar** at the bottom-left of the room list. See [Status bar](#status-bar-mute-deafen).
- **Compact message layout** on by default (`setting_defaults.useCompactLayout: true`; upstream only allowed that per
  device, Holonet made it configurable). Timeline tweaks in `apps/web/res/css/holonet/_HolonetTimeline.pcss`.
- **Profile picture changes hidden** from the timeline by default ("aveo set a profile picture"); name changes
  still show. Members can turn them back on in Settings > Preferences ("Show profile picture changes").
  Default set in `settings/Settings.tsx` (`showAvatarChanges: false`).
- **Join and leave messages hidden** from the timeline by default ("aveo joined the room", "aveo left the room");
  invites, removals and bans still show. Members can turn them back on in Settings > Preferences ("Show join/leave
  messages"), or per room in its settings. Default set in `settings/Settings.tsx` (`showJoinLeaves: false`).
- Spaces stay in Element's left icon rail. Settings are reached from the gear in the space bar.

## Presence badges

- Avatars get a small badge in the lower-right corner: green dot = online, amber moon = away, red dot with a bar =
  busy, grey ring = offline. Shown in the member list, on DM avatars in the room list and in the DM room header.
- Only meaningful if Synapse has `presence: enabled: true`.
- Files: `apps/web/src/components/views/avatars/PresenceBadge.tsx` (+ `.pcss`), used by `DecoratedRoomAvatarView.tsx`
  and `PresenceIconView.tsx`.
- **Set status:** clicking your avatar and name in the status bar opens a picker: Online (automatic: online while
  active, away after 3 idle minutes), Away, Do not disturb and Invisible (shows you as offline). The pick is saved in
  account data (`cloud.trevors.holonet.presence`) so all your devices agree, and `Presence.ts` sends it instead of the
  activity-based presence. Do not disturb is MSC3026's busy presence and only appears when Synapse has
  `experimental_features: msc3026_enabled: true`; it is a status only and doesn't silence notifications.
  The same menu has **Edit profile**, which opens Settings → Account (name, picture, shape, rotating pictures,
  hologram colour).
  Files: `apps/web/src/holonet/presenceChoice.ts`, `HolonetPresenceMenu.tsx`.
- **Custom status:** the same menu has **Custom status**, a window to write a short message (up to 30 characters) with
  an emoji, such as "⚔️ raiding until 9". It stays until you clear it. In the status bar it takes the place of the
  presence text (the badge still shows the presence); in the member list it's a line under the name. Element's own
  spots also show it: the profile panel and DM header (in full), and names in the timeline and DMs in the room list
  (emoji only, the text on hover).
  It is Element's user status (MSC4426, setting `feature_user_status`), so other Element clients can read it, and an
  automatic "🎧 On a call" shows in the same places while you're in a call and have no custom one. Everything about it
  is hidden until Synapse sends profile changes to other people; see [servers.md](servers.md).
  Files: `apps/web/src/holonet/customStatus.ts`, `HolonetCustomStatusDialog.tsx`, `RoomMemberTileView.tsx`.

## Animated (GIF) avatars

- GIF avatars play in the full profile panel and next to messages in the timeline. Elsewhere they stay as still
  thumbnails (cheaper).
- How: `MemberAvatar` has an `animated` prop that loads the original upload instead of a server thumbnail (thumbnails
  are a still first frame), falling back to the thumbnail if that fails.
- Files: `MemberAvatar.tsx`, `UserInfoHeaderView.tsx`, `EventTileAvatarAdapter.tsx`.

## Profile picture shape and framing

- Settings > Account has a "Profile picture shape" block under the profile picture: circle (the default), square,
  diamond or hexagon (pointy top and bottom, like the logo). "Adjust how your picture sits in the shape" opens a
  dialog where you drag the picture and zoom it (1x to 3x). Each rotating picture has its own framing: click it in
  the rotating pictures list.
- Both are saved in one custom profile field, `cloud.trevors.holonet.avatar_style`, so everyone sees them. Framing is
  keyed by the picture's `server/media id`; framing of pictures you no longer use is dropped when you save.
- How it reaches every avatar: `startAvatarStyles` (started from `MatrixChat.tsx`) watches the page for avatars of
  people (BaseAvatar marks them with `data-holonet-user`; Compound avatars in the shared components are labelled with
  the user ID), looks up each person's style once (cached 10 minutes) and writes one `<style>` with a rule per person
  and per framed picture (matched on the image URL). Values from profiles are checked: only the four shape ids and
  clamped numbers end up in CSS.
- Calls: the Element Call page asks `window.parent.holonetAvatarStyles.cssFor(userId)` from `holonet-hologram.js`, at
  the same times it asks for hologram colours. There the framing is that of the person's current profile picture.
- Needs custom profile fields on the server, like hologram colours; without them everyone stays a circle.
- Files: `apps/web/src/holonet/avatarStyle.ts`, `components/views/settings/HolonetAvatarShape.tsx`,
  `components/views/dialogs/HolonetAvatarFramingDialog.tsx`, `res/css/holonet/_HolonetAvatarShape.pcss`.

## Rotating profile pictures

- Settings > Account has a "Rotating profile pictures" block under the profile picture: add up to 20 pictures, pick
  every 15 minutes, 30 minutes or hour, and turn it on (needs at least 2). Turning it on shows the first picture
  straight away; after that the next one comes up each interval, in order, looping round.
- The pictures and schedule are kept in account data `cloud.trevors.holonet.avatar_rotation`, so they follow you
  between devices. Any running copy of Holonet checks once a minute and, when the next picture is due, saves the new
  position first and then sets the avatar, so two open devices don't both change it. Nothing changes while all your
  copies of Holonet are closed: it picks up again when you next open one.
- Avatar-change messages in the timeline are hidden by default (see Timeline), so rotation doesn't spam rooms.
- Files: `apps/web/src/holonet/avatarRotation.ts` (started from `MatrixChat.tsx` after the first sync),
  `components/views/settings/HolonetAvatarRotation.tsx` (shown by `UserProfileSettings.tsx`),
  `res/css/holonet/_HolonetAvatarRotation.pcss`.

## Help section

- On first start every member gets a **Help** section at the top of their room list containing the configured Help
  rooms (FAQ, Holonet help, Empire support). Each room is added the first time the member is found in it.
- Members can collapse it, move rooms out, or delete it; those choices are remembered and never undone, via account
  data `cloud.trevors.holonet.help_section`. Rooms the member already put in another section stay there.
- Config: `holonet_help_section: { name, rooms[] }` (room ids or aliases).
- Files: `apps/web/src/holonet/HelpSectionSeeder.ts`, started from `MatrixChat.tsx` after the first sync.

## Calls

Calls use **Element Call (MatrixRTC)** with the LiveKit backend described in [servers.md](servers.md).

- **Matrix calls by default, no prompt.** The voice/video buttons in the room header start a call straight away with
  the preferred type. Matrix calls come first unless the member turns on legacy calls in Settings → Voice & video
  (`enableLegacyCallsVoip`, default `false` in Holonet, `true` upstream). Files: `hooks/room/useRoomCall.ts`,
  `RoomHeader.tsx`, `settings/Settings.tsx`.
- **One-click join.** Call buttons and the Join button skip Element Call's lobby. **Shift-click** opens the lobby to
  pick devices first. Video rooms still show the lobby.
- **Join button shows a phone icon** for an ongoing call, whatever kind of session it is.
- **Join from the room list.** A room with a call going on shows a phone in the room list. Clicking it ("Join call"
  on hover) joins the call straight away without the lobby, and the phone stays visible while hovering the row.
  The phone slowly pulses while the call is going on, unless the system asks for reduced motion.
  Files: `RoomListItemContent.tsx` (view, `onJoinCall` action), `RoomListItemViewModel.ts`.
- **Call button on hover.** Hovering a room without a call (or reaching it with the keyboard) shows a phone in the
  same spot, last in the row. Clicking it ("Start call") does the same as double-clicking the room, below. It is greyed
  out, with the reason on hover, while you're in a call in another room or aren't allowed to start calls there, and
  absent on invites. Files: `holonet/roomListCall.ts` (`getStartCallState`), `RoomListItemViewModel.ts`
  (`onShowHoverMenu`), `RoomListItemContent.tsx`.
- **Double-click to call.** Double-clicking a room in the room list, or a person under People, joins the call going on
  there or starts one, with the microphone only and no lobby, docked beside the chat (like clicking a voice room).
  It follows the header's rules: Matrix calls, unless legacy calls are turned on (then a DM gets a legacy voice call);
  nothing happens while you're already in a call in another room, or when you aren't allowed to start a call there.
  Double-clicks on the buttons inside the row (menus, Join call, Start call) don't count. Files: `holonet/roomListCall.ts`,
  `RoomListItemViewModel.ts` (`onStartCall`), `RoomListItemView.tsx` (`onDoubleClick`).
- **Calls are always shown with a phone, never a camera:** the call indicator on rooms in the room list, the call
  tiles in the timeline (ongoing, ended and declined), the incoming call toast and the "call in progress" summary.
  Video rooms are still marked as video rooms where Element shows the room type.
- **Start-call button shows a phone icon** too, and with Matrix calls there is only one call button (the voice call
  button would do the same thing, since calls start with the camera off). With legacy calls turned on, the separate
  voice and video buttons come back with their usual icons.
- Maximise/minimise call uses expand/collapse arrows instead of a camera icon.
- **Mic on, camera off on join**, always. Element Call has no option for this, so `calculateInitialMuteState` is
  patched in both `@element-hq/element-call-embedded` and `@element-hq/element-call-component` (pinned to **0.30.2** in
  `pnpm-workspace.yaml`, patches in `patches/`). Redo the patches when bumping Element Call.
- **Mic stays on when the device list blips.** Element Call 0.28 turned the mic off when the list of microphones was
  briefly empty (common right at call start). Holonet patched in the fix from Element Call 0.29; since the Element
  1.12.38 merge (Element Call 0.30.2) it comes from upstream and is no longer patched.
- **Switching between screen shares works every time.** With several screen shares, Element Call shows one at a time
  with back and next arrows (`SpotlightTile`). Upstream (still in 0.30) only moved on once the browser had re-snapped
  the carousel and reported which share was in view, and read that report from the first entry of a batch, which can be
  out of date. A click made before that, such as a quick second click or any click while the call kept the page busy,
  did nothing. The same patches make each arrow scroll straight to its share, count on from the share a click is
  already heading to, and read the newest entry for each share. Redo this when bumping Element Call.
- **Hologram avatars.** In a call, a camera-off avatar sits over a small projector that shines a cone of light up over
  it; the avatar is tinted the hologram colour, with scanlines, a slight flicker and the odd tiny jitter. The colour
  follows the Holonet theme: cyan by default and with Broadcast, purple with Kyber, red with Empire, brass with Titanic, gold with Spellbook, amber with Sanctum, and changes live
  when the theme changes. Animations stop under `prefers-reduced-motion`. Camera-on tiles and the translucent
  "ringing" avatar are left alone. How: `webpack.config.ts` copies `res/holonet/holonet-hologram.css` and `.js` next
  to the bundled Element Call page and links them at the end of its `<head>` (`injectHologram.ts`). The CSS keys only
  on Element Call's stable hooks (`data-testid="videoTile"`, `data-video-enabled`, the avatar's `data-type`), not on
  its hashed class names; the script adds the SVG tint filter and copies `data-holonet-theme` from the parent page.
  Check it still lines up when bumping Element Call.
- **Hologram colours.** Everyone can pick their own hologram colour: twelve colours (one of them "clear": the picture
  keeps its own colours, with a white beam, scanlines and flicker) or the theme's colour (the default). Pick it from
  the hologram button in the status bar's voice row during a call (a small projector whose beam and hologram show
  your colour), or in Settings → Account under the profile picture.
  Saved in the user's profile as custom profile field `cloud.trevors.holonet.hologram_colour` (MSC4133 / Matrix
  1.16 extended profiles; needs a Synapse that supports them, otherwise saving shows an error and everyone stays on
  the theme colour). The Element Call page asks Holonet for each visible avatar's colour by user ID (the avatar's
  `aria-label`) through `window.holonetHologramColours`, every 20 s and when someone joins; Holonet re-reads profiles
  at most every 15 s and only ever answers with one of the fixed palette colours. Files: `holonet/hologramColours.ts`,
  `RoomListPanel/HolonetHologramColourMenu.tsx`, `settings/HolonetHologramColour.tsx`, `res/holonet/holonet-hologram.js`.
- **The call window is docked, not floating.** Where Element shows an ongoing call that isn't on screen in a draggable
  picture-in-picture window, Holonet puts it at the top of the right sidebar, above the panel's own content (room
  info, member list, threads, ...), full sidebar width. With the right panel closed, the room shows a call-only
  sidebar instead. Only where there is no room open at all (e.g. the home page) does the old floating window still
  appear. How: `RightPanel` renders `HolonetCallDockSlot`, which registers itself with `holonet/callDock.ts`;
  `PipContainer` renders its content into that slot with a portal when one exists, and tells the dock whether it has
  a call so `RoomView` can show the call-only sidebar. Styles: `res/css/holonet/_HolonetCallDock.pcss`.
- **Compact or expanded docked call.** A button in the corner of the docked call's header switches between two views,
  remembered per device (localStorage `holonet_call_dock_mode`, default expanded). **Compact** keeps a short call
  window and puts Element Call in its picture-in-picture view (spotlight only: the shared screen or whoever is talking,
  plus mic, camera, screen share, the reaction button and hang up) through Element Call's `window.controls.enablePip()` on the same-origin call page; the
  room info card is left out so the space under the call stays empty, while other cards (threads, people, ...) still
  show under it. **Expanded** lets the call fill the sidebar, tall enough for Element Call's own layout with everyone's
  tiles and all its controls; the panel's card is hidden, and opening another card switches back to compact. How:
  `CallDock` in `holonet/callDock.ts` keeps the mode and re-checks the call page every second while a call is docked
  (Element Call only accepts the switch once its call is running); `HolonetCallDockModeButton` is the button and
  `HolonetCallDockCard` wraps the right panel's card. Two fixes live in the embedded Element Call patch: its grid
  worked out zero columns for a tall, narrow window with one person in it (so the expanded view drew no tiles), and
  its picture-in-picture view left out the reaction button. `holonet-call-reactions.css` centres the reaction menu in
  short call windows so it doesn't run off the bottom. Redo these when bumping Element Call.
- **The docked call keeps all its controls.** In a narrow call, such as the one docked in the sidebar, Element Call
  hides the reaction (emoji) button below 320 px wide and screen sharing below 370 px, and lets the rest run off the
  edge. Holonet keeps both buttons and wraps the controls onto more rows, with slightly tighter spacing below 500 px
  so more fit on one row. This works at any window size and zoom (Element Call sizes it from the call's own width).
  How: a few rules at the end of `res/holonet/holonet-call-reactions.css`, which finds the controls by the readable
  part of Element Call's hashed class names (`_buttons_`, `_raiseHand_`, `_shareScreen_`);
  `holonet/callControls.test.ts` checks the bundled Element Call still uses them. The compact view (Element Call's
  picture-in-picture layout) has no reaction button at all; that is unchanged.

- **Watch together.** The "Videos and music" button in the call's controls (next to screen sharing), or `/watch <link>` in
  the room's chat, plays a YouTube video for everyone in the call at the same time.
    - _Shared:_ play, pause and skipping, by anyone, with the controls under the video or by clicking the video.
      People who join later land on the same spot. _Yours only:_ the volume (localStorage `holonet_watch_volume`);
      deafening yourself silences the video too.
    - _Ending it early takes two votes_ from people who are in the call at that moment ("Vote to end 1/2"). A vote can be
      taken back, and stops counting when its voter leaves. When you're the only one in the call, your vote is enough.
      Only one video plays at a time, so starting another can't be used to get around the vote. A video also ends when
      it finishes, or when YouTube won't play it for whoever started it. Like the soundboard's rules, this is checked by
      Holonet, not the server.
    - _How it stays in step:_ everything is a `cloud.trevors.holonet.watch` event in the call's room, so nothing is
      needed on the server and encrypted rooms keep it private. Everyone works out the same state from the same events
      (`reduceWatchEvents` in `holonet/watchTogether.ts`). `holonet/watchTogetherBridge.ts` sends and receives them for
      the calls you're in, reads back recent messages when you join, and hands the result to the call page as
      `window.holonetWatch`. `res/holonet/holonet-watch.js` and `.css`, linked into the Element Call page by
      `injectWatchTogether.ts`, show the player and move it when it's more than a second off, for example after an
      advert.
    - _The player_ is YouTube's own embed (`www.youtube-nocookie.com`), controlled with messages, so no YouTube code runs
      in Holonet's pages. YouTube's rules don't allow anything drawn over it, which is why the controls sit underneath.
      YouTube refuses to play (error 153) in apps that don't say who they are; the desktop app's pages have a
      `vector://` address, so `apps/desktop/src/holonet-youtube.ts` adds the `Referer` YouTube asks for.
    - _Limits:_ some videos can only be watched on YouTube, and adverts can differ from person to person.

- **Music together.** The same "Videos and music" button opens one window with two separate places: Videos on one side,
  Music on the other. Songs are YouTube or YouTube Music links (also `/music <link>`), and play one after another for
  everyone in the call.
    - _The player_ is small, in the bottom right corner of the call; in a narrow window, or a call docked in the sidebar,
      it sits at the top. Element Call stays clear of it. It can't be hidden or smaller: YouTube requires its player to be
      visible and at least 200 by 200 pixels.
    - _Shared:_ anyone can add songs (up to 100 in the queue) and pause or play. _Yours only:_ the volume (localStorage
      `holonet_music_volume`, starts lower than the video's); deafening yourself silences it.
    - _Skipping:_ you can skip or remove the songs you added. Someone else's takes two votes, or just yours when you're
      alone in the call. There's no position slider, so nobody can jump to the end to get around the vote. A song also
      goes when it won't play for whoever added it, or for two people.
    - _With a video:_ the music waits while a shared video is on, and picks up where it was. YouTube allows only one
      player on a page that starts by itself.
    - _How it stays in step:_ the same way as videos, with separate `cloud.trevors.holonet.music` events. The rules are
      in `holonet/musicQueue.ts` (`reduceMusicEvents`); `watchTogetherBridge.ts` and `holonet-watch.js` handle both. The
      person adding a song asks YouTube (`www.youtube.com/oembed`) for its name and whether it exists, and sends the name
      along. A queue left behind in an empty call is cleared by the next person who joins.
    - _Limits:_ playlist links add only the song they point at. The separate music bot idea is paused.

## Voice rooms

- Any room can be made a voice room with `/voiceroom on` (and back with `/voiceroom off`). Element video rooms also
  count as voice rooms.
- Voice rooms appear in their own **Voice rooms** section of the room list, show who's in the call underneath, and
  **clicking one joins its call** straight away with the microphone only, skipping the lobby. The call keeps running in
  the floating window while the room's chat shows.
- Marker: room state `cloud.trevors.holonet.voice_room` `{ "enabled": true }` (state key `""`). The older Holocord marker
  `cloud.trevors.holocord.voice_room` is still read; the Holonet marker wins once set.
- The section tag `holonet.voice` is automatic: rooms can't be dragged into or out of it.
- Files: `apps/web/src/holonet/voiceRooms.ts`, `slash-commands/voiceroom.ts`, `stores/room-list-v3/section.ts`,
  `skip-list/filters/SectionFilter.ts`, `viewmodels/room-list/RoomListItemViewModel.ts`.

## Call participants and call banner in the room list

- Under any room with an active call, the room list shows the people in it (avatars + names, sorted by name).
- `/callbanner <image URL>` sets a GIF or image shown above those people; `/callbanner clear` removes it. Web images
  are downloaded and re-uploaded to the homeserver (max 8 MB) so the banner survives the original link disappearing.
  The full image is used, not a thumbnail, so GIFs animate.
- Banner: room state `cloud.trevors.holonet.call_banner` `{ "url": "mxc://..." }`.
- Files: `apps/web/src/holonet/callParticipants.ts`, `callBanner.ts`, `slash-commands/callbanner.ts`,
  `RoomListItemViewModel.ts`, and the view `packages/shared-components/src/room-list/VirtualizedRoomListView/CallParticipantsView/`.

## Room descriptions on hover

- Hovering over a room in the room list (or focusing it with the keyboard) shows a bar to the right of it with what
  the room is for, cut off after three lines. Screen readers hear it as the row's description while it is shown.
- The text is the room's description, set in Room settings → General → **Room Description** (plain text, line breaks
  squashed). A room without one shows its topic (`m.room.topic`) instead, and a room with neither shows no bar.
- The browser's own tooltip with the full room name (upstream's `title` on the name) is removed, so the description bar
  is the only thing that pops up on hover. Long names are still cut off with "…".
- Description: room state `cloud.trevors.holonet.room_description` `{ "description": "..." }`, `{}` = cleared. Saving
  an empty field clears it. Needs the same power level as other unknown state (50 by default).
- Files: `apps/web/src/holonet/roomDescription.ts`, `RoomProfileSettings.tsx` (the field), `RoomListItemViewModel.ts`
  (`description` in the snapshot, updated on description and topic changes) and
  `packages/shared-components/.../RoomListItemView/HolonetRoomDescriptionTooltip.tsx`.

## Custom room order

- Drag a room onto another room in the same section to move it there: dragged upwards it lands above that room,
  downwards below it, with a line showing where. While a room is dragged, the other sections fold away and its own
  section stays open. Dropping a room on a section header still moves it to that section, as upstream.
- The first drop switches the room list to the **Custom order** sort (⋯ menu → Sort), starting from the order shown at
  that moment, so nothing else moves. Activity, Unread first and A-Z still work; picking Custom order again brings the
  saved order back.
- Rooms that aren't in the saved order yet (joined later) go below the ordered ones, A-Z.
- Saved in account data `cloud.trevors.holonet.room_order` `{ "rooms": ["!id:server", ...] }`, one list for all
  sections and spaces, so it is the same on every device. The chosen sort itself (`RoomList.preferredSorting`) is per
  device, as upstream.
- Only in the room list with sections; the flat list (sections off, or a filter showing one list) has no dragging.
- Files: `apps/web/src/holonet/roomOrder.ts`, `ManualRoomSorter.ts`, `RoomListStoreV3.ts` (`moveRoom`, re-sorts when
  the account data changes), `RoomListViewModel.ts`, `RoomListHeaderViewModel.ts` and in shared-components
  `RoomListItemWrapper.tsx` (rooms as drop targets), `dragAndDrop.ts`, `VirtualizedRoomListView.tsx`.

## Status bar (mute, deafen)

- Bottom-left of the room list: your avatar and presence, "Voice connected" + Disconnect when in a call, and buttons
  for **Mute**, **Deafen** and the **Soundboard**. (The old settings gear here was replaced by the soundboard button.)
- Mute turns your mic off. Deafen silences everyone else and also mutes your mic; undeafening turns the mic back on
  unless you had muted it yourself; pressing mute while deafened undoes both. Both can be set before joining, and a
  call joined while muted/deafened starts that way. Leaving your last call clears both, so the next call starts with
  the mic on (a mute from an earlier call, or Element Call reporting the mic off as it hangs up, doesn't carry over).
- How: `models/Call.ts` now tracks Element Call's mic state and exposes `setMicrophoneEnabled` (via the widget API or
  the React embedding). Deafen silences the `audio`/`video` elements inside the same-origin Element Call iframe,
  re-checked periodically for people who join later.
- Files: `apps/web/src/holonet/voiceControls.ts`, `HolonetStatusBar.tsx`, `models/Call.ts`.
- Not verified on a real multi-person call in CI (no LiveKit there).

## Call hotkeys (push-to-talk, mute, deafen)

- Settings > Voice & Video > **Call hotkeys**: a key for push-to-talk, mute and deafen. Each can be changed or removed,
  and can be a key, a combination (Ctrl + Shift + M) or a middle/side mouse button. None are set to begin with. Kept
  per device (settings `Holonet.callHotkeys` and `Holonet.pushToTalk`).
- They work while another app or game is in front, and the other app still gets the key. **Windows desktop app only**;
  elsewhere the section says so. They don't work while an app running as administrator is in front, because Windows
  hides its keys from normal apps.
- **Push to talk** is a separate switch, off by default, so calls still start with the mic on. With it on and a key set,
  the mic is off except while the key is held (plus 0.2 s, so word endings aren't cut). The status bar says "Hold V to
  talk" or "Talking". Mute and deafen win over it, and the call's own mic button can't open the mic. Soundboard sounds
  go through the mic, so others only hear them while the key is held.
- The mute and deafen keys play two quiet notes, falling for off and rising for on, that only you hear.
- **Privacy:** there is no keyboard hook. The desktop app asks Windows `GetAsyncKeyState` about just the chosen keys,
  every 15 ms, and only during a call. The page can only name these three hotkeys. The function is called through
  [koffi](https://koffi.dev) (MIT), a dependency of `apps/desktop`.
- Files: `apps/desktop/src/holonet-hotkeys.ts` (reads keys), `apps/web/src/holonet/callHotkeys.ts` (applies them during
  calls), `callHotkey.ts` (names and codes), `voiceControls.ts`, `HolonetCallHotkeys.tsx`. They talk over the
  `holonetHotkeys` IPC channel. The Windows build job presses a real key to check it's read.

## Soundboard

One shared soundboard for the whole server. Sounds play **into the call**, so everyone in it hears them.

- **Where the sounds live:** state events `cloud.trevors.holonet.sound` (state key = sound name,
  content `{ "url": "mxc://..." }`, `{}` = removed) in **one shared room**, alias `holonet_soundboard_room` from config
  or `#soundboard:<your server>` (so `#soundboard:trevors.cloud`). The app auto-joins it the first time the panel or
  `/sound` is used. If no room has that alias, the panel offers **Set up the soundboard**, which creates it (public to
  join, unencrypted, everyone can add sounds). The person who sets it up becomes its admin.
- **Permissions:** anyone who may send `cloud.trevors.holonet.sound` can add new sounds. Only people who can change
  the soundboard room's power levels (its admins) can **replace or remove** sounds. Matrix can't tell add from replace,
  so the replace/remove rule is enforced **in the app only**. New rooms created in Holonet also set that event's power
  level to 0, and room admins get a "Let everyone add sounds" button for older rooms.
- **Panel** (status bar button): search, starred favourites first (stored in account data
  `cloud.trevors.holonet.sound_favourites`, so they follow you between devices), play, add from an audio file
  (drag-and-drop or picker; MP3/OGG/WAV up to 2 MB) or from a link (audio file or YouTube with optional start and
  length), and admin-only remove. Shows a clear reason when you can't add.
- **Slash command:**
    ```
    /sound <name>                                     play into this room's call (you must be in it, mic on)
    /sound list                                       list sounds
    /sound add <name> <link>                          add from https://, mxc:// or a YouTube link
    /sound add <name> <youtube link> [start] [secs]   clip from YouTube, e.g. 1:23 5
    /sound remove <name>                              admins only
    ```
    Names: lowercase letters, digits, `-`, `_`, up to 32 characters. Sounds: max 2 MB, played for max 15 s.
- **Cooldown:** after playing a sound, a user waits 3 s (`SOUND_COOLDOWN_MS` in `sounds.ts`) before they can play
  another, from `/sound` or the panel; trying sooner says how long to wait. A sound that fails to play doesn't count.
  It's enforced in the player's own client (sounds ride in their mic, so nobody else can check it).
- **Volume:** a slider under the panel's search sets how loud the sounds you play are, for everyone in the call
  (default 70%). Kept per device in `localStorage` `holonet_sound_volume` (0 to 1) and used by `/sound` too. It
  can't turn down other people's sounds: those arrive mixed into their voice.
- **How playback works:** at build time `webpack.config.ts` copies `apps/web/res/holonet/holonet-soundboard.js` into
  the bundled Element Call page and adds a `<script>` at the top of its `<head>` (`injectSoundboard.ts`). That script
  wraps `getUserMedia` so the microphone track Element Call sends is a mix of the real mic and a soundboard channel.
  Holonet (same origin) calls `iframe.contentWindow.holonetSoundboard.play(arrayBuffer)`. Because the sound rides in
  the player's own mic track, it works in encrypted calls and is heard by every client, including Element X. Sounds
  are silent while the player is muted. CI fails the build if the script is missing from the Element Call page.
- **YouTube links** need the sound clipper service (see [servers.md](servers.md#sound-clipper)). The app sends the
  link, start, length and a short-lived Matrix **OpenID token** (never the access token) to
  `holonet_sound_clipper_url`, gets back an Ogg Opus clip and uploads it like any other sound. Without that config
  key, YouTube links are refused with an explanation.
- **Sound emojis in calls:** a sound can have a picture (PNG, GIF, WebP or JPEG up to 512 KB, stored as `emoji` in
  its state event). Sounds with a picture show up in Element Call's reaction menu, after its own reactions. Picking
  one plays the sound into the call exactly like the soundboard (same cooldown, volume and "silent while muted"),
  then sends a `cloud.trevors.holonet.call_reaction` event (`{ "name", "image": "mxc://..." }`) to the call's room;
  every Holonet client in that call floats the picture up over the call with the sender's name. Other clients
  (Element X) hear the sound but don't see the picture. The picture is set when adding a sound ("Sound emoji",
  optional) or later with the smiley button on its row, which only the person who added the sound and soundboard
  admins see (app-enforced, like replace/remove); the filled smiley takes it out of the menu again. How: the build
  copies `res/holonet/holonet-call-reactions.{css,js}` next to the bundled Element Call page and links them at the
  end of its `<head>` (`injectCallReactions.ts`). The script finds Element Call's menu by the readable part of its
  hashed class names (`_reactionPopupMenu_`, `_reactionsMenu_`), asks Holonet for the sound emojis through
  `window.parent.holonetSoundEmojis` (pictures are downloaded by Holonet with authenticated media and passed as
  `blob:` URLs) and copies Element Call's button classes so they look the same. If an Element Call upgrade renames
  those classes, the sound emojis just don't show in the menu: check this when bumping Element Call. Code:
  `holonet/callReactions.ts`; the bridge is installed by `HolonetStatusBar.tsx`.
- Files: `apps/web/src/holonet/sounds.ts`, `soundboardRoom.ts`, `soundFavourites.ts`, `injectSoundboard.ts`,
  `callReactions.ts`, `injectCallReactions.ts`, `res/holonet/holonet-soundboard.js`,
  `res/holonet/holonet-call-reactions.{css,js}`, `slash-commands/sound.tsx`, `RoomListPanel/HolonetSoundboardPanel.tsx`,
  `HolonetSoundboardIcon.tsx`, `createRoom.ts`.

## Notification sound

- Settings > Notifications has a **Notification sound** list: Element's own sound ("Classic", the default), five sounds
  bundled with Holonet (Chime, Ping, Droplet, Comlink, Pluck), or a sound file of your own (under 2 MB, uploaded to the
  homeserver). Each one has a **Play** button; picking one also plays it.
- Saved in account data `cloud.trevors.holonet.notification_sound`, so it follows you to every device. The last file
  of your own is kept after picking another sound, so you can switch back without uploading it again.
- A sound picked for one room in that room's own notification settings (upstream feature) still wins in that room.
- The bundled sounds are made from scratch by `holonet/scripts/make_notification_sounds.py` (sine waves and a plucked
  string, no outside samples), so they are Holonet's own work under the repository's licence. They live in
  `apps/web/res/media/holonet/notification-<id>.mp3`. To add or change one, edit the script, re-run it and add the id to
  `BUNDLED_NOTIFICATION_SOUNDS`.
- Code: `holonet/notificationSounds.ts`, `settings/HolonetNotificationSound.tsx`; `Notifier.ts` plays it.

## No phone notifications while on the desktop app

- While you're using the Holonet **desktop app**, your phone doesn't buzz. Phone notifications come back once you've
  gone 5 minutes without a click, key press or scroll in Holonet (only counted while its window has focus), unless
  you're in a call there. Settings > Notifications has a switch for it ("No phone notifications while I'm on my
  computer", on by default). The web app doesn't do this.
- How: the server decides when to push to a phone, so the desktop app switches the account's phone **pushers** off
  while you're active and back on when you're idle, using MSC3881 (one session toggling another session's push
  notifications). The server must have `msc3881_enabled: true` (see [servers.md](servers.md)); without it the switch
  says so and nothing happens. Turning a pusher back on starts it from "now", so the phone doesn't get a burst of the
  messages you already saw on the computer.
- Only `http` pushers that are on and belong to another session are touched. One switched off by hand (Settings >
  Sessions) stays off. The pushers Holonet switched off are listed in account data
  `cloud.trevors.holonet.phone_push_pause`, so any copy of Holonet can switch them back on: on sign-in, on quit, when
  the setting is turned off, or after a crash the next time the desktop app starts. While active, the app checks
  again once a minute, so a new phone or a second computer going idle is caught.
- Known gap: if the desktop app crashes or loses its connection while you're active, the phone stays quiet until a
  Holonet desktop app runs again (or someone switches the pusher on in Settings > Sessions).
- Code: `holonet/phonePushPause.ts` (started from `MatrixChat.tsx` with the in-call check),
  `settings/HolonetPhonePushPause.tsx`.

## Zoom (desktop)

- Hold **Ctrl** (⌘ on macOS) and scroll to make the whole app bigger or smaller, from about 58% to 250%, in the same
  half steps as View → Zoom in / Zoom out. Ctrl + 0 resets to 100%.
- Electron doesn't do this by itself (it only reports a `zoom-changed` event), so `apps/desktop/src/holonet-zoom.ts`
  applies it. The level is saved in the desktop settings file (`electron-config.json`, key `holonetZoomLevel`) when
  it changes by scrolling and when the window closes, and put back when the app loads.
- The web app needs nothing: browsers already zoom on Ctrl + scroll.

## Desktop updates

- Releases are published to this repo's GitHub Releases; the desktop app's `update_base_url` is
  `https://github.com/Scorch-94/Holonet/releases/latest/download/`. Squirrel.Windows reads `RELEASES` and the `.nupkg`
  from the latest release. `apps/desktop/src/holonet-update-feed.ts` makes that URL work (Element's own server uses
  per-platform folders; GitHub can't).
- When an update has downloaded, a floating **Update ready** box appears bottom-right with **Restart now** / **Later**,
  instead of Element's toast and changelog dialog. Files: `apps/web/src/holonet/UpdatePrompt.tsx`, `updatePrompt.ts`,
  `toasts/UpdateToast.tsx`.
- **What's new:** the first time the app opens after an update, a centred window lists that version's changes, with
  an X in the top-right to close it. The text is `holonet/CHANGELOG.md` with the entry files in `holonet/changelog.d/` folded into
  "Unreleased", bundled into the app at build time by webpack (`readChangelog.ts`, no network call): the version's own section, or else "Unreleased", the same rule the release page uses. It shows once
  per version and per set of notes on each device (localStorage `holonet_whats_new_seen`), and not on the first launch
  of a fresh install (no saved session). The web app reports Element's version, so there the title has no version
  number and the window reappears when the bundled notes change. Files: `apps/web/src/holonet/whatsNew.ts`,
  `WhatsNewDialog.tsx`, `showWhatsNew.ts`.
- See [releases.md](releases.md) for versioning.
