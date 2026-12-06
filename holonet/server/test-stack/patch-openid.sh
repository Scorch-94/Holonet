#!/usr/bin/env bash
# Fixes OPEN_ID_ERROR on a test stack created before this fix: lets lk-jwt-service verify
# who is joining a call. Safe to run more than once.
#
# Usage: sudo bash patch-openid.sh /mnt/<pool>/holonet-test

set -euo pipefail
BASE_DIR="${1:?Usage: sudo bash patch-openid.sh /mnt/<pool>/holonet-test}"
HS="$BASE_DIR/synapse/homeserver.yaml"
CADDY="$BASE_DIR/Caddyfile"

MATRIX_DOMAIN=$(sed -n 's/^server_name: "\(.*\)"/\1/p' "$HS")
echo "Test server: $MATRIX_DOMAIN"

python3 - "$HS" "$CADDY" "$MATRIX_DOMAIN" <<'PY'
import sys
hs, caddy, domain = sys.argv[1:]

s = open(hs).read()
if "names: [client, openid]" not in s:
    s = s.replace("names: [client]", "names: [client, openid]")
    open(hs, "w").write(s)
    print("Synapse: OpenID endpoint enabled")

c = open(caddy).read()
if "/.well-known/matrix/server" not in c:
    block = (
        "    handle /.well-known/matrix/server {\n"
        "        header Content-Type application/json\n"
        f'        respond "{{\\"m.server\\":\\"{domain}:443\\"}}" 200\n'
        "    }\n"
    )
    c = c.replace("    handle /_matrix/* {", block + "    handle /_matrix/* {", 1)
    open(caddy, "w").write(c)
    print("Caddy: .well-known/matrix/server added")
PY

docker restart holonet-test-synapse holonet-test-caddy >/dev/null
echo "Restarted Synapse and Caddy. Wait about 20 seconds, then try the call again."
