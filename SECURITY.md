# Breezze security and vulnerability disclosure

**Status:** Pre-release V8 foundation. No publicly supported stable versions
or production service are advertised. The app remains under a release freeze.

## Report a security issue

Use the repository's **Security → Report a vulnerability** option, if enabled,
to submit a private GitHub security advisory. Avoid posting credentials,
authentication tokens, signed streaming URLs or exploitable details publicly.

## Trust boundaries

- The Python music gateway is **loopback-only in development** and does not
  authenticate clients. Never bind it to a public interface without HTTPS,
  authentication, rate limits and a separate provider-policy review.
- The gateway handles metadata and permitted playback descriptors only.
  Do not deploy it as an open proxy, downloader, media cache or DRM service.
- Signed media URLs and authentication material must not enter logging,
  analytics, browser/local/cloud history storage or GitHub commits.
- Optional user metadata synchronization must use per-user authorization and
  row-level security; SQL scripts are code proposals, **not applied schemas**.
- No ad/subscription billing integration is planned.
- Keep `.env`, certificates, private keys and signing identities out of source.
- Security and native OS-media reviews are mandatory before releasing.
