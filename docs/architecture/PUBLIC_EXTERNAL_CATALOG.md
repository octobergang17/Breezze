# Independent public catalog candidate

The opt-in Audius gateway adapter implements public read-only search, paginated
metadata and official stream endpoint resolution. It stores no media, does not
download or proxy audio, never supplies a signature, does not grant offline
access and fails closed on restricted, gated, deleted, unlisted, scheduled or
unavailable recordings. Server metadata requests have a fixed HTTPS origin,
bounded response size and no redirect following.

## Development only

After reviewing the provider's API terms and Open Music License, set
BREEZZE_ENABLE_PUBLIC_EXTERNAL_CATALOG=1 in a local gateway and
VITE_BREEZZE_ENABLE_PUBLIC_EXTERNAL_CATALOG=1 in the local client build.
Both flags default to disabled. Do not set either in protected production.

- GET /v1/external-tracks/search?q=instrumental&page=1&pageSize=12
- GET /v1/external-tracks/{id}

The second route returns a descriptor, not bytes or verified audible playback.
The opt-in client validates the exact provider ID and official stream endpoint,
adds the source to all-catalog song search and independent paging, and uses
Breezze's existing audio player, queue, local library and runtime diagnostics.
No user credentials or offline download grant is supplied. Existing default
builds do not expose this provider. Fixture browser acceptance is available via
npx playwright test --config=playwright.external.config.mjs. Review CSP,
redirect/media delivery requirements, terms, attribution, observability and
real device playback before enabling for production. No catalog-size or
commercial-music parity claim follows from this adapter.

References: https://docs.audius.co/api/
https://help.audius.co/product/editing-your-release
https://blog.audius.co/posts/audius-terms-of-service-update
