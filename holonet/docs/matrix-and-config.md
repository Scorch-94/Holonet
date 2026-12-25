# Reference: Matrix events, config keys, commands and settings

## Custom Matrix event types

All are namespaced `cloud.trevors.holonet.*` (one legacy `cloud.trevors.holocord.*`). Other Matrix clients ignore them.

| Type                                       | Kind                                | State key  | Content                                                                                                                                       | Where it lives                      | Code                            |
| ------------------------------------------ | ----------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------- |
| `cloud.trevors.holonet.voice_room`         | room state                          | `""`       | `{ "enabled": true }` (false/missing = ordinary room)                                                                                         | Each voice room                     | `holonet/voiceRooms.ts`         |
| `cloud.trevors.holocord.voice_room`        | room state (legacy, read only)      | `""`       | same                                                                                                                                          | Rooms marked by old Holocord builds | `holonet/voiceRooms.ts`         |
| `cloud.trevors.holonet.call_banner`        | room state                          | `""`       | `{ "url": "mxc://..." }`, `{}` = cleared                                                                                                      | Any room                            | `holonet/callBanner.ts`         |
| `cloud.trevors.holonet.room_description`   | room state                          | `""`       | `{ "description": "..." }`, `{}` = cleared (room list hover bar uses the topic)                                                               | Any room                            | `holonet/roomDescription.ts`    |
| `cloud.trevors.holonet.sound`              | room state                          | sound name | `{ "url": "mxc://...", "emoji"?: "mxc://..." }`, `{}` = removed                                                                               | The shared soundboard room          | `holonet/sounds.ts`             |
| `cloud.trevors.holonet.call_reaction`      | room event                          | n/a        | `{ "name": "bonk", "image": "mxc://..." }` (a sound emoji)                                                                                    | The call's room                     | `holonet/callReactions.ts`      |
| `cloud.trevors.holonet.watch`              | room event                          | n/a        | `{ "session": "...", "action": "start" \| "playback" \| "vote" \| "end", ... }` (a shared YouTube video; `position_ms` in whole milliseconds) | The call's room                     | `holonet/watchTogether.ts`      |
| `cloud.trevors.holonet.music`              | room event                          | n/a        | `{ "action": "add" \| "playback" \| "vote" \| "failed" \| "remove" \| "clear", "song"?: "...", ... }` (the music queue)                       | The call's room                     | `holonet/musicQueue.ts`         |
| `cloud.trevors.holonet.sound_favourites`   | account data                        | n/a        | `{ "rooms": { "<roomId>": ["name", ...] } }`                                                                                                  | Per user                            | `holonet/soundFavourites.ts`    |
| `cloud.trevors.holonet.presence`           | account data                        | n/a        | `{ "presence": "online" \| "unavailable" \| "busy" \| "offline" }`                                                                            | Per user                            | `holonet/presenceChoice.ts`     |
| `cloud.trevors.holonet.help_section`       | account data                        | n/a        | `{ "section_created": true, "seeded_rooms": ["!id:server", ...] }`                                                                            | Per user                            | `holonet/HelpSectionSeeder.ts`  |
| `cloud.trevors.holonet.avatar_rotation`    | account data                        | n/a        | `{ "pictures": [...], "interval_minutes": 30, "enabled", ... }`                                                                               | Per user                            | `holonet/avatarRotation.ts`     |
| `cloud.trevors.holonet.notification_sound` | account data                        | n/a        | `{ "sound": "classic" \| "chime" \| ... \| "custom", "url"?: "mxc://...", "name"? }`                                                          | Per user                            | `holonet/notificationSounds.ts` |
| `cloud.trevors.holonet.phone_push_pause`   | account data                        | n/a        | `{ "enabled"?: false, "paused"?: [{ "app_id", "pushkey" }] }`                                                                                 | Per user                            | `holonet/phonePushPause.ts`     |
| `cloud.trevors.holonet.room_order`         | account data                        | n/a        | `{ "rooms": ["!id:server", ...] }` (top to bottom, for the "Custom order" sort)                                                               | Per user                            | `holonet/roomOrder.ts`          |
| `cloud.trevors.holonet.hologram_colour`    | custom profile field                | n/a        | `"cyan"`, ..., `"clear"` (one of 12 ids; missing = theme colour)                                                                              | Each user's profile (public)        | `holonet/hologramColours.ts`    |
| `cloud.trevors.holonet.avatar_style`       | custom profile field                | n/a        | `{ "shape": "hexagon", "framing": { "<server>/<media id>": { x, y, zoom } } }`                                                                | Each user's profile (public)        | `holonet/avatarStyle.ts`        |
| `org.matrix.msc4426.status`                | profile field (Element's, not ours) | n/a        | `{ "emoji": "⚔️", "text": "raiding until 9" }` (the custom status)                                                                            | Each user's profile (public)        | `holonet/customStatus.ts`       |

Notes:

- Changing a room state event needs the power level set for that event type (Element's default for unknown state is
  50, "Moderator"). Holonet's `createRoom.ts` sets `cloud.trevors.holonet.sound` to 0 in new rooms, and the shared
  soundboard room is created with it at 0.
- The room-list section tag for voice rooms is `holonet.voice` (not stored; computed from the marker). The Help
  section uses the tag `element.io.section.holonet.help`.
- The Help section and the soundboard use room **aliases** (`#faq:trevors.cloud`, `#soundboard:trevors.cloud`), so
  rooms can be recreated without a new build as long as the alias moves.

## `holonet/config.json` keys

Standard Element keys are documented in [docs/config.md](../../docs/config.md). Holonet sets these notable ones:

| Key                                                | Value                                                                           | Why                                                              |
| -------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `default_server_config`                            | `matrix.trevors.cloud` / `trevors.cloud`                                        | The community server                                             |
| `brand`                                            | `Holonet`                                                                       |                                                                  |
| `disable_custom_urls`, `disable_guests`            | `true`                                                                          | Only trevors.cloud accounts                                      |
| `force_verification`                               | `true`                                                                          | New sessions must verify                                         |
| `default_theme` + `setting_defaults.custom_themes` | `custom-Holonet Dark` (+ Kyber, Empire, Broadcast, Titanic, Spellbook, Sanctum) | Holonet themes; a theme's `holonet_style` turns on its extra CSS |
| `setting_defaults.useCompactLayout`                | `true`                                                                          | Compact messages                                                 |
| `show_labs_settings`                               | `false`                                                                         |                                                                  |
| `element_call`                                     | enabled, not exclusive                                                          | Matrix calls                                                     |
| `branding`, `help_url`, `feedback`                 | signup site and `#holonethelp:trevors.cloud`                                    | No element.io links                                              |
| `desktop_builds`, `update_base_url`                | this repo's GitHub Releases                                                     | Downloads and auto-update                                        |

Holonet-only keys (typed in `apps/web/src/IConfigOptions.ts`):

| Key                         | Type                                 | Current value                                   | Effect                                                                      |
| --------------------------- | ------------------------------------ | ----------------------------------------------- | --------------------------------------------------------------------------- |
| `holonet_help_section`      | `{ name?: string; rooms: string[] }` | Help: `#faq`, `#holonethelp`, `#support-empire` | Seeds the Help section                                                      |
| `holonet_simple_login`      | boolean                              | `true`                                          | One-step email/username + password sign-in                                  |
| `holonet_signup_url`        | string                               | `https://signup.trevors.cloud`                  | Where "Create account" goes                                                 |
| `holonet_soundboard_room`   | string (alias)                       | not set → `#soundboard:trevors.cloud`           | The shared soundboard room                                                  |
| `holonet_sound_clipper_url` | string                               | **not set** (YouTube clips off)                 | Sound clipper endpoint, e.g. `https://rtc.trevors.cloud/holonet/sound-clip` |

CI copies `holonet/config.json` into both the web build and the desktop app, so a config change needs a new build.

## Slash commands

| Command                                      | Who                                                            | Effect                                        |
| -------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------- |
| `/voiceroom on\|off`                         | Anyone allowed to send the state event (moderators by default) | Make a room a voice room or not               |
| `/callbanner <https/mxc image>\|clear`       | Same                                                           | Set/clear the call banner                     |
| `/watch <YouTube link>`                      | Anyone in this room's call                                     | Play a YouTube video for everyone in the call |
| `/music <YouTube link>`                      | Anyone in this room's call                                     | Add a song to the call's music queue          |
| `/sound <name>`                              | Anyone in this room's call with mic on                         | Play a sound into this room's call            |
| `/sound list`                                | Anyone                                                         | List sounds                                   |
| `/sound add <name> <link> [start] [seconds]` | Anyone allowed to add (everyone in the shared room)            | Add a sound; replacing needs soundboard admin |
| `/sound remove <name>`                       | Soundboard admins                                              | Remove a sound                                |

## Settings whose defaults Holonet changed

| Setting                 | Upstream    | Holonet                                       |
| ----------------------- | ----------- | --------------------------------------------- |
| `enableLegacyCallsVoip` | `true`      | `false` (Matrix calls default; legacy opt-in) |
| `useCompactLayout`      | device-only | device or config; config default `true`       |

## Translation strings

New strings are English only, in `apps/web/src/i18n/strings/en_EN.json`, under `holonet_soundboard|*`, `holonet_watch|*`,
`holonet_status_bar|*`, `holonet_custom_status|*`, `holonet_update|*`, `auth|holonet_email_or_username` and `slash_command|holonet_*|*`. Run
`pnpm i18n` after changing strings.
