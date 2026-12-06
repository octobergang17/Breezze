# Independent public catalog candidate

The opt-in Audius gateway adapter implements public read-only search, paginated
metadata and official stream endpoint resolution. It stores no media, does not
download or proxy audio, never supplies a signature, does not grant offline
access and fails closed on restricted, gated, deleted, unlisted, scheduled or
unavailable recordings. Server metadata requests have a fixed HTTPS origin,
bounded response size and no redirect following.

## Development only

Set BREEZZE_ENABLE_PUBLIC_EXTERNAL_CATALOG=1 in a local gateway after reviewing
the provider's API terms and Open Music License. The default is disabled.

- GET /v1/external-tracks/search?q=instrumental&page=1&pageSize=12
- GET /v1/external-tracks/{id}

The second route returns a descriptor, not bytes or verified audible playback.
Clients must use the official provider media endpoint and honor errors/access
conditions. No UI or native player wiring is included in this change. Review
CSP, redirect/media delivery requirements, terms, attribution, observability and
real device playback before enabling for production. No catalog-size or
commercial-music parity claim follows from this adapter.

References: https://docs.audius.co/api/
https://help.audius.co/product/editing-your-release
https://blog.audius.co/posts/audius-terms-of-service-update
