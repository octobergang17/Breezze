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

- [ ] Owner-only RLS policies applied on every user-owned table (`metadata-only.sql` + `sql/*.sql`)
- [ ] Two real users created on staging
- [ ] User A cannot read or write User B rows
- [ ] Anon key cannot bypass RLS
- [ ] Backup / restore drill performed at least once

**Automated check (when staging credentials are available):**

```bash
export BREEZZE_SUPABASE_URL=...
export BREEZZE_SUPABASE_ANON_KEY=...
export BREEZZE_TEST_USER_A_EMAIL=...
export BREEZZE_TEST_USER_A_PASSWORD=...
export BREEZZE_TEST_USER_B_EMAIL=...
export BREEZZE_TEST_USER_B_PASSWORD=...
python scripts/verify_rls_isolation.py
```

**Evidence:** output of `verify_rls_isolation.py` (exit 0) or equivalent SQL transcripts.

## Gate 3 — Authenticated HTTPS edge

- [ ] Public domain terminates TLS at Cloudflare (or equivalent)
- [ ] Origin is private; unauthenticated Python gateway is never public
- [ ] WAF + rate limiting rules active (see `STAGING_OPS.md`)
- [ ] CORS is explicit (no `*`)
- [ ] Health checks do not leak internal topology
- [ ] Staging nginx template available: `deploy/nginx-staging.conf`

**Evidence:** Cloudflare / edge dashboard export + successful external `curl -I https://…`.

## Gate 4 — Playback acceptance

- [ ] Web client plays a permitted track end-to-end
- [ ] Capacitor (iOS or Android) plays a permitted track
- [ ] Tauri desktop plays a permitted track
- [ ] Buffering / error UI verified under forced network interruption
- [ ] No licensed media bytes stored on Breezze infrastructure

See `docs/quality/PLAYBACK_QOS.md`.

**Evidence:** short device recordings or automated playback acceptance logs.

## Gate 5 — Security & supply chain

- [ ] Trivy scan clean of CRITICAL/HIGH on the release commit (`.github/workflows/security-scan.yml`)
- [ ] Web, browser-test, protected image and native jobs install from the committed npm lockfile
- [ ] Dependabot PRs reviewed
- [ ] Secrets only in cloud secret stores (never in repo or CI logs)
- [ ] SBOM generated for the release artifact

**Evidence:** GitHub Security tab + workflow run URL.

## Gate 6 — Observability & recovery

- [ ] Synthetic checks on `/health`, `/ready`, `/metrics`
- [ ] Alert routes to a human (email / PagerDuty / etc.)
- [ ] Circuit breaker and rate-limit behaviour verified under load
- [ ] Documented rollback procedure rehearsed once

**Local / staging synthetic run:**

```bash
BASE_URL=http://127.0.0.1:8765 ./scripts/synthetic_monitor.sh
# or set repo secret STAGING_BASE_URL to enable .github/workflows/synthetic-monitor.yml
```

**Evidence:** monitoring screenshots + incident/rollback notes.

---

### How to use this file

1. Copy the checkboxes into the release PR description.
2. Attach evidence links next to each checked item.
3. Do **not** promote to production until every gate has evidence.

The release freeze remains in force until this document is fully satisfied.
