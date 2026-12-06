#!/usr/bin/env bash
# Fixes "ghost" call participants on a test stack created before this fix.
#
# Recent Synapse requires a login to send a delayed "leave" on someone's behalf, so lk-jwt-service
# must be registered with Synapse as an application service. This creates the registration, wires
# it into Synapse and lk-jwt-service, and restarts both. Safe to run more than once.
#
# Usage: sudo bash patch-appservice.sh /mnt/<pool>/holonet-test

set -euo pipefail
BASE_DIR="${1:?Usage: sudo bash patch-appservice.sh /mnt/<pool>/holonet-test}"
HS="$BASE_DIR/synapse/homeserver.yaml"
COMPOSE="$BASE_DIR/compose.yaml"
REG="$BASE_DIR/appservice/lk-jwt.yaml"
MATRIX_DOMAIN=$(sed -n 's/^server_name: "\(.*\)"/\1/p' "$HS")
echo "Test server: $MATRIX_DOMAIN"

secret() {
    if command -v openssl >/dev/null; then openssl rand -hex 32; else head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; fi
}

if [[ ! -f "$REG" ]]; then
    mkdir -p "$BASE_DIR/appservice"
    # Escape dots so the regex matches only this server's users
    DOMAIN_RE=${MATRIX_DOMAIN//./\\\\.}
    cat >"$REG" <<REGEOF
# lk-jwt-service as an application service, so it can send a member's delayed "leave"
# when their connection drops. Contains secrets.
id: matrix-rtc-authorisation-service
as_token: "$(secret)"
hs_token: "$(secret)"
sender_localpart: _lk_jwt_service
namespaces:
    users:
        - exclusive: false
          regex: "@.*:$DOMAIN_RE"
# No events need to be pushed to the service
url: null
rate_limited: false
# Lets the service check room membership without joining rooms (MSC4502)
io.element.msc4502.scopes:
    - "urn:matrix:client:io.element.msc4502:rooms:is_joined"
REGEOF
    # Read by Synapse (UID 991) and lk-jwt-service
    chmod 644 "$REG"
    echo "Created $REG"
fi

python3 - "$HS" "$COMPOSE" "$MATRIX_DOMAIN" <<'PY'
import sys
hs, compose, domain = sys.argv[1:]

s = open(hs).read()
if "app_service_config_files" not in s:
    s = s.replace("experimental_features:\n", "experimental_features:\n    msc4502_enabled: true # membership checks for app services\n", 1)
    s += "\n# lk-jwt-service, registered so it can send delayed leaves for members\napp_service_config_files:\n    - /appservice/lk-jwt.yaml\n"
    open(hs, "w").write(s)
    print("Synapse: app service registered")

c = open(compose).read()
if "LIVEKIT_AS_REGISTRATION_FILE" not in c:
    import re
    m = re.search(r"^ +- (.+)/synapse:/data$", c, re.M)  # BASE_DIR as written in compose.yaml
    assert m, "could not find the Synapse volume in compose.yaml"
    base = m.group(1)
    mount = f"            - {base}/appservice/lk-jwt.yaml:/appservice/lk-jwt.yaml:ro\n"

    # Synapse: add the registration next to its data volume
    anchor = f"            - {base}/synapse:/data\n"
    assert anchor in c, "could not find the Synapse volume in compose.yaml"
    c = c.replace(anchor, anchor + mount, 1)

    # lk-jwt-service: environment and volume
    env_anchor = c.index("            LIVEKIT_FULL_ACCESS_HOMESERVERS:")
    env_end = c.index("\n", env_anchor) + 1
    env = (
        '            LIVEKIT_AS_REGISTRATION_FILE: "/appservice/lk-jwt.yaml"\n'
        f'            LIVEKIT_HS_SERVER_NAME: "{domain}"\n'
    )
    c = c[:env_end] + env + c[env_end:]
    ports_anchor = c.index('            - "127.0.0.1:8090:8080"\n')
    ports_end = ports_anchor + len('            - "127.0.0.1:8090:8080"\n')
    c = c[:ports_end] + "        volumes:\n" + mount + c[ports_end:]
    open(compose, "w").write(c)
    print("lk-jwt-service: running as an app service")
PY

docker compose -f "$COMPOSE" up -d synapse lk-jwt-service
echo "Done. Wait about 20 seconds, then check: sudo docker logs holonet-test-lk-jwt 2>&1 | tail -n 15"
