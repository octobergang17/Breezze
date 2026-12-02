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

## 3. Firewall & edge protection (required before any public exposure)

The gateway is **loopback-only by design**. Never bind it to `0.0.0.0` or a public interface. All public traffic must go through an authenticated HTTPS edge (Cloudflare, nginx, Caddy, etc.).

### 3.1 Host firewall (ufw example – Ubuntu/Debian)

Run these on the machine that hosts the gateway (or the private backend network):

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing

# Allow SSH (adjust port if needed)
sudo ufw allow 22/tcp

# Allow only the private/internal interface if you have one
# sudo ufw allow from 10.0.0.0/8 to any port 8765
# sudo ufw allow from 172.16.0.0/12 to any port 8765
# sudo ufw allow from 192.168.0.0/16 to any port 8765

# Explicitly deny public access to the gateway port
sudo ufw deny 8765/tcp

sudo ufw enable
sudo ufw status verbose
```

The gateway process itself already refuses non-loopback `Host` headers and cross-site requests. The OS firewall is the second line of defence.

### 3.2 Cloudflare WAF / Rate Limiting (recommended edge)

Put Cloudflare (or equivalent) in front of any public domain that eventually talks to the gateway.

Suggested starting rules:

| Rule | Match | Action |
|------|-------|--------|
| Block non-GET to API | Method ≠ GET on `/api/*` or `/v1/*` | Block |
| Rate limit by IP | Path contains `/v1/` | 120 requests / minute per IP → Challenge or Block |
| Challenge suspicious bots | Known bad bots / high threat score | Managed Challenge |
| Block empty User-Agent on API | User-Agent empty + path starts with `/v1/` | Block |
| Protect health endpoints | `/health` or `/ready` | Allow only from your monitoring IPs or higher rate limit |

Also enable:
- Bot Fight Mode / Super Bot Fight Mode
- Managed WAF ruleset (Cloudflare Managed Ruleset)
- HTTP DDoS protection (always on)

Never point Cloudflare origin directly at the unauthenticated Python gateway. Put a small authenticated proxy or Cloudflare Worker in between that verifies identity / tokens before forwarding to the private gateway.

### 3.3 Application-level protections already present

- Loopback `Host` header enforcement
- Allowed Origin allow-list
- `Sec-Fetch-Site: cross-site` rejection
- Process-wide + optional Redis rate limiting
- Response size limits
- Input validation (no duplicate query params, max field count, strict UTF-8)
- No CORS wildcard

## 4. Synthetic monitoring & alerts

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

## 5. Local verification checklist

```sh
python -m services.ytmusicapi_gateway.server

curl -s http://127.0.0.1:8765/health | jq
curl -s http://127.0.0.1:8765/ready | jq
curl -s http://127.0.0.1:8765/metrics | jq
curl -sI http://127.0.0.1:8765/v1/home | grep -i ratelimit
curl -s http://127.0.0.1:8765/v1/catalog-status | jq .metadataCache
```

## 6. Still required before any public edge

- Authenticated HTTPS edge (identity, CORS, WAF, per-IP / per-account limits)
- Two real-user RLS isolation tests on Supabase
- Secret scanning + dependency SBOM in CI
- Real device playback verification (web + mobile shells)
- Documented rollback and incident response

Keep the release freeze until those gates have evidence.
