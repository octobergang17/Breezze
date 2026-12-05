# Breezze universal catalog contract

Breezze is an independent music and video streaming application. External
providers supply authorized content; Breezze owns the listening experience.
This supersedes single-provider exclusivity as a product goal, not provider
rights, security boundaries or verification requirements.

## Required product architecture

- Desktop: Spotify-style workspace with Breezze's Apple Music-inspired design.
- Mobile: YouTube Music-style navigation with Breezze's Apple-inspired design.
- Application-owned player, search, library, accounts, discovery, personalized
  recommendations, radio, Automix, Recap, history and accessible controls.
- Universal catalog gateway: independent adapters, normalized metadata,
  provider-qualified IDs, verified recording identity, pagination and bounded
  failure isolation. Public search is not a playback authorization.
- Direct authorized provider delivery or permitted in-app provider playback;
  no centrally hosted media catalog, DRM circumvention or shared user secrets.
- Preserve recording identity, queue, license/credit and honest availability
  through recovery. Do not silently substitute a remix, live performance,
  cover, preview or unrelated recording. Offline media requires permission.
- Original branding, artwork-driven accents, responsive layouts, previous/next,
  accessible premium controls and no placeholder success states.

## Acceptance gates

Provider outage tests, independent search/pagination, explicit identity evidence
(ISRC or verified mapping where available), actual playback events and full
recording completion, video playback, supported device builds and accessibility,
user-scoped personalization, authentication and library persistence. Verify
security, quotas, latency and production monitoring before release. CI fixture
success is not evidence of live commercial catalog coverage.

## Current implementation boundary

Provider-specific circuits isolate standalone Internet Archive routes. Public
recording metadata can be retained for 15 minutes (512 entries per process) to
allow an existing Archive fallback to resolve without repeating a primary
request. When a valid ISRC is supplied by the primary recording metadata, Archive
metadata must identify the same ISRC; conflicting or absent codes are rejected.
Without an ISRC, title/artist/duration matching remains heuristic and is not
proof of the same commercial master. This is not a new catalog. Unknown or expired identities may still
need the primary provider. No media or entitlement is cached. Additional
catalogs, stronger canonical identity, universal paging and live-device
acceptance remain required. Do not report those as complete.
