# Holonet achievements bot

Counts what people do on trevors.cloud and publishes their achievements so every Holonet and
Holocord app can show them. It counts **GIFs sent** (achievements at 5, 20, 100 and 500) and **minutes in
calls** (achievements at 1, 10, 50 and 200 hours).

## How it works

- The bot is an ordinary Matrix account (suggested: `@achievements:trevors.cloud`). It joins any
  room it is invited to and counts GIFs sent there, including in encrypted rooms (it has its own
  encryption keys, so it can read messages sent after it joined).
- Call minutes come from the call membership state events Element Call keeps in each room
  (`org.matrix.msc3401.call.member`, one per device: content while connected, empty once it leaves). These aren't
  encrypted, so they work in every room the bot is in. Someone in two calls at once, or on two devices, only gets
  the minutes once. Long calls are saved every 5 minutes, so badges unlock mid-call. A device that never says it
  left stops counting when its membership expires (4 hours unless the client says otherwise), and calls still open
  are kept in `data/bot.json` so a restart doesn't lose or double-count them.
- Everyone starts at 0: only messages sent, and call time spent, after the bot first ran count.
- Progress is saved in the **Achievements room** (`#achievements:trevors.cloud`) as one state event
  per person (`cloud.trevors.holonet.achievements`, state key = their user id):
  `{ "stats": { "gifsSent": 12, "callMinutes": 95 }, "unlocked": { "gifs_5": 1765760000000, "calls_60": 1765790000000 } }`.
  The room is readable by everyone on the server, and only the bot can change it, so badges are
  visible to all and can't be faked.
- The app reads that room (set by `holonet_achievements_room` in `config.json`), so the room
  doesn't need to appear in anyone's room list.
- Achievement thresholds live in `achievements.json`. The app has the same list in
  `apps/web/src/holonet/achievements.ts`; a unit test there checks the two match.

## Set up (Mac Studio, Docker)

1. Create the bot account on Synapse, for example with
   `register_new_matrix_user -c homeserver.yaml http://localhost:8008` (not an admin).
2. Get its access token once, from this folder:
   `npm ci && HOMESERVER_URL=https://matrix.trevors.cloud npm run login`.
   Reuse that token from then on: logging in again makes a new device without the old keys.
3. `cp .env.example .env`, paste the token, and put your user id in `ROOM_ADMINS`.
4. `docker compose up -d --build`, then `docker compose logs -f`. On first start the bot creates
   `#achievements:trevors.cloud`.
5. Invite the bot to the rooms that should count, including the voice rooms where calls happen (for
   example the rooms in the 40k Space, Imperial Ruling Council, Outlander Club and The Executor). It joins
   automatically.
6. Synapse rate limits can slow the bot down in busy rooms. If the logs show `M_LIMIT_EXCEEDED`,
   exempt the bot with the admin API:
   `POST /_synapse/admin/v1/users/@achievements:trevors.cloud/override_ratelimit` with `{}`.

## Develop

`npm ci && npm test` runs the unit tests (Node 22+, no Matrix server needed).
