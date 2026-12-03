#!/usr/bin/env bash
set -euo pipefail
# Disposable database containers, synthetic data only.
work="$(mktemp -d)"
original="breezze-recovery-original"
restored="breezze-recovery-restored"
volume="breezze-recovery-volume"
cleanup() {
  docker rm -f "$original" "$restored" >/dev/null 2>&1 || true
  docker volume rm "$volume" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT
pw="$(openssl rand -hex 24)"
echo "::add-mask::$pw"
wait_for_breezze_database() {
  local container="$1" attempt
  # The image bootstraps over a Unix socket before POSTGRES_DB exists.
  # Wait for a successful query over TCP on the actual target database.
  for attempt in {1..45}; do
    if docker exec "$container" sh -c '
      PGPASSWORD="$POSTGRES_PASSWORD" psql -X -w -h 127.0.0.1 -U postgres -d breezze -Atqc "select 1"
    ' >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  printf 'Database breezze never became queryable in %s\n' "$container" >&2
  return 1
}
docker run -d --name "$original" -e POSTGRES_PASSWORD="$pw" -e POSTGRES_DB=breezze postgres:17-bookworm
wait_for_breezze_database "$original"
docker exec -i "$original" psql -v ON_ERROR_STOP=1 -U postgres -d breezze <<'SQL'
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create role anon nologin;
create role authenticated nologin;
SQL
docker exec -i "$original" psql -v ON_ERROR_STOP=1 -U postgres -d breezze < sql/breezze_library_snapshots_rls.sql
docker exec -i "$original" psql -v ON_ERROR_STOP=1 -U postgres -d breezze <<'SQL'
insert into auth.users values ('04bd3925-5ac6-40a7-ad32-3013378e25ab');
insert into public.breezze_library_snapshots(user_id,document) values ('04bd3925-5ac6-40a7-ad32-3013378e25ab','{"version":2,"activeId":"fixture","profiles":[{"id":"fixture","name":"Recovery fixture"}]}');
SQL
expected="$(docker exec "$original" psql -At -U postgres -d breezze -c 'select md5(row_to_json(s)::text) from public.breezze_library_snapshots s')"
docker exec -u postgres "$original" pg_basebackup -D /tmp/breezze-backup -Fp -Xs -c fast
docker exec -u postgres "$original" pg_verifybackup /tmp/breezze-backup
docker cp "$original:/tmp/breezze-backup" "$work/backup"
docker stop "$original" >/dev/null
docker volume create "$volume" >/dev/null
docker run --rm -v "$volume:/restore" -v "$work/backup:/backup:ro" postgres:17-bookworm bash -c 'cp -a /backup/. /restore/ && chown -R postgres:postgres /restore && chmod 700 /restore'
docker run -d --name "$restored" -v "$volume:/var/lib/postgresql/data" -e POSTGRES_PASSWORD="$pw" postgres:17-bookworm
wait_for_breezze_database "$restored"
actual="$(docker exec "$restored" psql -At -U postgres -d breezze -c 'select md5(row_to_json(s)::text) from public.breezze_library_snapshots s')"
test "$actual" = "$expected"
test "$(docker exec "$restored" psql -At -U postgres -d breezze -c "select relrowsecurity and relforcerowsecurity from pg_class where oid='public.breezze_library_snapshots'::regclass")" = t
test "$(docker exec "$restored" psql -At -U postgres -d breezze -c "select count(*) from pg_policies where tablename='breezze_library_snapshots'")" = 4
echo 'Physical backup checksum, restored document equality and RLS policy restoration passed.'
