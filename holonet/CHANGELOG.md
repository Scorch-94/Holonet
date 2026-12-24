# Holonet changelog

Holonet's own changes on top of Element. The root [`CHANGELOG.md`](../CHANGELOG.md) is upstream Element's and is left
as it is so upstream merges stay clean.

Versions are `2.<CI run number>.0`, so gaps between versions are normal (see
[docs/releases.md](docs/releases.md)). Don't add new entries here: each PR adds its own file in
[changelog.d/](changelog.d/README.md), which counts as part of **Unreleased** until the release is recorded with
`release_notes.py --collect`.

## Unreleased

## 2.131.0 (2026-12-24)

### Calls
- Pick your own push-to-talk, mute and deafen keys in Settings > Voice & Video. They work while a game or another app is in front, and can be a key, a combination or a side mouse button (Windows desktop app).
- Turn on push to talk to keep your microphone off except while you hold its key.

### Profile
- Write a custom status with an emoji, like "⚔️ raiding until 9": click your name at the bottom left and pick **Custom
  status**. Everyone sees it under your name in the member list and on your profile, until you clear it.

### Room list
- Hovering over a room now shows a phone at the right that starts a call there, in the same spot as the phone that joins a call already going on.
- The phone on a room with a call going on now slowly pulses, so active calls are easier to spot.

### Themes
- New theme: Holonet Sanctum. An old stone hall by lantern light, with bronze trim, woven cloth behind the room list and
  columns leading to a lit archway behind the chat. Pick it in Quick settings → Theme.
- New theme: Holonet Spellbook, for trading card game fans. Warm black with gold card frames, and a ring of five colored
  gems behind the chat. Pick it in Quick settings → Theme.
- New optional **Holonet Titanic** theme in Quick settings → Theme: midnight navy and brass, with the lit ship and an
  iceberg on a starry sea behind the chat, and a porthole ring around the open room's picture.

## 2.120.0 (2026-12-21)

### Element update
- Holonet is now based on Element 1.12.38, which fixes several serious security problems, including in message
  encryption.
- New from Element: previous and next arrows in the image viewer, a redesigned link preview while you type, and
  custom emoji that animate inline.
- Lots of Element fixes, such as editing messages that are still sending, files sent in threads, notifications that
  showed twice, and Escape in dialogs.

### Room list
- Hovering over a room no longer pops up a second box with the room's full name, so only the description bar shows.
- Drag a room onto another room in the same section to put it where you want. The list switches to a new "Custom order"
  sort (in the room list's ⋯ menu), and your order follows you to your other devices.

## 2.114.0 (2026-12-21)

### Calls
- The expanded call in the sidebar shows everyone's tiles again, even when you're the only one in the call.
- The compact call in the sidebar has the reaction button too, so you can send sound emojis from it.

### Desktop
- Fixed: if you pinned Holonet to the taskbar from an older version, it could still open as a second icon beside the
  pin. Holonet now updates the old pin when it starts, so it opens on the pinned icon.

## 2.110.0 (2026-12-21)

### Achievements
- New achievements for time spent in calls: Comms Cadet (1 hour), Comms Officer (10 hours), Comms Commander (50 hours)
  and Voice of the Holonet (200 hours). Settings → Achievements now groups badges into GIFs and Calls.

### Timeline
- Messages saying someone joined or left a room are now hidden. Invites, removals and bans still show. Anyone who
  wants them back can turn on "Show join/leave messages" in Settings > Preferences.

### Notifications
- Pick the sound new messages make in Settings > Notifications: Element's classic sound, one of five new Holonet sounds
  (Chime, Ping, Droplet, Comlink, Pluck) or a sound file of your own. Your choice follows you to every device.
- Your phone stays quiet while you're using the Holonet desktop app. Phone notifications come back after 5 minutes
  without using Holonet, unless you're in a call. Turn it off in Settings → Notifications. Needs a server setting
  (`msc3881_enabled`) before it works.

### Room list
- Rooms can have their own description, separate from the topic. Set it in Room settings under General, and it shows when you hover over the room in the room list. Rooms without one still show their topic.

### Calls
- Switching between screen shares works every time. When several people share their screens, the back and next arrows
  no longer miss a click when you press them quickly or while the call is busy.
- The call docked in the sidebar now has the emoji (reaction) and screen share buttons, like the full call window.
- Call controls wrap onto a second row in a narrow call instead of being cut off at the edge, at any window size or zoom.
- Switch a call docked in the sidebar between a compact view (the shared screen or whoever is talking, plus the call
  buttons) and an expanded view (everyone's tiles and all the call controls) with the button in the call's corner. In
  the compact view the space under the call stays empty instead of showing room info. Holonet remembers your choice.

## 2.95.0 (2026-12-16)

### Profile
- Fixed: saving how a picture is framed in its shape always failed with "Couldn't save that".
- Fixed: a profile picture shape or framing someone changed could keep showing the old one until Holonet was
  reinstalled or its cache cleared.

### Calls
- The hologram color button in the voice bar is now a little projector casting a hologram, shown in your color.
- Fixed: your hologram color could flip back to an older one, for example after your profile picture changed.

### Status bar
- Clicking your name in the status bar now also has **Edit profile**, which opens your profile settings (name,
  picture, shape, rotating pictures, hologram color). Picking your online status there works as before.

## 2.89.0 (2026-12-16)

### Profile
- Pick the shape of your profile picture in Settings > Account: circle, square, diamond, or a hexagon like the Holonet
  logo. Everyone sees your picture in that shape everywhere it shows: the top-left menu, the status bar, the room and
  member lists, messages, and calls.
- Frame your profile picture inside its shape: drag it to move it and zoom in. Each of your rotating profile pictures
  keeps its own framing; click one of them to frame it.

### Calls
- Sound emojis: give a soundboard sound a picture and it shows up in the reaction menu in calls. Picking it plays the
  sound for everyone in the call and floats the picture up over the call for everyone using Holonet. Add the picture
  when adding a sound, or with the smiley button next to a sound you added (admins can do it for any sound).

### Room list
- The phone on a room with a call going on now stays in the same spot when you hover over the room, instead of
  jumping to the right.

### Desktop
- Fixed: with Holonet pinned to the taskbar, opening it showed a second Holonet icon beside the pinned one. The
  window now opens on the pinned icon.

## 2.81.0 (2026-12-16)

### Desktop
- Hold Ctrl and scroll to make the whole app bigger or smaller. Ctrl + 0 goes back to normal size. Holonet remembers
  the size you picked next time it starts.

### Room list
- Hovering over a room shows a bar beside it with a short description of what the room is for. The description is
  the room's topic, so set it in the room's settings (or with `/topic`). Rooms without a topic show nothing.
- Double-click a room, or a person under People, to start a call there (or join the one going on). It joins straight
  away with the microphone on and the camera off, and the call docks beside the chat.

### Calls
- The room list now stays open when you start or join a call, instead of collapsing to the side.
- Fixed: hologram avatars didn't show in calls when someone's camera had never been turned on, which is the usual
  case since calls start with the camera off.
- The hologram color button in the call bar is now centered, and the hologram color options say "color".

## 2.73.0 (2026-12-16)

### Updates
- After an update, Holonet opens a window showing what's new in that version. Close it with the X in the top
  right.

### Profile
- Rotating profile pictures: in Settings > Account, under your profile picture, add up to 20 pictures (GIFs work too)
  and Holonet switches between them every 15 minutes, 30 minutes or hour. It changes while Holonet is open on any of
  your devices.

### Themes
- Holonet Empire now uses black panels instead of gunmetal grey, with brighter secondary text, for better contrast.

### Timeline
- Messages saying someone changed their profile picture are now hidden. Name changes, joins and leaves still show.
  Anyone who wants them back can turn on "Show avatar changes" in Settings > Preferences.

### Presence
- Click your name in the status bar to set your status: Online (automatic), Away, Invisible, and Do not disturb when
  the homeserver supports it. Your pick follows you to your other devices.

### Calls
- Click the phone on a room in the room list to join its call straight away ("Join call" when you hover it).
- Ongoing calls show a phone instead of a camera everywhere: on rooms in the room list, on call tiles in the
  timeline, and on incoming call notifications.
- Fixed calls where your mic showed as on but nobody could hear you until you muted and unmuted. This was an Element
  Call bug; Holonet now includes Element's fix from Element Call 0.29.0.
- When someone's camera is off in a call, their avatar becomes a flickering hologram over a small projector, in the
  theme's colour (cyan by default, purple with Kyber, red with Empire). The flicker stops if reduced motion is on.
- The hologram's light beam now starts right at the projector's lens and spreads to the edges of the avatar.
- Pick your hologram colour: twelve colours (including Clear, which keeps your picture in full colour but still
  flickers) or the theme's colour. Change it from the colour button next to Disconnect while in a call, or in
  Settings → Account under your profile picture. It's saved in your profile, so everyone in the call sees it.
- The call window no longer floats over the app. When you're in a call and looking at another room (or the room's
  chat), the call sits at the top of the right sidebar with the room info, members and so on underneath it. If the
  sidebar is closed, a sidebar opens with just the call in it.

### Soundboard
- Sounds have a 3-second cooldown: after playing one, you wait 3 seconds before you can play another, so the
  soundboard can't be spammed.
- The soundboard panel has a volume slider for how loud your sounds play in the call (default 70%). It's kept on
  your device and also applies to `/sound`.

## 2.57.0 (2026-12-16)

### Look
- The Holonet app icon and sign-in logo now use the Broadcast colours: cyan and sky-blue on black. (PR 26)

### Calls
- The room header's start-call button is a phone instead of a camera, and Matrix calls have just the one call button.
  (PR 27)
- Calls start with your mic on: muting or deafening in one call no longer carries over to the next. (PR 27)

## 2.53.0 (2026-12-16)

### Themes
- New optional **Holonet Broadcast** theme in Quick settings → Theme: cyan and sky-blue hologram lines on black, with
  a broadcast grid, test-pattern rings, HUD corner brackets and Oxanium headings. The font ships with the app. (PR 24)

### Releases
- Release pages show what's new: the build workflow takes the notes when publishing, and a new "Holonet release
  notes" workflow fills in an existing release from this changelog. (PRs 22, 23)

## 2.49.0 (2026-12-15)

### Themes
- Two optional Star Wars themes in Quick settings → Theme: **Holonet Kyber** (deep space, purple kyber glow,
  lightsaber marker on the open room, Orbitron headings) and **Holonet Empire** (gunmetal hull plating, Imperial red,
  Audiowide headings). Holonet Dark stays the default.
  The heading fonts ship with the app.
- New optional **Holonet Broadcast** theme: cyan and sky-blue hologram lines on black, a faint broadcast grid with
  test-pattern rings, HUD corner brackets around the open room and message box, Oxanium headings.

### Fixes
- The CI type check passes again (it broke with the achievements change; the app was not affected). (PR 20)

## 2.46.0 (2026-12-15)

### Achievements
- Earn badges for sending GIFs: GIF Rookie (5), GIF Enthusiast (20), GIF Slinger (100) and GIF Legend (500). See
  them in **Settings → Achievements** and on anyone's profile; a toast appears when you unlock one. Needs the
  achievements bot (`holonet/server/achievements-bot`) and `holonet_achievements_room`; hidden until then. (PR 19)

### Soundboard
- One shared soundboard for the whole server, in the room `#soundboard:trevors.cloud` (or `holonet_soundboard_room`).
  The panel joins it automatically, or offers **Set up the soundboard** if it doesn't exist yet; whoever sets it up
  is its admin. `/sound` uses the same room and plays into the call you're in. (PR 16)
- Everyone can add sounds; only soundboard admins can replace or remove them, and admins get a remove button on each
  sound. (PRs 13, 16)
- The panel explains why you can't add sounds instead of hiding the button; room admins get a "Let everyone add
  sounds" button. New rooms let everyone add sounds. (PR 13)

### Calls
- Every call starts with the microphone **on** and the camera **off** (Element Call patched). (PR 15)
- The Join button for an ongoing call shows a phone icon. (PR 14)

### Sign-in
- One-step sign-in: just **Email or username** and password, always on `matrix.trevors.cloud`. No homeserver box or
  "Sign in with" dropdown. **Create account** opens `https://signup.trevors.cloud`. New config keys
  `holonet_simple_login`, `holonet_signup_url`. (PR 17)

### Docs
- Added `holonet/docs/` (architecture, features, reference, development, releases, servers, status), this changelog,
  a Holonet section in the README and Holonet notes for AI assistants in `AGENTS.md` / `CLAUDE.md`.

## 2.38.0 (2026-12-15)

- **New layout:** the Discord-style layout tested as "Holocord" is now the main Holonet app (PR 9):
  - member list on the right, open by default, grouped into Online / Away / Offline;
  - **Voice rooms** section in the room list; `/voiceroom on|off` marks a room (`cloud.trevors.holonet.voice_room`);
    clicking a voice room joins its call with the mic only, showing who's in it underneath;
  - **status bar** at the bottom-left with presence, mute, deafen and disconnect;
  - compact message layout on by default.
- **Soundboard panel:** the status bar's settings gear became a soundboard button that opens a panel to search sounds,
  star favourites (synced in account data), play, and add from a file or a link. Settings are now only in the space
  bar's gear. Holonet accent colour and gold stars. (PRs 11, 12)
- **YouTube sounds:** `/sound add <name> <YouTube link> [start] [length]` clips up to 15 s through the new sound
  clipper service (`holonet/server/sound-clipper`), once it is deployed and `holonet_sound_clipper_url` is set.
  `/sound add` also explains a missing name. (PR 10)
- The separate Holocord app and its pre-release channel were removed.

## 2.33.0 (2026-12-14)

- **Matrix calls by default:** call buttons start an Element Call straight away with no "which kind of call?" prompt.
  Legacy calls are an opt-in in Settings → Voice & video. (PR 7)
- **One-click join** from the room header: call and Join buttons skip the lobby; shift-click opens it. Maximise /
  minimise call uses expand/collapse arrows. (PR 3)
- **Animated avatars in the timeline:** GIF avatars play next to messages. (PR 4)

## 2.29.0 (2026-12-13)

- **Animated profile pictures** play in the full profile panel. (PR 1)
- **Presence badges** in the lower-right corner of avatars (online, away, busy, offline) in the member list, DM
  avatars in the room list and the DM room header. Needs presence enabled on Synapse. (PR 2)

## 2.26.0 (2026-12-06)

- A downloaded update shows as a floating **Update ready** box in the bottom-right corner, with Restart now / Later.

## 2.22.0 (2026-12-06)

- **Soundboard:** `/sound` plays sounds into a room's call for everyone in it, mixed into the player's microphone.
  Sounds are room state `cloud.trevors.holonet.sound`.

## 2.20.0 (2026-12-06)

- **Call banner:** `/callbanner <image link>|clear` sets a GIF or image shown above the people in a room's call.

## 2.17.0 (2026-12-06)

- The room list shows who is in a room's call underneath the room.

## 2.14.0 (2026-12-06)

- **Auto-updates** from GitHub Releases: each build is `2.<build number>.0`, releases carry the Squirrel `RELEASES`
  file and package, and the desktop updater reads them.
- Voice backend groundwork (server only): MatrixRTC runbook, TrueNAS test stack, fixes for `OPEN_ID_ERROR`, lk-jwt
  connection and ghost participants.

## 1.12.36-holonet.10 (2026-11-28)

- Holonet icons, and Holonet branding on the sign-in and home pages; signup guide and Help Desk links; desktop download links point at
  this repo's releases.

## 1.12.36-holonet.7 (2026-11-28)

- First Holonet build, forked from Element 1.12.36: Holonet config (trevors.cloud, Holonet Dark theme), Windows
  installer with its own app identity, CI type checks and tests, GitHub Releases from manual builds.
- **Help section** seeded into every member's room list from `holonet_help_section`.
