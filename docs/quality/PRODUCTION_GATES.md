# Production verification gates (Breezze)

These gates must have **evidence** before any public release. A green CI run alone is not enough.

## Gate 1 — Identity authority

- [ ] One primary identity provider chosen (Supabase Auth recommended)
- [ ] Live signup / login / logout verified on staging
- [ ] Session refresh and expiry behaviour verified
- [ ] No API route that returns user data without a verified session
- [ ] Personal provider OAuth/browser sessions never reachable via the public HTTP gateway

**Evidence:** screenshots or recorded session of two independent accounts + server logs showing only redacted request IDs.

## Gate 2 — Row Level Security (RLS)

- [ ] Owner-only RLS policies applied on every user-owned table
- [ ] Two real users created on staging
- [ ] User A cannot read or write User B rows (direct SQL + API)
- [ ] Anon key cannot bypass RLS
- [ ] Backup / restore drill performed at least once

**Evidence:** SQL transcripts or test output from a two-user isolation suite.

## Gate 3 — Authenticated HTTPS edge

- [ ] Public domain terminates TLS at Cloudflare (or equivalent)
- [ ] Origin is private; unauthenticated Python gateway is never public
- [ ] WAF + rate limiting rules active (see `STAGING_OPS.md`)
- [ ] CORS is explicit (no `*`)
- [ ] Health checks do not leak internal topology

**Evidence:** Cloudflare / edge dashboard export + successful external `curl -I https://…`.

## Gate 4 — Playback acceptance

- [ ] Web client plays a permitted track end-to-end
- [ ] Capacitor (iOS or Android) plays a permitted track
- [ ] Tauri desktop plays a permitted track
- [ ] Buffering / error UI verified under forced network interruption
- [ ] No licensed media bytes stored on Breezze infrastructure

**Evidence:** short device recordings or automated playback acceptance logs.

## Gate 5 — Security & supply chain

- [ ] Trivy (or equivalent) scan clean of CRITICAL/HIGH on the release commit
- [ ] Dependabot PRs reviewed
- [ ] Secrets only in cloud secret stores (never in repo or CI logs)
- [ ] SBOM generated for the release artifact

**Evidence:** GitHub Security tab + workflow run URL.

## Gate 6 — Observability & recovery

- [ ] Synthetic checks on `/health`, `/ready`, `/metrics` from outside the VPC
- [ ] Alert routes to a human (email / PagerDuty / etc.)
- [ ] Circuit breaker and rate-limit behaviour verified under load
- [ ] Documented rollback procedure rehearsed once

**Evidence:** monitoring screenshots + incident/rollback notes.

---

### How to use this file

1. Copy the checkboxes into the release PR description.
2. Attach evidence links next to each checked item.
3. Do **not** promote to production until every gate has evidence.

The release freeze remains in force until this document is fully satisfied.
