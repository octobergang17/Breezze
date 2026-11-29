# Breezze V8 — song provider: sigma67/ytmusicapi

**Status: draft PR #26; feature-level automated tests only.**
Breezze uses an unofficial YouTube Music Python client for public music
discovery and context. All provider data flows through one public-only
Python backend and the typed React adapter. There is no Audius integration.

## Features wired to actual ytmusicapi methods

| Breezze UI | Gateway endpoint | Actual upstream method | Scope / honesty |
| --- | --- | --- | --- |
| Search Songs/Video/Artists/Albums/Playlists | GET /v1/search | YTMusic.search(query, filter=...) | Provider IDs, titles and artwork, not fabricated songs |
| Search suggestions | GET /v1/suggestions | get_search_suggestions | Provider suggestions |
| Home discovery | GET /v1/home | get_home | Provider shelf tracks and catalog cards |
| Explore releases/charts | GET /v1/explore, /v1/charts | get_explore, get_charts | Chart playlist IDs are resolved to actual tracks |
| Moods & genres categories | GET /v1/moods | get_mood_categories | Real category labels and opaque params |
| Browse a mood/genre | GET /v1/moods/<params> | get_mood_playlists(params) | Real playlist cards, resolved to songs by opening each playlist |
| Artist sections | GET /v1/artist/<id> | get_artist | Popular songs, music videos, albums, singles, related artists |
| Artist 'See all' | GET /v1/artist-releases/<id>?kind=... | get_artist + get_playlist / get_artist_albums | Full provider-linked lists, capped at 100 records per category |
| Album | GET /v1/album/<id> | get_album | Actual album track list and metadata |
| Public playlist | GET /v1/playlist/<id> | get_playlist | Real playlist tracks |
| Up Next | GET /v1/queue/<videoId> | get_watch_playlist | Real provider watch queue, song/video counterpart, lyric ID |
| Start Song Radio | GET /v1/radio/<videoId> | get_watch_playlist(videoId, radio=True) | Actual recommendations replace Up Next without restarting current playback |
| Song lyrics | GET /v1/lyrics/<browseId> | get_lyrics(timestamps=True) | Provider-supplied words only, no invented lyric timings |
| Related songs | GET /v1/related/<browseId> | get_song_related | Actual related provider shelves |
| Playback attempt | GET /v1/playback/<videoId> | public get_song or guest iframe | Provider playability and direct formats only *if available*; never promises playable audio |

## Valid song IDs vs non-song IDs

A playable song or video must have a YouTube `videoId` matching the
11-character identifier contract. Artist `UC...`, album `MPREb...`,
playlist `PL.../VLPL...` and mood `params` are **not playable media**.
Breezze shows these as discoverable links that lead to real track IDs.
No action should construct a fake 11-character video ID from a browse ID.

## Media playback is the unsolved production gate

`ytmusicapi.get_song` may return `playabilityStatus`, audio formats, and
expiring signed video/audio descriptors. Such metadata is not a promise that
a client can stream the music: unauthenticated results can be
`LOGIN_REQUIRED`, a URL may be absent, codecs/CORS may fail, playback can
be restricted by country, and formats can expire. The official visible
YouTube iframe can also refuse embedding (101/150). The default guest path
is an unverified iframe attempt; real `PLAYING` events determine success.
The optional direct-format experiment remains disabled unless deliberately
configured and validated on the target platform.

Do not proxy, cache, decrypt, download, or attempt to bypass protected
commercial media. Full-length authorized and cross-platform audio plus
commercial downloads still require a provider-supported playback entitlement.
User-owned offline files use a separate on-device local file player.

## Architecture / security

- Provider methods: `services/ytmusicapi_gateway/core.py`;
  routes/security: `server.py`. The gateway never exposes personal browser
  cookies, user OAuth tokens or developer account sessions on public endpoints.
- Client normalization: `src/api/ytmusic.ts`. A real `videoId` is required
  for every candidate track, a valid browse ID for each catalog card.
- In-app song state/queue: `src/App.tsx`, `src/domain/playbackPipeline.ts`,
  `src/domain/playbackRecovery.ts`; no external music app redirect.
- Python provider version pinned to `ytmusicapi==1.12.4`; upstream parsing
  may change after release and requires contract tests before upgrading.
- When changing artist or profile or selecting another song, cancel previous
  radio/discography network operations so stale results cannot overwrite
  the new current view.
- The authenticated production HTTPS gateway for native users is **not**
  deployed. Local development remains loopback-only.

## Verification gates

1. Python unit/contract suite: ensure route values invoke exact upstream
   `search`, `get_watch_playlist(radio=True)`, `get_artist`,
   `get_artist_albums`, `get_playlist`, `get_mood_playlists` arguments.
2. TypeScript/domain tests: valid song IDs and actual provider response
   parsing, no fabricated playability/counterpart and invalid parameters
   rejected before network calls.
3. Chromium browser: Home/Explore/Search, category browse, Song Radio queue,
   Artist See All songs/albums, and existing offline import/play/delete.
4. **Live provider acceptance still required:** public discovery results
   across regions, full-track playback source tests, expired descriptors,
   blocked iframe tests, media-key/phone-call tests on Android/iOS/macOS/
   Windows/Linux.
5. Do not merge or release until production authorization, real device
   playback and accessibility tests are proven.

Source references:
- https://github.com/sigma67/ytmusicapi
- https://ytmusicapi.readthedocs.io/en/stable/reference/
- https://pypi.org/project/ytmusicapi/1.12.4/

## Provider API correction (29 November 2026)

The pinned `ytmusicapi==1.12.4` exposes `get_mood_playlists(params)`,
**not** `get_moods_genres(params)`. Mood browsing returns provider playlist
entries with `playlistId`; these must be shown as playlist cards, not
pretended to be individual playable songs. Selecting one calls the existing
`/v1/playlist/<id>` route and resolves actual `videoId` tracks.
The gateway CI installs the actual pinned upstream dependency and asserts that
every public method Breezze calls really exists. Browser acceptance follows
Mood category → provider playlist → real track-list route.
Fixture tests check the real method name and shape. A successful mock test
is not evidence of public provider reachability or audible full-track playback.

## Optional live provider smoke

For this PR, the read-only GitHub Actions live smoke checks public search,
one genre's real playlist entries and a sample playlist's song IDs.
The smoke also reports `get_song` playability status without downloading
any audio or video bytes. It is non-blocking because provider access can vary
by geography or shared CI IP addresses. A successful metadata smoke **still
does not verify full-length audible playback**.

## Playback latency fix

Guest playback for an already-discovered valid provider song ID no longer
requires another metadata gateway request just to build an official YouTube
iframe URL. This is a browser/client latency fix, **not** evidence of usable
provider-native audio. The provider iframe can block embeds or autoplay.
Optional queue metadata loads independently of Play/Pause readiness.
