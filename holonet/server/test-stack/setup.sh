#!/usr/bin/env bash
# Holonet voice test stack: a throwaway Synapse + PostgreSQL + LiveKit + lk-jwt-service + Caddy,
# isolated from trevors.cloud (own server name, federation off). Written for a TrueNAS SCALE
# shell (24.10 or newer, which runs apps on Docker), but works on any Linux host with Docker.
#
# Usage:
#   sudo bash setup.sh /mnt/<pool>/apps/holonet-test            # write config and start
#   sudo bash setup.sh /mnt/<pool>/apps/holonet-test --no-start # only write config
#
# Settings can be given as environment variables, otherwise the script asks:
#   MATRIX_DOMAIN (default matrix-test.trevors.cloud)  RTC_DOMAIN (default rtc-test.trevors.cloud)
#   ACME_EMAIL (optional, for certificate expiry notices)

set -euo pipefail

BASE_DIR="${1:-}"
START=yes
[[ "${2:-}" == "--no-start" ]] && START=no

if [[ -z "$BASE_DIR" ]]; then
    echo "Usage: sudo bash setup.sh /mnt/<pool>/apps/holonet-test [--no-start]" >&2
    exit 1
fi
if [[ -e "$BASE_DIR/compose.yaml" ]]; then
    echo "$BASE_DIR already has a test stack. Remove it first (see README) or pick another folder." >&2
    exit 1
fi

ask() { # ask VAR "question" default
    local var=$1 question=$2 default=$3 answer
    if [[ -n "${!var:-}" ]]; then return; fi
    if [[ -t 0 ]]; then
        read -r -p "$question [$default]: " answer
        printf -v "$var" '%s' "${answer:-$default}"
    else
        printf -v "$var" '%s' "$default"
    fi
}
ask MATRIX_DOMAIN "Test Matrix server domain" "matrix-test.trevors.cloud"
ask RTC_DOMAIN "Test call server domain" "rtc-test.trevors.cloud"
ask ACME_EMAIL "Email for certificate notices (optional)" ""

secret() {
    if command -v openssl >/dev/null; then openssl rand -hex 32; else head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; fi
}
PG_PASSWORD=$(secret)
REG_SECRET=$(secret)
MACAROON_SECRET=$(secret)
FORM_SECRET=$(secret)
LIVEKIT_KEY=holonet
LIVEKIT_SECRET=$(secret)
AS_TOKEN=$(secret)
HS_TOKEN=$(secret)
ADMIN_PASSWORD=$(secret | cut -c1-20)
TESTER_PASSWORD=$(secret | cut -c1-20)

echo "Writing config to $BASE_DIR"
mkdir -p "$BASE_DIR"/{synapse,postgres,appservice,caddy/data,caddy/config}

# ---------- Synapse ----------
cat >"$BASE_DIR/synapse/homeserver.yaml" <<EOF
# Holonet TEST server. Isolated from trevors.cloud: own server name, federation off.
server_name: "$MATRIX_DOMAIN"
public_baseurl: "https://$MATRIX_DOMAIN/"
pid_file: /data/homeserver.pid

listeners:
    - port: 8008
      type: http
      tls: false
      x_forwarded: true
      bind_addresses: ["0.0.0.0"]
      resources:
          - names: [client, openid]
            compress: false

database:
    name: psycopg2
    args:
        user: synapse
        password: "$PG_PASSWORD"
        database: synapse
        host: postgres
        cp_min: 5
        cp_max: 10

media_store_path: /data/media_store
signing_key_path: /data/signing.key
report_stats: false

# Accounts are created with the setup script, not open registration
enable_registration: false
registration_shared_secret: "$REG_SECRET"
macaroon_secret_key: "$MACAROON_SECRET"
form_secret: "$FORM_SECRET"

# No federation: this server never talks to trevors.cloud or anyone else. The "openid"
# listener resource above still lets lk-jwt-service check who is joining a call.
federation_domain_whitelist: []
trusted_key_servers: []

# ---- MatrixRTC (same settings planned for trevors.cloud) ----
experimental_features:
    msc4502_enabled: true # membership checks for app services
    msc3266_enabled: true
    msc4222_enabled: true
    msc4140_enabled: true
    msc4143_enabled: true

max_event_delay_duration: 24h

matrix_rtc:
    transports:
        - type: livekit
          livekit_service_url: "https://$RTC_DOMAIN/livekit/jwt"

rc_message:
    per_second: 0.5
    burst_count: 30

rc_delayed_event_mgmt:
    per_second: 1
    burst_count: 20

# lk-jwt-service, registered so it can send delayed leaves for members
app_service_config_files:
    - /appservice/lk-jwt.yaml
EOF

# ---------- lk-jwt-service app service registration ----------
# Recent Synapse requires a login to send a delayed "leave" on someone's behalf, so
# lk-jwt-service is registered as an application service.
DOMAIN_RE=${MATRIX_DOMAIN//./\\\\.}
cat >"$BASE_DIR/appservice/lk-jwt.yaml" <<EOF
id: matrix-rtc-authorisation-service
as_token: "$AS_TOKEN"
hs_token: "$HS_TOKEN"
sender_localpart: _lk_jwt_service
namespaces:
    users:
        - exclusive: false
          regex: "@.*:$DOMAIN_RE"
url: null
rate_limited: false
io.element.msc4502.scopes:
    - "urn:matrix:client:io.element.msc4502:rooms:is_joined"
EOF
chmod 644 "$BASE_DIR/appservice/lk-jwt.yaml"

# ---------- LiveKit ----------
cat >"$BASE_DIR/livekit.yaml" <<EOF
port: 7880
bind_addresses:
    - "127.0.0.1"
rtc:
    tcp_port: 7881
    port_range_start: 50100
    port_range_end: 50200
    use_external_ip: true
room:
    auto_create: false
webhook:
    api_key: $LIVEKIT_KEY
    urls:
        - http://127.0.0.1:8090/sfu_webhook
logging:
    level: info
EOF

# ---------- Caddy ----------
# Listens on 8080/8443 because TrueNAS's own web UI uses 80/443.
# The router forwards external 80 -> 8080 and 443 -> 8443.
EMAIL_LINE=""
[[ -n "$ACME_EMAIL" ]] && EMAIL_LINE="    email $ACME_EMAIL"
cat >"$BASE_DIR/Caddyfile" <<EOF
{
    http_port 8080
    https_port 8443
$EMAIL_LINE
}

$MATRIX_DOMAIN {
    handle /.well-known/matrix/client {
        header Content-Type application/json
        header Access-Control-Allow-Origin *
        respond "{\"m.homeserver\":{\"base_url\":\"https://$MATRIX_DOMAIN\"},\"org.matrix.msc4143.rtc_foci\":[{\"type\":\"livekit\",\"livekit_service_url\":\"https://$RTC_DOMAIN/livekit/jwt\"}]}" 200
    }
    # Lets lk-jwt-service find this server on port 443 when it checks who is joining a call
    handle /.well-known/matrix/server {
        header Content-Type application/json
        respond "{\"m.server\":\"$MATRIX_DOMAIN:443\"}" 200
    }
    handle /_matrix/* {
        reverse_proxy 127.0.0.1:18008
    }
    handle /_synapse/client/* {
        reverse_proxy 127.0.0.1:18008
    }
    handle {
        respond 404
    }
}

$RTC_DOMAIN {
    handle_path /livekit/jwt/* {
        reverse_proxy 127.0.0.1:8090
    }
    handle_path /livekit/sfu/* {
        reverse_proxy 127.0.0.1:7880
    }
    respond 404
}
EOF

# ---------- Compose ----------
cat >"$BASE_DIR/compose.yaml" <<EOF
# Holonet voice TEST stack. All data lives under $BASE_DIR.
name: holonet-test

services:
    postgres:
        image: postgres:16-alpine
        container_name: holonet-test-postgres
        restart: unless-stopped
        environment:
            POSTGRES_USER: synapse
            POSTGRES_PASSWORD: "$PG_PASSWORD"
            POSTGRES_DB: synapse
            # Synapse requires C collation
            POSTGRES_INITDB_ARGS: "--encoding=UTF-8 --lc-collate=C --lc-ctype=C"
        volumes:
            - $BASE_DIR/postgres:/var/lib/postgresql/data
        healthcheck:
            test: ["CMD-SHELL", "pg_isready -U synapse"]
            interval: 5s
            timeout: 5s
            retries: 20

    synapse:
        image: matrixdotorg/synapse:latest
        container_name: holonet-test-synapse
        restart: unless-stopped
        depends_on:
            postgres:
                condition: service_healthy
        environment:
            SYNAPSE_CONFIG_PATH: /data/homeserver.yaml
        volumes:
            - $BASE_DIR/synapse:/data
            - $BASE_DIR/appservice/lk-jwt.yaml:/appservice/lk-jwt.yaml:ro
        ports:
            - "127.0.0.1:18008:8008"

    livekit:
        image: livekit/livekit-server:latest
        container_name: holonet-test-livekit
        command: --config /etc/livekit.yaml
        restart: unless-stopped
        network_mode: host
        environment:
            LIVEKIT_KEYS: "$LIVEKIT_KEY: $LIVEKIT_SECRET"
        volumes:
            - $BASE_DIR/livekit.yaml:/etc/livekit.yaml:ro

    lk-jwt-service:
        image: ghcr.io/element-hq/lk-jwt-service:latest
        container_name: holonet-test-lk-jwt
        restart: unless-stopped
        environment:
            LIVEKIT_JWT_BIND: ":8080"
            LIVEKIT_URL: "wss://$RTC_DOMAIN/livekit/sfu"
            LIVEKIT_KEY: "$LIVEKIT_KEY"
            LIVEKIT_SECRET: "$LIVEKIT_SECRET"
            LIVEKIT_FULL_ACCESS_HOMESERVERS: "$MATRIX_DOMAIN"
            # Talk to Synapse directly: most home routers drop a machine's connections to its own public IP
            LIVEKIT_CS_API_URL_OVERRIDES: "$MATRIX_DOMAIN=http://synapse:8008"
            LIVEKIT_AS_REGISTRATION_FILE: "/appservice/lk-jwt.yaml"
            LIVEKIT_HS_SERVER_NAME: "$MATRIX_DOMAIN"
        ports:
            - "127.0.0.1:8090:8080"
        volumes:
            - $BASE_DIR/appservice/lk-jwt.yaml:/appservice/lk-jwt.yaml:ro

    caddy:
        image: caddy:2
        container_name: holonet-test-caddy
        restart: unless-stopped
        network_mode: host
        volumes:
            - $BASE_DIR/Caddyfile:/etc/caddy/Caddyfile:ro
            - $BASE_DIR/caddy/data:/data
            - $BASE_DIR/caddy/config:/config
EOF

cat >"$BASE_DIR/credentials.txt" <<EOF
Holonet test server: https://$MATRIX_DOMAIN
admin   / $ADMIN_PASSWORD   (@admin:$MATRIX_DOMAIN, server admin)
tester  / $TESTER_PASSWORD   (@tester:$MATRIX_DOMAIN)
EOF
chmod 600 "$BASE_DIR/credentials.txt" "$BASE_DIR/synapse/homeserver.yaml" "$BASE_DIR/compose.yaml"

if [[ "$START" == no ]]; then
    echo "Config written (not started). Next: see README, step 4."
    exit 0
fi

echo "Generating the Synapse signing key"
docker run --rm -v "$BASE_DIR/synapse:/data" --entrypoint generate_signing_key \
    matrixdotorg/synapse:latest -o /data/signing.key
# Synapse runs as UID 991 inside its container
chown -R 991:991 "$BASE_DIR/synapse"

echo "Starting the stack"
docker compose -f "$BASE_DIR/compose.yaml" up -d

echo "Waiting for Synapse to come up"
for _ in $(seq 1 60); do
    if docker exec holonet-test-synapse curl -fsS http://localhost:8008/health >/dev/null 2>&1; then break; fi
    sleep 3
done

echo "Creating test accounts"
docker exec holonet-test-synapse register_new_matrix_user -c /data/homeserver.yaml \
    -u admin -p "$ADMIN_PASSWORD" -a http://localhost:8008
docker exec holonet-test-synapse register_new_matrix_user -c /data/homeserver.yaml \
    -u tester -p "$TESTER_PASSWORD" --no-admin http://localhost:8008

echo
echo "Done. Logins are in $BASE_DIR/credentials.txt"
cat "$BASE_DIR/credentials.txt"
