#!/bin/sh
set -eu
umask 077

password=${BREEZZE_STAGING_PASSWORD:-}
if [ "${#password}" -lt 24 ] || [ "${#password}" -gt 72 ]; then
    echo 'Preview password must be 24 to 72 bytes for bcrypt' >&2
    exit 1
fi
case "$password" in
    *'
'*)
        echo 'Preview password cannot contain line breaks' >&2
        exit 1
        ;;
esac
case "$PORT" in
    ''|*[!0-9]*|??????*)
        echo 'PORT must be an integer from 1024 through 65535' >&2
        exit 1
        ;;
esac
if [ "$PORT" -lt 1024 ] || [ "$PORT" -gt 65535 ]; then
    echo 'PORT must be an integer from 1024 through 65535' >&2
    exit 1
fi

test -s /usr/share/nginx/html/index.html
test -s /usr/share/nginx/html/offline-shell.js
test -s /usr/share/nginx/html/ready.txt
auth_file=$(mktemp /tmp/breezze-auth.XXXXXX)
nginx_config=$(mktemp /tmp/breezze-nginx.XXXXXX)
printf '%s\n' "$password" | htpasswd -i -B -C 10 -c "$auth_file" breezze
unset password BREEZZE_STAGING_PASSWORD
sed -e "s/__PORT__/$PORT/g" -e "s|__AUTH_FILE__|$auth_file|g" /etc/breezze-preview.conf > "$nginx_config"
exec nginx -c "$nginx_config" -g 'daemon off;'
