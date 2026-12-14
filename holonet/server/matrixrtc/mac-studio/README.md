# Voice backend on the Mac Studio (instead of a VPS)

This replaces **Steps 1–3** of [`../README.md`](../README.md) when the voice backend runs on the Mac Studio next to Synapse. Steps 0 and 4–7 there stay the same.

| Piece | How it runs here |
|---|---|
| **LiveKit** | Natively (Homebrew + launchd), not in Docker. Docker Desktop runs containers in a VM, so `network_mode: host` and a 100-port UDP range don't work reliably. |
| **lk-jwt-service** | Docker. It only talks over localhost, so Docker is fine. |
| **HTTPS for `rtc.trevors.cloud`** | A new route in whatever already serves `matrix.trevors.cloud` on port 443. No second Caddy. |

> **Status: untested draft.** Every change to the live server needs explicit approval first.

## Before starting: answers that change the ports

1. **Is the TrueNAS test stack behind the same router (same public IP)?** If yes, it already uses 7881 TCP and 50100–50200 UDP. Change `tcp_port` and the port range in `livekit.yaml` (for example 7882 and 50300–50400) and use those numbers below.
2. **What serves 443 on the Mac today?** Caddy, nginx, Traefik, or a Cloudflare tunnel. A Cloudflare tunnel can carry the HTTPS part but **not** the UDP media; the media ports still need forwarding.
3. **CGNAT check:** the router's WAN IP must match https://ifconfig.me. If not, inbound media can't reach the Mac and a VPS is the only option.

## Step 1: DNS

Add an **A record** `rtc.trevors.cloud` → the home's public IP (the same IP `matrix.trevors.cloud` uses).

## Step 2: Router and Mac firewall

Forward to the Mac Studio's LAN IP:

| Port | Protocol | Purpose |
|---|---|---|
| 443 (already forwarded) | TCP | HTTPS, shared with Synapse |
| 7881 | TCP | LiveKit media fallback |
| 50100–50200 | UDP | LiveKit media |

Leave 7880 and 8090 closed; they're local only. If the macOS firewall is on, allow incoming connections for `livekit-server` when macOS asks (System Settings → Network → Firewall → Options).

Also: System Settings → Energy → turn on **Prevent automatic sleeping when the display is off**. A sleeping Mac drops every call.

## Step 3: Install and start

Copy this folder to the Mac Studio, for example `~/holonet-rtc`, then:

```bash
cd ~/holonet-rtc
brew install livekit

cp .env.example .env
openssl rand -hex 32        # paste as LIVEKIT_SECRET in .env
nano .env                   # check SYNAPSE_LOCAL_URL matches the port Synapse publishes

cp ../lk-jwt-appservice.yaml.example lk-jwt-appservice.yaml   # or copy it from the parent folder
openssl rand -hex 32        # paste as as_token
openssl rand -hex 32        # paste as hs_token (a different value)
nano lk-jwt-appservice.yaml

docker compose up -d        # starts lk-jwt-service

# LiveKit as a background service that starts at boot
sed "s#FOLDER#$PWD#g" cloud.trevors.livekit.plist > ~/Library/LaunchAgents/cloud.trevors.livekit.plist
launchctl load ~/Library/LaunchAgents/cloud.trevors.livekit.plist
tail -f livekit.log         # Ctrl+C to stop watching
```

`SYNAPSE_LOCAL_URL` uses `host.docker.internal`, which is the Mac itself as seen from a container. It works when Synapse publishes its client port (usually 8008) on the Mac. If Synapse is only on a Docker network, attach lk-jwt-service to that network and use `http://<synapse container name>:8008` instead.

The `lk-jwt-appservice.yaml` made here is the one Step 4 of the main runbook puts in Synapse's data folder.

A launchd *agent* runs while the Mac's user is logged in. If the Mac Studio isn't set to log in automatically, put the plist in `/Library/LaunchDaemons/` instead and load it with `sudo launchctl load`.

### Add the HTTPS route

Add `rtc.trevors.cloud` to the existing proxy. **Caddy:**

```
rtc.trevors.cloud {
    handle_path /livekit/jwt/* {
        reverse_proxy 127.0.0.1:8090
    }
    handle_path /livekit/sfu/* {
        reverse_proxy 127.0.0.1:7880
    }
    respond 404
}
```

If the proxy itself runs in Docker, `127.0.0.1` is the container, not the Mac: use `host.docker.internal` there.

**nginx** (inside a `server` block for `rtc.trevors.cloud` with its certificate):

```nginx
location /livekit/jwt/ {
    proxy_pass http://127.0.0.1:8090/;
}
location /livekit/sfu/ {
    proxy_pass http://127.0.0.1:7880/;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 3600s;
}
```

### Check it's up

Run these from outside the home network (a phone on mobile data):

```bash
curl -s https://rtc.trevors.cloud/livekit/jwt/healthz   # expect OK
curl -s https://rtc.trevors.cloud/livekit/sfu/          # expect "OK" from LiveKit
```

Then continue with **Step 4** of the main runbook. The `livekit_service_url` there stays `https://rtc.trevors.cloud/livekit/jwt`.

## Managing it

```bash
docker compose restart lk-jwt-service
launchctl unload ~/Library/LaunchAgents/cloud.trevors.livekit.plist   # stop LiveKit
launchctl load ~/Library/LaunchAgents/cloud.trevors.livekit.plist     # start LiveKit
brew upgrade livekit && launchctl kickstart -k gui/$(id -u)/cloud.trevors.livekit  # update
```

## Trade-offs versus a VPS

- Call quality depends on the home upload speed. Each person in a call takes roughly 50–100 kbps of upload per listener for voice, much more for video.
- The home IP is exposed to call participants for media.
- The Mac has to stay awake and online.
