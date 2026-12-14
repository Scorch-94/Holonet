#!/bin/sh
# Starts LiveKit natively with the key and secret from .env. Used by the launchd job.
set -eu
cd "$(dirname "$0")"
set -a
. ./.env
set +a
LIVEKIT_KEYS="${LIVEKIT_KEY}: ${LIVEKIT_SECRET}"
export LIVEKIT_KEYS
exec "$(command -v livekit-server || echo /opt/homebrew/bin/livekit-server)" --config livekit.yaml
