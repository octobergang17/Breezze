# External production provider activation

The current deployment is a protected preview. Supabase Auth remains authoritative. The shared preview quota can use Upstash while Railway Redis stays available for rollback. This does not expose the preview publicly.

Set secrets in Railway's secret variable interface or in an isolated operator environment, never in source control. The Sentry SDK is installed by the existing Docker build; set SENTRY_DSN and SENTRY_ENVIRONMENT to activate redacted gateway exception capture. Trace collection is disabled intentionally.

Run `python -m services.ytmusicapi_gateway.provider_ops PROVIDER` inside the trusted environment. For controlled Sentry/PostHog tests or an email to a designated consenting test mailbox, add `--send --run-id UNIQUE_ID`. Reuse the same ID when retrying a Resend request. This is an operator CLI, not an externally accessible endpoint.

| Provider | Secret/configuration | Evidence still required |
|---|---|---|
| Resend | RESEND_API_KEY, BREEZZE_EMAIL_FROM, BREEZZE_TEST_EMAIL | Verified sender domain, SMTP in current Supabase Auth, inbox receipt and bounce/delivery, recovery and verification flows |
| Clerk | CLERK_SECRET_KEY | Pilot account linking, JWT issuer verification, RLS and existing-user migration before switching |
| PostHog | POSTHOG_PROJECT_TOKEN, POSTHOG_HOST (US/EU ingestion origin) | Synthetic event receipt, privacy-reviewed app instrumentation and feature flags |
| Sentry | SENTRY_DSN, SENTRY_ENVIRONMENT | Look up the smoke event ID in Sentry and verify external alert delivery; frontend reporting separate |
| Upstash | UPSTASH_REDIS_URL (TLS TCP URL) | Verify both preview replicas use one account quota; retain rollback and test dependency outages in isolation |
| Pinecone | PINECONE_API_KEY, PINECONE_INDEX | Embedding/index strategy, metadata ingestion, retrieval quality, tenant boundaries and deletion |

A successful probe only establishes its stated result; acceptance is not inbox delivery or dashboard receipt. No subscription upgrade, commercial media entitlement, disaster-recovery certification or live-provider load certification is implied.

### Protected preview account quota acceptance

Use two distinct, fresh, designated Supabase test accounts and the existing preview Basic Auth password. Load their short-lived session tokens as `BREEZZE_SMOKE_SESSION_A` and `BREEZZE_SMOKE_SESSION_B`, plus `BREEZZE_STAGING_PASSWORD`, in a trusted operator environment. Never use a live listener's session. Run `python scripts/protected_quota_smoke.py` once with sufficient preview quota headroom; the script uses at most 19 HTTPS reads, makes no music provider calls, and does not retry them. Gateway throttling, unexpected responses and slow refill can make the run inconclusive. A script success is not cross-replica proof. Match the safe gateway request IDs to per-replica Railway logs, confirming that both replicas handled the first account's burst and that the same bucket applied. Do not change routing or disable access controls to force distribution.

The preview's `/health` endpoint should return HTTP 503 if its configured shared quota store is unavailable. Exercise that failure only in isolation, not by interrupting the running deployment.
