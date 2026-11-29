# Breezze native guest discovery — first independent backend stage

Breezze now contains an original Python public-discovery client at
`services/ytmusicapi_gateway/native_guest.py`. This is **not a new Google
account**, not a media downloader, and not a full replacement for YouTube Music.

## Implemented

- Anonymous catalog search (songs, videos, artists, albums and playlists),
  provider-backed IDs, artwork and artist metadata. No email, password,
  OAuth token, browser cookie or personal library is requested.
- Anonymous search suggestions; these read-only endpoints use the publicly
  documented WEB_REMIX client identifier and a date-based client version.
  The public protocol key is **not** a user's Google credential or a secret.
  Avoiding the homepage configuration fetch removes a fragile extra request.
- A bounded JSON response reader, an eight-second per-network-call timeout,
  bounded renderer scanning, validation/deduplication, an optional configuration-bootstrap cache,
  and predictable failure instead of displaying `LOGIN_REQUIRED` for public
  discovery.
- The running gateway uses this independent client **first** by default;
  on temporary discovery failure it falls back to the existing **anonymous**
  `YTMusic()` client to preserve search and suggestions.
- Public playlist and album browse pages are also decoded by Breezze first;
  malformed/unrecognized result shapes fall back to the anonymous legacy client.
  Home, artist details, moods, charts, lyrics and song radio still use the
  existing anonymous ytmusicapi adapter. This remains an incremental migration.
- The existing guest video embed route never calls `get_song` unless the
  separate experimental direct-media flag is enabled. It does not need
  access to a Google account and does not relay or store media bytes.

## Run

```sh
python -m pip install -r services/ytmusicapi_gateway/requirements.txt
python -m services.ytmusicapi_gateway.server
# In another terminal (loopback only)
curl 'http://127.0.0.1:8765/v1/search?q=afrobeats&filter=songs'
curl 'http://127.0.0.1:8765/v1/suggestions?q=afro'
curl 'http://127.0.0.1:8765/v1/playback/dQw4w9WgXcQ?guest=1'
```

The first two routes will use Breezze-native discovery. The playback response
is a descriptor for the **official visible YouTube embed**; it is not an
audio URL or a guarantee that the video can play.

Set `BREEZZE_NATIVE_GUEST_DISCOVERY=0` to use the existing anonymous
ytmusicapi search client only for debugging/rollback. Keep
`BREEZZE_EXPERIMENTAL_DIRECT_AUDIO` unset.

## Authentication boundary

`LOGIN_REQUIRED` is not always a bug in the browser: private playlists,
user libraries, age/region restrictions, premium access and some provider
player endpoints may genuinely require a signed-in eligible user. No
backend can promise unrestricted music rights, ads-free embedded content,
full-length audio or downloads merely by removing a login request.
Breezze should show its own guest-accessible catalog UI and handle any
player rejection distinctly. Private user data requires individual consent.

## Migration checklist

- [x] Independent anonymous search / suggestions client and tested parser
- [x] Public-only fallback, no shared private developer credentials
- [x] Server switch enabled by default on branch (not deployed)
- [ ] Verify native live search / suggestions with the nonblocking
      `python -m scripts.live_native_guest_smoke` check, plus public
      album/playlist browsing in the real deployment region and multiple
      network conditions, including categories with no results
- [x] Migrate basic public playlist and album pages with fixture tests
- [ ] Migrate Home, artist details, charts, moods, queue and lyrics
      to native read-only adapters with provider-shaped fixture tests
- [ ] Validate iOS/Android/Tauri/browser visible embed PLAYING/ERROR events
- [ ] Add rights-cleared audio and offline licensing separately if needed
- [ ] Complete mobile/desktop QA and all existing CI gates

## Acceptance

Run `python -m unittest discover -s tests -p 'test_*.py'` and web CI.
The mock tests check response shape and isolation without live requests.
Live music discovery and audible playback remain **unverified** until
tested with a real network and actual devices. No merge, deployment,
publication or Release is authorized by this branch.
