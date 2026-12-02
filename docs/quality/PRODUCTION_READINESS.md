# Production readiness and operational release gates

Audit baseline: main 56011bcdd284dea7296da6aa835402ff14763d4a, 2026-12-02. This document is a release checklist, not a claim of production deployment. Keep the existing release freeze until evidence is attached for each gate.

| Layer | Current evidence / required gate |
|---|---|
| Architecture & design | React/TypeScript/Vite, Capacitor, Tauri, Python gateway; maintain architecture decisions and versioned API contracts. |
| Frontend | Responsive web and native shell code exists; verify actual devices, accessibility, keyboard navigation and real media events. |
| API/backend | Loopback-only public metadata gateway, bounded concurrency, response size, input validation; implement authenticated HTTPS production edge before public exposure. |
| Database/storage | Supabase project reported INACTIVE. Review owner-only RLS migration on staging, run two-user isolation and backup/restore tests. No central audio/video storage. |
| Auth/permissions | Local profiles and optional Supabase Auth client exist; live login and account isolation unverified. Do not assume Auth0 is integrated; choose and verify one identity authority before production. |
| Cloud | Railway production reported zero live services and a staged legacy YouTube key change. Do not apply stale patches or expose the dev gateway. Deploy a private gateway behind an authenticated edge in staging first. |
| CI/CD | Web foundation and gateway tests succeeded on audited main. Add lockfiles and reproducible builds, required checks, protected main, staging approvals, deployment rollback and signed native packages. |
| Security | Keep personal provider sessions out of public HTTP, no public bind, TLS at edge, secrets in cloud secret stores, dependency/SBOM/secret scans and least privilege. |
| Rate limiting | Process-wide token bucket, default 120/minute and burst 30; health/readiness exempt. For production add shared per-account and per-IP limits, global upstream quota and abuse controls. |
| Caching/CDN | Short-lived bounded in-process public metadata cache exists. Use CDN only for owned static assets and explicitly public permitted metadata; never cache user history, signed media URLs or media bytes. Shared cache requires isolation and TTL tests. |
| Logs/errors | Redacted JSON request events with status, duration and request ID; no raw URL, search, headers, IP or recording ID. Production collector, error aggregation, retention and redaction test still needed. |
| Monitoring | /health checks liveness; /ready checks available capacity, not upstream playback. Add external synthetic checks and provider degradation/latency/error alerts; verify alert delivery. |
| Testing | Existing unit/browser/contract suites; add staging E2E, auth/RLS adversarial tests, cross-platform playback, load, soak and recovery tests. |
| Scaling | Stateless gateway foundation; first verify shared quota/cache and upstream rights, then load test before autoscaling. Bound concurrency, budget and cost. |
| Recovery & privacy | Document restore drill, incident response, retention/deletion, consent, account export, accessibility and rights/territory checks. |

## Suggested service topology (not deployed)

Clients -> HTTPS edge (identity verification, rate limits, CORS, WAF) -> private stateless catalog gateway -> permitted provider interfaces.
Static assets -> CDN. User-owned metadata -> Supabase with tested RLS. Licensed media -> provider-controlled delivery directly to client. Logs/metrics -> private collector; alert receiver -> operator.

## Release evidence

Require passing CI for the exact commit, staging health and real playback checks, RLS isolation, secrets and dependency scan, rate-limit and load results, rollback rehearsal, confirmed monitoring and alert routing. No production promotion on partial evidence. Do not enable media caching, scraping of private sessions or access to commercial recordings without rights. No paid resources or service changes are implied by this file.

Local configuration: BREEZZE_GATEWAY_REQUESTS_PER_MINUTE (1..6000, default 120); BREEZZE_GATEWAY_REQUEST_BURST (1..min(rate,600), default 30). The process-wide limit is deliberately not a multi-replica or per-user solution. Gateway logs are emitted to stderr; collect them only in authorized environments.
