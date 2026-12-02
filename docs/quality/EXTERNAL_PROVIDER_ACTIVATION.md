# External production provider activation

The current deployment is a protected preview. Supabase Auth and Railway Redis remain authoritative; no migration or public exposure is included here.

Set secrets in Railway's secret variable interface or in an isolated operator environment, never in source control. The Sentry SDK is installed by the existing Docker build; set SENTRY_DSN and SENTRY_ENVIRONMENT to activate redacted gateway exception capture. Trace collection is disabled intentionally.

Run `python -m services.ytmusicapi_gateway.provider_ops PROVIDER` inside the trusted environment. For controlled Sentry/PostHog tests or an email to a designated consenting test mailbox, add `--send --run-id UNIQUE_ID`. Reuse the same ID when retrying a Resend request. This is an operator CLI, not an externally accessible endpoint.

| Provider | Secret/configuration | Evidence still required |
|---|---|---|
| Resend | RESEND_API_KEY, BREEZZE_EMAIL_FROM, BREEZZE_TEST_EMAIL | Verified sender domain, SMTP in current Supabase Auth, inbox receipt and bounce/delivery, recovery and verification flows |
| Clerk | CLERK_SECRET_KEY | Pilot account linking, JWT issuer verification, RLS and existing-user migration before switching |
| PostHog | POSTHOG_PROJECT_TOKEN, POSTHOG_HOST (US/EU ingestion origin) | Synthetic event receipt, privacy-reviewed app instrumentation and feature flags |
| Sentry | SENTRY_DSN, SENTRY_ENVIRONMENT | Event receipt and external alert delivery; frontend reporting separate |
| Upstash | UPSTASH_REDIS_URL (TLS TCP URL) | Cross-replica atomic quota and fail-closed load tests before changing BREEZZE_QUOTA_REDIS_URL |
| Pinecone | PINECONE_API_KEY, PINECONE_INDEX | Embedding/index strategy, metadata ingestion, retrieval quality, tenant boundaries and deletion |

A successful probe only establishes its stated result; acceptance is not inbox delivery or dashboard receipt. No subscription upgrade, commercial media entitlement, disaster-recovery certification or live-provider load certification is implied.
