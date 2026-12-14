# MatrixRTC backend for trevors.cloud (drop-in voice)

This folder sets up voice and video calls (Element Call / MatrixRTC) for trevors.cloud, so Holonet, Element Desktop and Element X can do Discord-style drop-in voice in rooms.

> **Status: proven on the TrueNAS test stack** (`../test-stack/`), not yet run against trevors.cloud. Every production change below needs explicit approval first.

## Lessons from testing (December 2026)

Each of these broke calls on the test server until fixed. All are built into the steps below.

| Problem seen | Cause | Fix (step) |
|---|---|---|
| `OPEN_ID_ERROR` when joining | Synapse wasn't serving the OpenID check, and `.well-known/matrix/server` was missing | `openid` listener resource + `.well-known/matrix/server` (4, 5) |
| `Connection refused` in lk-jwt-service | lk-jwt-service ran on the same machine as Synapse and reached it through its own public IP, which home routers drop | Run the voice server on a different machine from the Mac Studio. If it must share one, set `LIVEKIT_CS_API_URL_OVERRIDES` to reach Synapse directly (3) |
| "Ghost" participants stayed after a dropped connection | Recent Synapse requires a login to send a delayed "leave" on someone's behalf | Register lk-jwt-service as an application service (3, 4) |
| Calls fail on Element X with `MISSING_MATRIX_RTC_TRANSPORT` (reported upstream) | Old Synapse | Upgrade Synapse to the current release (4) |

Known client behavior, not a server problem: after a long drop (about a minute or more), Element X removes you from the call and doesn't rejoin automatically when the connection returns. Short blips reconnect on their own.

## What gets deployed

| Piece | Where | What it does |
|---|---|---|
| **LiveKit** | New Linux VPS | Carries call audio/video (the "SFU") |
| **lk-jwt-service** | Same VPS | Checks a member is a real trevors.cloud user, then hands out a LiveKit access token |
| **Caddy** | Same VPS | HTTPS for both, certificate managed automatically |
| **Synapse config** | Mac Studio (existing) | Turns on the features calls need and tells clients where LiveKit is |
| **`.well-known`** | Wherever `https://trevors.cloud/.well-known/matrix/client` is served | Fallback discovery for older clients |

### Why a separate VPS

LiveKit needs a public IP and a range of inbound **UDP** ports. Docker Desktop on macOS handles UDP port ranges and host networking poorly, and home ISPs may block or NAT the traffic. A small VPS (1–2 vCPU, 1–2 GB RAM is plenty for a small community) avoids both problems. Synapse stays on the Mac Studio, and only its config changes.

The existing AWS account (which already runs coturn) is a natural place for it.

---

## Step 0: Read-only checks (Mac Studio, no changes)

```bash
docker ps --format '{{.Names}}\t{{.Image}}'
curl -s https://trevors.cloud/.well-known/matrix/client
curl -s https://matrix.trevors.cloud/_synapse/admin/v1/server_version
```

Things to look for:

- **Synapse version.** trevors.cloud runs 1.146.0 (checked December 2026). **Upgrading to the current release is required**, not optional: the call cleanup tested here depends on recent Synapse behavior.
- **Database.** If Synapse still uses SQLite (`homeserver.db`), plan a move to PostgreSQL. Calls add frequent small writes.
- **Who serves `.well-known`.** The second command shows its current contents. It's needed in step 5.

> **Running the voice backend on the Mac Studio instead of a VPS?** Follow [`mac-studio/README.md`](mac-studio/README.md) in place of Steps 1–3, then continue at Step 4.

## Step 1: Create the VPS and DNS record

1. Create a small Linux VPS (Ubuntu 24.04 or Debian 12) with a public IPv4 address.
2. Install Docker and the Compose plugin (`curl -fsSL https://get.docker.com | sh`).
3. At the domain provider, add an **A record**: `rtc.trevors.cloud` → the VPS's public IP.

## Step 2: Open the firewall

In the VPS provider's firewall (an AWS security group, for example) **and** any firewall on the VPS itself, allow inbound:

| Port | Protocol | Purpose |
|---|---|---|
| 80 | TCP | Caddy, for certificate issuance |
| 443 | TCP | HTTPS for the token service and LiveKit signaling |
| 7881 | TCP | LiveKit media fallback over TCP |
| 50100–50200 | UDP | LiveKit media (the main call traffic) |

Leave 7880 and 8080 closed; they're only used locally.

## Step 3: Deploy LiveKit, lk-jwt-service and Caddy (VPS)

Copy this folder to the VPS, then:

```bash
cd matrixrtc
cp .env.example .env
openssl rand -hex 32          # paste the output as LIVEKIT_SECRET in .env
nano .env                     # check RTC_DOMAIN and MATRIX_SERVER_NAME
docker compose up -d
docker compose logs -f        # Ctrl+C to stop watching
```

Before `docker compose up`, create the application service registration (it lets lk-jwt-service clean up after people who lose connection):

```bash
cp lk-jwt-appservice.yaml.example lk-jwt-appservice.yaml
openssl rand -hex 32   # paste as as_token
openssl rand -hex 32   # paste as hs_token (a different value)
nano lk-jwt-appservice.yaml
```

Keep a copy: the same file is needed on the Mac Studio in step 4.

Check it's up:

```bash
curl -s https://rtc.trevors.cloud/livekit/jwt/healthz   # expect an OK response
curl -s https://rtc.trevors.cloud/livekit/sfu/          # expect "OK" from LiveKit
```

None of this touches the live server yet. Members are unaffected until steps 4 and 5.

## Step 4: Synapse config (Mac Studio, needs approval)

1. **Back up** `homeserver.yaml` and confirm backups of the database and media are current.
2. **Upgrade Synapse** to the current release: `docker pull matrixdotorg/synapse:latest`, then recreate the container. Upgrades run one-way database migrations, which is why the backup comes first.
3. Copy `lk-jwt-appservice.yaml` from step 3 into Synapse's data folder (so the container sees it as `/data/lk-jwt-appservice.yaml`) and make sure Synapse can read it.
4. Merge `synapse-homeserver-additions.yaml` into `homeserver.yaml`, including the `openid` listener change described at the bottom of that file. If `experimental_features`, `rc_message` or `rc_delayed_event_mgmt` already exist, merge into them; don't duplicate the section.
5. Restart the Synapse container and check its logs for config errors.
6. On the voice server, restart lk-jwt-service (`docker compose restart lk-jwt-service`). Its log should say it is using the application service configuration.
7. Confirm Synapse now advertises the backend (use any member's access token from Element: Settings → Help & About → Advanced → Access token, and keep it private):

```bash
curl -s -H "Authorization: Bearer <token>" \
  https://matrix.trevors.cloud/_matrix/client/unstable/org.matrix.msc4143/rtc/transports
```

Expected: a JSON list containing `https://rtc.trevors.cloud/livekit/jwt`.

**Rollback:** for config problems, restore the backed-up `homeserver.yaml` and restart Synapse. Going back to the old Synapse version also needs the database restored from the backup, because the upgrade's migrations can't be undone.

## Step 5: `.well-known` fallback (needs approval)

Add the `org.matrix.msc4143.rtc_foci` entry from `well-known-client.json` to the existing `https://trevors.cloud/.well-known/matrix/client`. **Merge it; don't replace the file.** Keep everything already in it, especially `m.homeserver`.

Newer clients use the Synapse endpoint from step 4. This entry keeps older clients working.

**Also required: lk-jwt-service must be able to verify members.** Before letting someone into a call, lk-jwt-service checks their identity by calling `https://trevors.cloud/_matrix/federation/v1/openid/userinfo`. That needs two things, or every call fails with `OPEN_ID_ERROR` (found while testing on the TrueNAS test stack):

1. Synapse's listener in `homeserver.yaml` must include the `openid` resource (or `federation`, which includes it), e.g. `names: [client, federation]` or `names: [client, openid]`.
2. `https://trevors.cloud/.well-known/matrix/server` must return `{"m.server": "matrix.trevors.cloud:443"}`, unless federation already works on port 8448. Step 0 showed this file currently returns nothing.

Check with:

```bash
curl -s "https://matrix.trevors.cloud/_matrix/federation/v1/openid/userinfo?access_token=test"
```

Expected: a JSON error saying the token is unknown (`M_UNKNOWN_TOKEN`). A 404 means the `openid` resource is missing.

## Step 6: Test in the 40k Space first

1. In a test room in the 40k Space, start a call from Holonet or Element Desktop.
2. Join the same call from a second account, and from Element X on a phone using mobile data (not Wi-Fi), which proves the UDP ports are reachable from outside.
3. Leave and rejoin. The participant list should update within a few seconds, with no "ghost" participants left behind.
4. Ghost test: with two people in a call, put one phone in airplane mode. It should disappear from the other device's participant list within about a minute.
5. Check `docker compose logs lk-jwt-service livekit` on the voice server if anything fails.

## Step 7: Enable the voice rooms

For **Imperial Ruling Council**, **Outlander Club** and **The Executor**, check that ordinary members are allowed to join calls. In room settings → Roles & Permissions, the call-related permissions should not be restricted to moderators. Test one room before changing the others.

---

## Notes

- **coturn** stays as it is for legacy 1:1 calls. LiveKit doesn't need it.
- **Updating:** `docker compose pull && docker compose up -d` on the VPS.
- **Security:** only accounts on `trevors.cloud` can start calls (`LIVEKIT_FULL_ACCESS_HOMESERVERS`), and LiveKit won't create rooms on its own (`auto_create: false`). Keep `.env` private.
