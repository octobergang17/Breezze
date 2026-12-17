#!/usr/bin/env bash
set -euo pipefail

image=${1:?pass the locally built Breezze web image}
work=$(mktemp -d)
container=
cleanup() {
    if [[ -n "$container" ]]; then
        docker rm -f "$container" >/dev/null
    fi
    rm -rf "$work"
}
trap cleanup EXIT

if docker run --rm --network none "$image" >"$work/no-password.log" 2>&1; then
    echo 'The preview started without a password' >&2
    exit 1
fi
grep -Fq 'Preview password must be' "$work/no-password.log"

BREEZZE_STAGING_PASSWORD=$(openssl rand -hex 24)
export BREEZZE_STAGING_PASSWORD
container=$(docker run --detach --read-only --tmpfs /tmp --cap-drop=ALL \
    --publish 127.0.0.1::8080 --env BREEZZE_STAGING_PASSWORD "$image")
address=$(docker port "$container" 8080/tcp)
base=http://$address
if ! curl --fail --silent --show-error --retry 15 --retry-all-errors --retry-delay 1 --max-time 3 "$base/health" | grep -Fxq ok; then
    docker logs "$container"
    exit 1
fi

request() {
    local path=$1 expected=$2
    shift 2
    local actual
    actual=$(curl --silent --show-error --max-time 10 --dump-header "$work/headers" \
        --output "$work/body" --write-out '%{http_code}' "$@" "$base$path")
    if [[ "$actual" != "$expected" ]]; then
        echo "$path returned $actual, expected $expected" >&2
        return 1
    fi
    grep -Eiq '^cache-control: private, no-store' "$work/headers"
    printf '%s %s\n' "$actual" "$path"
}

auth=(--user "breezze:$BREEZZE_STAGING_PASSWORD")
for path in / /ready /settings/playback /offline-shell.js /downloads/extension.json /favicon.svg; do
    request "$path" 401 --header 'Accept: text/html'
done
request / 401 --user 'breezze:wrong-password'
request /ready 200 "${auth[@]}"
grep -Fxq ready "$work/body"
request /settings/playback 200 "${auth[@]}" --header 'Accept: text/html'
grep -Fq '<title>Breezze</title>' "$work/body"
asset=$(sed -nE 's@.*src="(/assets/[^"]+\.js)".*@\1@p' "$work/body" | head -n1)
test -n "$asset"
request "$asset" 401
request "$asset" 200 "${auth[@]}"
grep -Eiq '^content-type: (text|application)/javascript' "$work/headers"
request /offline-shell.js 200 "${auth[@]}"
request /downloads/extension.json 200 "${auth[@]}"
archive=$(python3 -c 'import json, sys; from urllib.parse import quote; print(quote(json.load(sys.stdin)["files"]["chrome"], safe=""))' < "$work/body")
request "/downloads/$archive" 401
request "/downloads/$archive" 200 "${auth[@]}"
python3 -m zipfile --test "$work/body"
request /assets/missing.js 404 "${auth[@]}" --header 'Accept: text/html'
request /api/health 404 "${auth[@]}" --header 'Accept: text/html'
