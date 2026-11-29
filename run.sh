#!/usr/bin/env bash
# Breezze local development launcher (Linux/macOS/WSL).
# Requires Python 3.10+ with ytmusicapi installed, npm dependencies installed.
set -euo pipefail
cd "$(dirname "$0")"
command -v python3 >/dev/null || { echo "Python3 is required." >&2; exit 1; }
command -v npm >/dev/null || { echo "npm is required." >&2; exit 1; }
python3 -c 'import ytmusicapi' >/dev/null 2>&1 || {
  echo "Install bridge dependencies: python3 -m pip install -r services/ytmusicapi_gateway/requirements.txt" >&2
  exit 1
}
test -d node_modules || { echo "Install web dependencies first: npm install" >&2; exit 1; }
python3 -m services.ytmusicapi_gateway.server &
GATEWAY_PID=$!
cleanup() { kill "$GATEWAY_PID" 2>/dev/null || true; wait "$GATEWAY_PID" 2>/dev/null || true; }
trap cleanup EXIT INT TERM
npm run dev
