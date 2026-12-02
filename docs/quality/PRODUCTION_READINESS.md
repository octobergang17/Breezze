# Production readiness and operational release gates

Audit baseline: main (updated 2026-12-02). This document is a release checklist, not a claim of production deployment. Keep the existing release freeze until evidence is attached for each gate. See also `PRODUCTION_GATES.md` for the enforceable checklist.

| Layer | Current evidence / required gate |
|---|---|
| Architecture & design | React/TypeScript/Vite, Capacitor, Tauri, Python gateway; provider router scaffold for multi-source resolution. |
| Frontend | Responsive web and native shell code exists; verify actual devices via `PLAYBACK_QOS.md` acceptance. |
| API/backend | Loopback-only gateway, method firewall (GET only), rate limits, circuit breaker, public metadata cache, `/metrics`. Authenticated HTTPS edge still required before public exposure. |
| Database/storage | Supabase reported inactive. Owner-only RLS + two-user isolation + backup drill still required. No central media storage. |
| Auth/permissions | Local profiles + optional Supabase Auth client. Live identity + isolation evidence still required (Gate 1 & 2 in `PRODUCTION_GATES.md`). |
| Cloud / IaC | `docker-compose.staging.yml` + gateway `Dockerfile` for local staging. `infra/README.md` describes target topology. No paid resources auto-provisioned. |
| CI/CD | Gateway tests, **Trivy** security scan, **Dependabot**. Still need required status checks, protected main, staging approvals, signed native packages. |
| Security | Method firewall, loopback bind, host/WAF guidance, Trivy + Dependabot, redacted Sentry. Secrets must stay in cloud stores. |
| Rate limiting | Process + optional Redis shared token bucket; `X-RateLimit-*` headers live. Edge per-IP / per-account limits still needed. |
| Caching/CDN | Bounded public metadata cache with stats. Never cache user history or signed media URLs. |
| Logs/errors | Redacted request events + optional Sentry. Production collector + retention policy still needed. |
| Monitoring | `/health`, `/ready`, `/metrics` (includes circuit state). Synthetic external checks + alert routing still needed. |
| Resilience | Circuit breaker (5 failures → open, 30 s recovery) + concurrency slots + rate limits. |
| Music resolution | `provider_router.py` interfaces for health-aware, capability-aware routing. Concrete providers to be wired as they are licensed/available. |
| Testing | Unit/contract suites including circuit breaker, provider router, cache, quota, metrics. Staging E2E + device playback still required. |
| Scaling | Stateless gateway; verify shared Redis quota under load before autoscaling. |
| Recovery & privacy | Documented in gates; restore drill + incident response still required. |

## Suggested service topology (not deployed)

Clients → HTTPS edge (identity, rate limits, CORS, WAF) → private stateless catalog gateway → permitted provider interfaces.  
Static assets → CDN. User metadata → Supabase with tested RLS. Licensed media → provider → client directly.

## Local staging quick start

```sh
docker compose -f docker-compose.staging.yml up --build
curl -s http://127.0.0.1:8765/health | jq
curl -s http://127.0.0.1:8765/metrics | jq
```

## Release evidence

No production promotion on partial evidence. Attach proof for every item in `docs/quality/PRODUCTION_GATES.md`.
