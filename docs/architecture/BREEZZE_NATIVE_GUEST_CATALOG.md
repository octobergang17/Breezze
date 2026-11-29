# Breezze public music engine — native-first V8 implementation

Breezze provides a first-party, read-only anonymous catalog client at
`services/ytmusicapi_gateway/native_guest.py`. It never asks users for
their Google password, never shares an operator login, and never fetches
copyrighted audio/video bytes or DRM keys. Its YouTube Music web protocol
is **unofficial and can change**. This is a public discovery system, not a
replacement for YouTube Music Premium or playback entitlements.

## What is implemented

| Feature | Breezze native first | Safe public fallback | Live evidence |
| --- | --- | --- | --- |
| Song search and suggestions | Yes, with native category filter params | Anonymous ytmusicapi | Live success |
| Artist/album/playlist/video search | Yes | Anonymous ytmusicapi on empty/unrecognized result | Live IDs found |
| Playlist page | Yes | Anonymous ytmusicapi | 40 sampled track IDs |
| Album page | Yes | Anonymous ytmusicapi | 1 sample track (may be a single) |
| Home shelves | Yes | Supplements short native Home with real public shelves | 2 native shelves |
| Artist detail | Yes | Anonymous ytmusicapi when native parser fails | Public sections observed |
| Explore | Yes | Anonymous ytmusicapi when native parser fails | Four recognized categories |
| Mood categories | Yes | Anonymous ytmusicapi on unrecognized page | 40 category tokens |
| Mood playlists | Native-first category browse | Anonymous ytmusicapi if unsupported | 60 native playlist cards in live smoke |
| Up Next / song radio | Native-first with conservative shape validation | Anonymous ytmusicapi if fewer than 2 distinct songs | 25 live native queue track IDs (not playback verified) |
| Charts (region-aware), related shelves, artist extra releases | Native attempt | Anonymous ytmusicapi on unsupported renderer | 12 native chart playlist IDs for TZ; related/release variants need live QA |
| Lyrics and song credits | Not migrated | Existing anonymous ytmusicapi | Retained API routes |
| Public video playback | Official visible YouTube iframe | In-app retry/recovery | Physical PLAYING events pending |
| Catalog full audio and offline downloads | **Not delivered** | None without rights-appropriate transport | No real audio verification |

*Live counts are snapshots from GitHub Actions metadata tests, **not** a
promise of catalog size, media access or playback quality.*

## API contracts

- `GET /v1/search?filter=songs&q=afrobeats` — video IDs and metadata.
- `GET /v1/suggestions?q=afro` — public suggested search terms.
- `GET /v1/home?limit=10` — verified provider Home shelves.
- `GET /v1/explore`, `GET /v1/moods`,
  `GET /v1/moods/<categoryParams>` — public discoverability.
- `GET /v1/artist/<browseId>`, `GET /v1/album/<browseId>`,
  `GET /v1/playlist/<playlistId>` — browsable public content.
- `GET /v1/queue/<videoId>`, `GET /v1/radio/<videoId>` —
  actual public recommendations; rejects incomplete native queues.
- `GET /v1/playback/<videoId>?guest=1` — **unverified** in-app
  YouTube embed descriptor, never a direct audio URL.
- `GET /v1/catalog-status` — aggregate native cache and retry/circuit
  diagnostics (no provider URLs, track IDs, queries, cookies or credentials).

These endpoints inherit the gateway's localhost-only host/origin guard,
bounded upstream concurrency, response size and timeouts. The app uses
the public API through its configured proxy; this development server
must **not** be publicly exposed without separate ingress protections.

## Run locally

```sh
python -m pip install -r services/ytmusicapi_gateway/requirements.txt
python -m services.ytmusicapi_gateway.server
python -m unittest discover -s tests -p 'test_*.py'
# Optional real network smoke: public metadata only
python -m scripts.live_native_guest_smoke
```

The `BREEZZE_NATIVE_GUEST_DISCOVERY` flag defaults to `1`; set it to
`0` to return completely to the existing **anonymous** ytmusicapi
catalog for a safe rollback. Keep experimental direct playback off.

## Native V2 search precision

Native search now sends explicit public WEB_REMIX filter parameters for
**songs, videos, artists, albums and playlists**, rather than relying
only on filtering a broad generic search response locally. Returned
provider IDs are still validated; if a category returns zero supported
results, Breezze transparently retries against the existing anonymous
catalog adapter. These parameters are public request selectors, not
OAuth credentials or authentication bypass tokens.

## Native V2 reliability layer

The original `public_page_optimizer.py` adds:

- **Category size isolation:** ordinary search/browse upstream JSON remains
  capped at 2 MB. Large public mood-category pages have a separate
  maximum of 8 MB, never unlimited. Regression tests ensure the limit
  applies only to this specific endpoint.

- **TTL metadata cache:** 45-second, 12-entry limit for fixed public
  `FEmusic_home`, `FEmusic_explore`, `FEmusic_charts` and
  `FEmusic_moods_and_genres` directories only. Each item is bounded
  to 600 KB. No searches, private/unlisted playlist identifiers, user history,
  cookies or media descriptors are cached.
- **Per-page singleflight:** concurrent callers requesting the same public
  directory use one upstream call. Followers wait at most 9 seconds and use
  normal anonymous fallback if the result cannot be cached.
- **Circuit breaker:** three consecutive upstream failures for the same
  public directory trigger a 25-second cooldown; the next request may probe
  the source again. This prevents avoidable repeated external failures,
  not provider account restrictions.
- **Origin and cache isolation:** requests to upstream hosts are fixed in
  code and the cache accepts only an explicit allowlist of four public browse
  selectors and a two-letter region. Responses are deep-copied on cache hits.
- **Local diagnostics:** `GET /v1/catalog-status` reports cache hits,
  misses, coalesced requests, bypasses, upstream failures and public-page
  entry counts. No personal data or request strings are returned.

Unit tests check expiry, one upstream call under concurrent load, failure
cooldown/recovery, oversized responses, cache mutation isolation, source
scope and forbidden private selector keys. Do not infer latency improvement
numbers from the presence of caching alone; deployment measurements are still
required.

## LOGIN_REQUIRED versus playable

An unauthenticated `get_song` player-data request may report
`LOGIN_REQUIRED`, even while public search works. On an explicit
experimental direct request, a Python `PermissionError` now falls back
to the guest iframe descriptor, marked
`status=GUEST_PUBLIC_UNVERIFIED` and `streamVerified=false`.
A response is never labelled playable until the actual visible YouTube
player emits a playback event. The iframe itself can still reject video
embeds, require a user account, apply ads, or enforce age/region restrictions.
There is no attempted account restriction or ad bypass.

## Pending release gates

- [x] Anonymous native search, albums, playlists, Home, artists and Explore
- [x] Guest-only fallbacks for missing renderer shapes and incomplete queue
- [x] Explicit permission-error fallback on experimental player requests
- [x] Live metadata CI for category IDs, Home shelves and public details
- [x] Correct public multi-item radio payload and preserve lyrics/related
      navigation pointers when the provider returns them
- [x] Fix category-page request and apply an endpoint-specific 8 MB limit;
      60 native public mood playlists verified in live metadata smoke
- [ ] Validate additional mood categories and large-page variations
- [x] Add first-party parsers for regional charts, related shelves and artist
      extra album releases, with anonymous fallback when upstream changes
- [ ] Validate these expanded browse parsers live and complete lyrics / credits
      migration with provider and copyright requirements
- [ ] Run real iOS/Android/Windows/macOS/Linux browser and player acceptance
- [ ] Obtain/verify legal full-track streaming and offline media entitlements,
      if commercial songs and downloads are required
- [ ] Validate all feature gates and deployment security before any release

**Freeze:** Draft PR #27 only, stacked on #26. Do not merge, deploy,
publish source in Releases or claim 100% completion.
