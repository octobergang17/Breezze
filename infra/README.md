# Infrastructure as Code (Breezze)

Keep infrastructure declarative and reviewable. Do not create paid resources from this repo without explicit operator approval.

## Current local / staging tools

| Tool | Purpose |
|------|--------|
| `docker-compose.staging.yml` | Local gateway + Redis shared quota |
| `services/ytmusicapi_gateway/Dockerfile` | Container image for the metadata gateway |
| `.github/workflows/security-scan.yml` | Trivy vulnerability + secret scanning |
| `.github/dependabot.yml` | Automated dependency updates |

## Recommended production topology (not auto-provisioned)

```
Internet
   │
   ▼
Cloudflare (TLS, WAF, bot management, rate limits)
   │
   ▼
Authenticated edge / API gateway (identity, CORS, per-account limits)
   │
   ▼
Private network
   ├── Breezze metadata gateway (stateless, multiple replicas)
   ├── Redis (shared quota + optional distributed cache)
   └── Supabase (Auth + Postgres with RLS)
```

Licensed media streams go **directly** from the rights holder / provider to the client. Breezze never stores or proxies commercial media bytes.

## Terraform skeleton (optional)

A minimal Terraform layout can live under `infra/terraform/` when you are ready to manage real cloud resources. Suggested modules:

- `cloudflare` — zone, WAF rules, rate limiting
- `railway` or container platform — private gateway service
- `redis` — managed Redis for shared quota
- `secrets` — references only (values stay in the cloud secret store)

Until then, prefer the Docker Compose stack for local verification and manual Railway / Cloudflare configuration for staging.

## Hard rules

1. Never bind the unauthenticated Python gateway to a public interface.
2. Never commit secrets, API keys, or private OAuth tokens.
3. Prefer least-privilege service accounts.
4. Every environment (dev / staging / prod) must be separable.
5. Changes that create or modify paid resources require explicit human approval.
6. Multi-replica gateway deployments must set BREEZZE_QUOTA_REDIS_URL and BREEZZE_REQUIRE_SHARED_QUOTA=1; per-process token buckets do not enforce a global limit. Size Redis maxclients for replica count multiplied by (gateway connections plus eight probe connections), with operational reserve.
7. The current 1,000-session synthetic drill is a preflight check, not proof of 30-million-user capacity.
