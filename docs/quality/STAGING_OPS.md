# Staging operations notes (Breezze V8 gateway)

These are practical next steps after the local observability foundations (rate-limit headers, `/metrics`, cache stats). Nothing here claims a live production deployment.

## 1. Shared Redis quota (multi-replica)

The gateway already supports an atomic shared token bucket via `BREEZZE_QUOTA_REDIS_URL`.

```bash
# Example (staging Redis)
export BREEZZE_QUOTA_REDIS_URL="rediss://default:PASSWORD@your-redis-host:6379/0"
export BREEZZE_REQUIRE_SHARED_QUOTA=1   # fail closed if Redis is unreachable
export BREEZZE_GATEWAY_REQUESTS_PER_MINUTE=300
export BREEZZE_GATEWAY_REQUEST_BURST=60
```

- All replicas share one namespace (`breezze:quota:v1` by default).
- `/ready` returns 503 when the shared quota backend is unreachable.
- Health remains 200 so orchestrators can distinguish “process up” from “quota ready”.

Test isolation before promoting: run two gateway processes against the same Redis and confirm the combined rate is enforced.

## 2. Optional Sentry (error tracking)

The gateway accepts an optional DSN. When present it captures exceptions with aggressive redaction.

```bash
export SENTRY_DSN="https://...@o....ingest.sentry.io/..."
export SENTRY_ENVIRONMENT="staging"   # optional
export SENTRY_TRACES_SAMPLE_RATE="0"  # keep off until you need performance data
```

Rules already enforced in code:
- Never send request paths that contain query strings, video IDs, or tokens.
- Never send response bodies, headers, or cookies.
- Only the exception type, a generic message, and high-level route category are recorded.

If the `sentry-sdk` package is not installed the gateway continues to run normally.

## 3. Synthetic monitoring & alerts

Recommended external checks (any monitoring provider):

| Check | Expected | Alert when |
|-------|----------|------------|
| `GET /health` | 200 + `"ok": true` | non-200 or missing `ok` |
| `GET /ready` | 200 + `"ready": true` | 503 for > 2 minutes |
| `GET /metrics` | 200 + `requestsTotal` present | non-200 |
| Simple public home | 200 from `/v1/home` | sustained 5xx or latency > 3 s |

Alert on:
- Elevated 429 / 503 ratio from `/metrics`
- Shared quota becoming unavailable
- Cache hit ratio collapsing unexpectedly (possible upstream change)

## 4. Local verification checklist

```sh
python -m services.ytmusicapi_gateway.server

curl -s http://127.0.0.1:8765/health | jq
curl -s http://127.0.0.1:8765/ready | jq
curl -s http://127.0.0.1:8765/metrics | jq
curl -sI http://127.0.0.1:8765/v1/home | grep -i ratelimit
curl -s http://127.0.0.1:8765/v1/catalog-status | jq .metadataCache
```

## 5. Still required before any public edge

- Authenticated HTTPS edge (identity, CORS, WAF, per-IP / per-account limits)
- Two real-user RLS isolation tests on Supabase
- Secret scanning + dependency SBOM in CI
- Real device playback verification (web + mobile shells)
- Documented rollback and incident response

Keep the release freeze until those gates have evidence.
