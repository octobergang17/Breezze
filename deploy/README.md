# Protected deployment candidate

This image runs the existing gateway on loopback and serves the built web client behind an Nginx operator-only Basic Auth gate. Only /health is anonymous; it checks local process liveness, not music availability. No media is cached or relayed. Set a random 24+ character BREEZZE_STAGING_PASSWORD via the hosting secret manager. Deploy only behind HTTPS and do not enable CDN caching for protected staging. Supply optional Vite Supabase URL and publishable key as build arguments, never privileged keys. The web client uses same-origin credentials for its relative API; absolute/native APIs still omit credentials.

The container smoke verifies the auth boundary and readiness, not commercial playback, native builds or production user authentication. No public production release, alert receiver, multi-replica shared quota, CDN, or user account policy is created by this commit. Existing dependencies still lack a committed lockfile; reproducible build acceptance remains open.

Local smoke: docker build -t breezze-staging . ; then docker run with a secret supplied via environment and publish the port on loopback only. On Railway use a staging-only service, /health, a single replica, and the platform secret manager. Do not apply the existing stale production API-key patch or generate a public domain before reviewing CI and setting the secret.
