# Production readiness and operational release gates

Audit baseline: main (updated 2026-12-02). This document is a release checklist, not a claim of production deployment. Keep the existing release freeze until evidence is attached for each gate.

| Layer | Current evidence / required gate |
|---|---|
| Architecture & design | React/TypeScript/Vite, Capacitor, Tauri, Python gateway; maintain architecture decisions and versioned API contracts. |
| Frontend | Responsive web and native shell code exists; verify actual devices, accessibility, keyboard navigation and real media events. |
| API/backend | Loopback-only public metadata gateway, bounded concurrency, response size, input validation, method firewall (GET only), circuit breaker on upstream; implement authenticated HTTPS production edge before public exposure. |
| Database/storage | Supabase project reported INACTIVE. Review owner-only RLS migration on staging, run two-user isolation and backup/restore tests. No central audio/video storage. |
| Auth/permissions | Local profiles and optional Supabase Auth client exist; live login and account isolation unverified. Do not assume Auth0 is integrated; choose and verify one identity authority before production. |
| Cloud | Railway production reported zero live services and a staged legacy YouTube key change. Do not apply stale patches or expose the dev gateway. Deploy a private gateway behind an authenticated edge in staging first. |
| CI/CD | Web foundation and gateway tests succeeded on audited main. **Trivy** vulnerability + secret scan workflow and **Dependabot** (pip, npm, GitHub Actions) now present. Still need required checks, protected main, staging approvals, deployment rollback and signed native packages. |
| Security | Keep personal provider sessions out of public HTTP, no public bind, TLS at edge, secrets in cloud secret stores, dependency/SBOM/secret scans and least privilege. Application-level method firewall + host/WAF guidance in `STAGING_OPS.md`. |
| Rate limiting | Process-wide token bucket (default 120/min, burst 30) + live `X-RateLimit-Limit` / `X-RateLimit-Remaining` headers on every response; health/ready/metrics exempt from counting. Optional Redis shared budget present. Production still needs per-account/per-IP + upstream quota at the edge. |
| Caching/CDN | Short-lived bounded in-process public metadata cache with hit/miss/eviction stats, configurable TTL (`BREEZZE_PUBLIC_CACHE_TTL`), and `stats()`. Cache stats appear in `/v1/catalog-status` and `/metrics`. Use CDN only for owned static assets and explicitly public permitted metadata; never cache user history, signed media URLs or media bytes. |
| Logs/errors | Redacted JSON request events with status, duration and request ID; no raw URL, search, headers, IP or recording ID. Optional **Sentry** scaffolding (`SENTRY_DSN`) with aggressive redaction. Production collector, retention and redaction test still needed. |
| Monitoring | `/health` (liveness), `/ready` (capacity), and **`/metrics`** (request counts, cache, quota, **circuit breaker state**) now live. Next: external synthetic checks, provider degradation/latency/error alerts, and alert delivery verification. |
| Resilience | **Circuit breaker** on upstream music provider (opens after 5 consecutive failures, 30 s recovery). Combined with rate limiting and concurrency slots. |
| Testing | Existing unit/browser/contract suites (including cache, quota, readiness, overload, metrics); add staging E2E, auth/RLS adversarial tests, cross-platform playback, load, soak and recovery tests. |
| Scaling | Stateless gateway foundation; first verify shared quota/cache and upstream rights, then load test before autoscaling. Bound concurrency, budget and cost. |
| Recovery & privacy | Document restore drill, incident response, retention/deletion, consent, account export, accessibility and rights/territory checks. |

## Suggested service topology (not deployed)

Clients -> HTTPS edge (identity verification, rate limits, CORS, WAF) -> private stateless catalog gateway -> permitted provider interfaces.
Static assets -> CDN. User-owned metadata -> Supabase with tested RLS. Licensed media -> provider-controlled delivery directly to client. Logs/metrics -> private collector; alert receiver -> operator.

## Release evidence

Require passing CI for the exact commit, staging health and real playback checks, RLS isolation, secrets and dependency scan, rate-limit and load results, rollback rehearsal, confirmed monitoring and alert routing. No production promotion on partial evidence. Do not enable media caching, scraping of private sessions or access to commercial recordings without rights. No paid resources or service changes are implied by this file.

Local configuration:
- `BREEZZE_GATEWAY_REQUESTS_PER_MINUTE` (1..6000, default 120)
- `BREEZZE_GATEWAY_REQUEST_BURST` (1..min(rate,600), default 30)
- `BREEZZE_PUBLIC_CACHE_TTL` (seconds, default 45, max 600)
- Optional `BREEZZE_QUOTA_REDIS_URL` for shared quota across replicas
- Optional `SENTRY_DSN` for redacted error tracking

The process-wide limit is deliberately not a multi-replica or per-user solution until Redis is configured. Gateway logs are emitted to stderr; collect them only in authorized environments.

Quick local checks after starting the gateway:
```sh
curl -s http://127.0.0.1:8765/health | jq
curl -s http://127.0.0.1:8765/ready | jq
curl -s http://127.0.0.1:8765/metrics | jq
curl -sI http://127.0.0.1:8765/v1/home | grep -i ratelimit
```
