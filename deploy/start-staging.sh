#!/bin/sh
set -eu
umask 077
# Fail closed. This is an operator-only preview, never an end-user login.
if [ "${#BREEZZE_STAGING_PASSWORD}" -lt 24 ]; then
    echo 'Staging password must contain at least 24 characters' >&2
    exit 1
fi
case "$PORT" in *[!0-9]*|'') exit 1;; esac
if [ "$PORT" -lt 1024 ] || [ "$PORT" -gt 65535 ] || [ "$PORT" -eq 8765 ]; then exit 1; fi
printf '%s\n' "$BREEZZE_STAGING_PASSWORD" | htpasswd -i -B -c /tmp/breezze.htpasswd breezze >/dev/null
unset BREEZZE_STAGING_PASSWORD
sed "s/__PORT__/$PORT/g" /app/nginx-staging.conf >/tmp/breezze-nginx.conf
nginx -t -c /tmp/breezze-nginx.conf
BREEZZE_GATEWAY_HOST=127.0.0.1 BREEZZE_GATEWAY_PORT=8765 python -m services.ytmusicapi_gateway.server &
gateway=$!
nginx -c /tmp/breezze-nginx.conf -g 'daemon off;' &
edge=$!
cleanup() { kill "$gateway" "$edge" 2>/dev/null || true; wait "$gateway" "$edge" 2>/dev/null || true; }
trap cleanup EXIT
trap 'exit 0' TERM INT
while kill -0 "$gateway" 2>/dev/null && kill -0 "$edge" 2>/dev/null; do sleep 1; done
exit 1
