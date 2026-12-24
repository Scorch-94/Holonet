# Server side

Holonet is only a client. It talks to the **trevors.cloud** Matrix server and a few small services around it. All
server setup files are in [`holonet/server/`](../server); they're not part of the app build.

> No passwords, tokens or secrets belong in this repo. Share them privately.

## Overview

| Piece                       | Address                                                     | Runs on              | Notes                                                                   |
| --------------------------- | ----------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------- |
| Synapse (homeserver)        | `https://matrix.trevors.cloud`, server name `trevors.cloud` | Mac Studio (Docker)  | All accounts, rooms, media                                              |
| Account signup site         | `https://signup.trevors.cloud`                              | —                    | Where new members register; sign-in page links there                    |
| LiveKit (call media, "SFU") | `rtc.trevors.cloud`                                         | Mac Studio           | Voice/video for Element Call                                            |
| lk-jwt-service              | `rtc.trevors.cloud`                                         | Mac Studio (Docker)  | Checks a caller is a trevors.cloud user (OpenID), issues LiveKit tokens |
| Reverse proxy (Caddy)       | 443                                                         | Mac Studio           | HTTPS for the above                                                     |
| Sound clipper               | `https://rtc.trevors.cloud/holonet/sound-clip` (planned)    | Mac Studio (launchd) | Not deployed yet                                                        |
| coturn (TURN)               | —                                                           | AWS                  | Legacy 1:1 calls                                                        |
| Test stack                  | `matrix-test.` / `rtc-test.trevors.cloud`                   | TrueNAS              | Throwaway copy for testing voice                                        |

Matrix calls need, on Synapse: a recent release, the `openid` listener resource, `.well-known/matrix/server`, MSC
features for MatrixRTC, and `rtc.trevors.cloud` advertised as the LiveKit focus. Presence should be enabled
(`presence: enabled: true`) for the member list groups and badges.

"No phone notifications while on the desktop app" needs MSC3881 turned on in Synapse's `homeserver.yaml`, then a
restart:

```yaml
experimental_features:
    msc3881_enabled: true
```

Custom statuses (and the automatic "On a call") need Synapse 1.159 or newer with this top-level line in
`homeserver.yaml`, then a restart. Without it Holonet hides them:

```yaml
include_profile_updates_in_sync: true
```

## Voice backend (MatrixRTC)

- Runbook: [`holonet/server/matrixrtc/README.md`](../server/matrixrtc/README.md) (Steps 0–7), with
  `docker-compose.yml`, `livekit.yaml`, `Caddyfile`, `synapse-homeserver-additions.yaml`,
  `lk-jwt-appservice.yaml.example`, `well-known-client.json`.
- The runbook was written for a separate Linux VPS. In practice voice was set up on the **Mac Studio** in December
  2026 (LiveKit native via launchd, lk-jwt-service in Docker, routed through the Mac's existing 443 proxy) and calls
  work. The Mac Studio files are on the unmerged branch `claude/project-thread-ykzfab`
  (`holonet/server/matrixrtc/mac-studio/` plus the missing `.env.example`); see [status.md](status.md).
- Lessons learned (all in the runbook): `OPEN_ID_ERROR` = Synapse `openid` resource or `.well-known/matrix/server`
  missing; "connection refused" from lk-jwt = it reached Synapse via the public IP from the same machine (use
  `LIVEKIT_CS_API_URL_OVERRIDES`); ghost participants = register lk-jwt-service as an application service; Element X
  `MISSING_MATRIX_RTC_TRANSPORT` = old Synapse.
- Ports: 80/443 TCP (Caddy), 7881 TCP (LiveKit TCP fallback), 50100–50200 UDP (LiveKit media).

## Sound clipper

- Code and setup: [`holonet/server/sound-clipper/`](../server/sound-clipper) (`README.md`, `sound_clipper.py`,
  launchd plist, tests).
- Python standard library only; uses `yt-dlp`, `ffmpeg`, `deno` from Homebrew. Listens on `127.0.0.1:8090`.
- Auth: the app sends a Matrix OpenID token; the service checks it against
  `/_matrix/federation/v1/openid/userinfo` and only serves `trevors.cloud` users. The member's access token is never
  sent. It only fetches YouTube video ids it builds itself.
- Limits: 15 s and 2 MB per clip, 6 clips per member per minute, 2 at a time, 90 s timeout.
- To turn on: deploy it, route `/holonet/sound-clip*` to it in Caddy, then add
  `"holonet_sound_clipper_url": "https://rtc.trevors.cloud/holonet/sound-clip"` to `holonet/config.json` and release.
- Never tested against real YouTube from CI.

## Test stack (TrueNAS)

- [`holonet/server/test-stack/`](../server/test-stack): `setup.sh` builds a separate Synapse + Postgres + LiveKit +
  lk-jwt + Caddy on TrueNAS SCALE with its own server name and federation off, so it can't affect trevors.cloud.
  `patch-*.sh` scripts upgrade an existing test stack with later fixes.
- Used to prove calls work before touching production.

## Community setup (in Matrix, not in this repo)

- Help rooms: `#faq`, `#holonethelp`, `#support-empire` on trevors.cloud (in `holonet_help_section`).
- Shared soundboard room `#soundboard:trevors.cloud`: created by whoever first clicks **Set up the soundboard** in the
  panel, who becomes its admin. The owner plans to do this after the next release.
- Voice rooms are marked with `/voiceroom on` in each room (planned: Imperial Ruling Council, Outlander Club,
  The Executor).
- Existing rooms created before Holonet's sound power-level change need a room admin to click "Let everyone add
  sounds" if per-room sounds are ever used again (the shared room makes this mostly moot).

## Handoff notes

Longer step-by-step notes for TP (admin access, hosting the web app on the Mac Studio, the achievements bot, auto-
joining onboarding rooms) were written outside the repo; ask the owner for them if needed. They are deliberately not
committed because they reference private setup details.
