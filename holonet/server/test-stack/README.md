# Holonet voice test stack (TrueNAS)

A throwaway copy of the planned voice setup for trying calls end to end **without touching trevors.cloud**. It runs its own Synapse with its own server name and test accounts, and has federation switched off, so it can't interact with the real server.

| Container | Role |
|---|---|
| `holonet-test-synapse` | Test Matrix server (latest Synapse, so it also tests the upgrade target) |
| `holonet-test-postgres` | Its database (PostgreSQL, the setup planned for production) |
| `holonet-test-livekit` | Call media server |
| `holonet-test-lk-jwt` | Call access tokens for test-server accounts only |
| `holonet-test-caddy` | HTTPS with automatic certificates, and `.well-known` |

Everything lives in one folder you choose. Deleting that folder removes the whole test server.

> **Status: untested draft.** The script and configs are syntax-checked, but haven't been run on TrueNAS yet.

---

## What you need

- **TrueNAS SCALE 24.10 ("Electric Eel") or newer.** Those versions run apps on Docker. Older versions used Kubernetes, and this won't work there.
- **Two DNS names** pointing at your home's public IP (A records). The defaults are:
  - `matrix-test.trevors.cloud`
  - `rtc-test.trevors.cloud`

  Subdomains of trevors.cloud need adding by whoever manages that domain's DNS. Any other domain you control works too; the script asks which names to use.
- **Port forwarding on your router** to the TrueNAS box's LAN IP:

  | External port | → TrueNAS port | Protocol | Purpose |
  |---|---|---|---|
  | 80 | 8080 | TCP | Certificate issuance |
  | 443 | 8443 | TCP | HTTPS |
  | 7881 | 7881 | TCP | Call media fallback |
  | 50100–50200 | 50100–50200 | UDP | Call media |

  The odd mapping (80→8080, 443→8443) is because TrueNAS's own web interface already uses 80 and 443.

> ⚠️ **Same network as the Mac Studio?** If this TrueNAS is behind the same router and public IP as the production server, external 80/443 already go to the Mac Studio and can't be forwarded here too. Stop and say so; the plan needs adjusting.
>
> ⚠️ **CGNAT:** if your ISP uses carrier-grade NAT, inbound port forwarding won't work at all. A quick check: if the "WAN IP" in your router's status page doesn't match what https://ifconfig.me shows, you're behind CGNAT.

---

## Step 1: Make a folder for it

In the TrueNAS web UI (**Datasets → Add Dataset**), create a dataset for the test stack, for example `holonet-test` on your pool. Set **Dataset Preset** to **Generic**, not Apps or SMB: PostgreSQL and Synapse need ordinary Linux file permissions, which the ACL-based presets can block. Its path will be something like `/mnt/tank/holonet-test`.

## Step 2: Get the script onto TrueNAS

Open **System → Shell** in the TrueNAS UI (or SSH in), then:

```bash
cd /tmp
curl -fsSLO https://raw.githubusercontent.com/Scorch-94/Holonet/holonet/holonet/server/test-stack/setup.sh
```

## Step 3: Run it

```bash
sudo bash setup.sh /mnt/tank/holonet-test
```

Use your real dataset path. The script:

1. Asks for the two domain names (press Enter to accept the defaults) and an optional email for certificate notices.
2. Generates every password and secret, and writes the configs into the folder.
3. Starts the five containers.
4. Creates two test accounts, `admin` and `tester`, and prints their passwords. They're also saved in `credentials.txt` in the folder.

The first start downloads the images and gets the certificates, so give it a few minutes.

## Step 4: Check it's working

```bash
curl -s https://matrix-test.trevors.cloud/.well-known/matrix/client
curl -s https://matrix-test.trevors.cloud/_matrix/client/versions | head -c 200
curl -s https://rtc-test.trevors.cloud/livekit/jwt/healthz
docker ps --filter name=holonet-test
```

The first three should return JSON or OK. Run them from a machine **outside** your network, such as a phone on mobile data, to prove the port forwarding works. All five containers should show `Up`.

If something fails, look at the logs: `docker logs holonet-test-caddy` (certificates), `docker logs holonet-test-synapse`, and so on.

## Step 5: Test a call

1. Open Holonet (or Element Desktop) → sign in → **Edit** the homeserver → `https://matrix-test.trevors.cloud` → log in as `admin`.
2. On a second device, ideally Element X on a phone using **mobile data**, log in as `tester` on the same server.
3. As `admin`, create a room and invite `tester`.
4. Start a call in the room, and have `tester` join. Test the drop-in behavior: leave, rejoin, start the call alone, and check that participants show and disappear correctly.

What to report back: did both sides hear each other, did joining and leaving update within a few seconds, and did any "ghost" participants stay after leaving?

---

## Pausing and removing

```bash
# Stop (keeps everything)
docker compose -f /mnt/tank/holonet-test/compose.yaml down

# Start again
docker compose -f /mnt/tank/holonet-test/compose.yaml up -d

# Remove completely
docker compose -f /mnt/tank/holonet-test/compose.yaml down
sudo rm -rf /mnt/tank/holonet-test
```

Then remove the router port forwards.

## Notes

- These containers are started from the shell, so they **won't appear in the TrueNAS Apps screen**. That's normal; manage them with the commands above.
- Passwords and secrets are only in the folder on TrueNAS, never in the repo. Keep `credentials.txt` private.
- Once a call works here, the same Synapse and LiveKit settings carry over to the trevors.cloud runbook in `../matrixrtc/`.
