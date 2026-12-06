#!/usr/bin/env bash
# Fixes "OpenIDUserInfo ... Connection refused" in lk-jwt-service on a test stack created before
# this fix. lk-jwt-service runs on the same machine as Synapse, and most home routers drop a
# machine's connections to its own public IP. This points lk-jwt-service straight at the Synapse
# container instead. Safe to run more than once.
#
# Usage: sudo bash patch-jwt-direct.sh /mnt/<pool>/holonet-test

set -euo pipefail
BASE_DIR="${1:?Usage: sudo bash patch-jwt-direct.sh /mnt/<pool>/holonet-test}"
COMPOSE="$BASE_DIR/compose.yaml"
MATRIX_DOMAIN=$(sed -n 's/^server_name: "\(.*\)"/\1/p' "$BASE_DIR/synapse/homeserver.yaml")
echo "Test server: $MATRIX_DOMAIN"

python3 - "$COMPOSE" "$MATRIX_DOMAIN" <<'PY'
import sys
compose, domain = sys.argv[1:]
s = open(compose).read()
if "LIVEKIT_CS_API_URL_OVERRIDES" in s:
    print("Already patched")
    sys.exit(0)
anchor = "            LIVEKIT_FULL_ACCESS_HOMESERVERS:"
line_end = s.index("\n", s.index(anchor)) + 1
override = f'            LIVEKIT_CS_API_URL_OVERRIDES: "{domain}=http://synapse:8008"\n'
s = s[:line_end] + override + s[line_end:]
open(compose, "w").write(s)
print("lk-jwt-service now talks to Synapse directly")
PY

docker compose -f "$COMPOSE" up -d lk-jwt-service
echo "Done. Wait about 10 seconds, then try the call again."
