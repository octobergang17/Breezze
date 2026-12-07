# Breezze V8

**Status:** development foundation; release freeze remains active.

## License

Breezze is distributed as a combined application under [GNU GPL-3.0-only](LICENSE). Previously published MIT-covered code retains its original copyright and permission notice in [LICENSES/MIT.txt](LICENSES/MIT.txt). Third-party components retain their own license terms and attribution; see [NOTICE](NOTICE).

## Architecture

Flutter is no longer the active application framework. Breezze shares one **React + TypeScript + Vite** interface across:
- Web/PWA — modern browsers
- Android/iOS — Capacitor native shells
- Windows/macOS/Linux — Tauri 2 desktop shells

**Catalog source:** [sigma67/ytmusicapi](https://github.com/sigma67/ytmusicapi). The Python gateway under `services/ytmusicapi_gateway` provides search, artist, album, home, queue, lyrics and player responses. It is stateless and stores no media. No Spotify, Deezer, Audius, Jamendo, Radio Browser or music catalog database is part of the new web client.

**Playback:** The catalog’s `get_song()` may return expiring, directly usable audio formats and muxed video formats. The React player can attempt those streams through HTML audio/video elements; for tracks without supported direct formats, an embedded YouTube player is available **only as an alternative rendering surface**, not a second music-discovery API. Neither option requires an official YouTube Data API key. All playback status is confirmed by real media events. A URL descriptor is not proof of audible playback. No media is downloaded, proxied, decrypted or stored. No platform-wide ad-free guarantee can be made for third-party playback.

### Full recordings in Song

Song plays a publisher-authorized audio master or a supported audio format supplied by the catalog. If neither is available, an exact album recording identified by `get_song()` can play in a visible embedded player with its cover art. Music videos open when the listener selects Video. The player reports a restriction or a stalled connection when delivery fails.

The gateway ships the credited Kevin MacLeod recording *Monkeys Spinning Monkeys* (ISRC USUAN1400011), matched to its album and single IDs. The artist hosts the complete audio. Credits and license are available in Now Playing. Search, Home, playlists, and queue metadata still come from `sigma67/ytmusicapi`.

Publishers can supply more full recordings using the format in [publisher_recordings.json](services/ytmusicapi_gateway/publisher_recordings.json). Set `BREEZZE_RECORDING_GRANTS_FILE` to the replacement JSON file and restart the gateway. Each entry links exact catalog IDs to an independently hosted full master with worldwide streaming rights, its artist credit, source and license. A time-limited grant can set an ISO 8601 `expiresAt` with a time zone. Entries are read on the server. The browser streams from the publisher. The gateway stores no media.

With the web app and gateway running and Playwright installed, `node scripts/live_catalog_audio.mjs` runs a real Search → Song check through natural completion. `BREEZZE_BROWSER` selects Chromium, Firefox, or WebKit using the lowercase browser name.

## Development

```sh
npm ci
npm run dev
# separate terminal:
python -m pip install -r services/ytmusicapi_gateway/requirements.txt
python -m services.ytmusicapi_gateway.server
```

Vite proxies `/api` to the local gateway at `127.0.0.1:8765` in development. For deployed web/mobile/desktop clients, set `VITE_BREEZZE_API_URL` to an explicitly approved stateless HTTPS gateway; 127.0.0.1 on a phone is not the developer computer.

```sh
npm run check
npm run build
npm run test:gateway
```

Native shell projects and packaging still require SDK setup and real device tests. No production build is verified. See [architecture decision](docs/architecture/ADR-001-web-core.md) and [platform matrix](docs/architecture/PLATFORM_MATRIX.md). The historical integration ZIP is retained as reference only; the newer user-supplied breezze-brand-assets.zip is the authoritative Breezze branding source.

## Product direction (November 2026)

Breezze targets **both music audio and music video** with provider-correct playability. The **mobile interface follows current YouTube Music–inspired navigation** (Home, Search with Explore, Library), while **web and desktop follow the Spotify-style workspace hierarchy** (library sidebar, center discovery, right Now Playing, bottom player). Neither service is used as a music data source other than `sigma67/ytmusicapi`.

The full product requirements are tracked in [Breezze V8 product contract](docs/product/BREEZZE_V8_PRODUCT_CONTRACT.md) and [74-capability registry](docs/product/FEATURE_REGISTRY.json); designs are in [mobile and desktop UI contract](docs/design/PLATFORM_DESIGN_CONTRACT.md). High-end requested features are tracked with feasibility gates; planned does not mean implemented.

## Distributed media and recommendations

Breezze does **not** operate a commercial media CDN/DRM service; provider-controlled players deliver playable content. The app resolves **ytmusicapi** metadata and playability, then reacts to actual player state while persisting history/playlist metadata only. The next-track pipeline warms metadata, **never media chunks**. See [distributed streaming](docs/architecture/DISTRIBUTED_STREAMING_V8.md) and [local recommendations](docs/architecture/RECOMMENDATION_ENGINE_V8.md). Run the TypeScript state/recommendation unit tests with `npm run test:domain`.

## Repository layout and entry points

The active app is **real source code**, not a packaged ZIP or Flutter app:

```text
src/main.tsx                 React entry point
src/App.tsx                  Responsive music client and player
src/styles.css               OLED layout and responsive design
src/api/ytmusic.ts           Typed client for ytmusicapi gateway
src/player/YouTubePlayer.tsx Embeddable fallback renderer (no YouTube API key)
src/player/YTMusicStreamPlayer.tsx Native ytmusicapi audio/video stream renderer
src/domain/                  Playback/session logic and recommendation rules
services/ytmusicapi_gateway/ Python ytmusicapi gateway; metadata and expiring format descriptors only
tests/                       Backend unit/contract tests
src-tauri/                   Tauri 2 desktop shell (packaging unverified)
capacitor.config.ts          Capacitor mobile configuration (native projects pending)
docs/                        Architecture, 74-feature registry and research
sql/                         Review-only database migration
.github/workflows/           CI for frontend, domain and gateway
```

The **default branch** is intended to show these files directly, and `run.sh`
starts both local discovery and web UI after dependencies are installed.
There is no `main.dart` because the agreed active framework is React.
Native Android/iOS projects and signed desktop packages remain unfinished.

## Official Breezze branding and navigation

`breezze-brand-assets.zip` is the authoritative brand source. Only its **five exact official SVG vectors** are in `public/brand/`, not the extra B-note/glossy/cropped variants from older archives. Brand asset hashes are checked in CI.

The **73 original Breezze UI control SVGs** in `public/icons/` follow a rounded iPhone/Apple Music-inspired visual language, but do not copy Apple's symbol assets. They load through normal image elements in all targeted webviews, so they do not require Apple-specific UI libraries.

See [brand provenance](docs/design/BRAND_ASSET_PROVENANCE.md), [icon system](docs/design/CROSS_PLATFORM_ICON_SYSTEM.md), and [platform acceptance matrix](docs/architecture/PLATFORM_MATRIX.md). Actual Android/iOS builds, Windows/macOS packaging and distribution-specific Linux codec/WebKitGTK support still require testing.

## Current V8 experience foundation

The code includes onboarding, guest/local profile switching, privacy settings,
activity, real discovery/search, artist/album pages, playlist CRUD and montage
covers, optional tiny custom image covers, native SVG UI controls and a
native ytmusicapi audio/video player with optional iframe rendering fallback. These features are **in development**. They do not
constitute signed mobile binaries, real cross-platform playback tests or
Supabase cloud accounts. Full details: [implementation and cloud roles](docs/architecture/V8_EXPERIENCE_IMPLEMENTATION.md).

The current backend binds to loopback for development and must not be exposed
on Railway/Cloudflare without HTTPS, authentication and rate limiting. No
music/video storage or proxy is required.

## Verified ytmusicapi method coverage

The source audit maps `get_song`, `get_watch_playlist`, `get_artist`,
`get_charts`, `get_mood_categories`, `get_lyrics`, `get_song_credits` and
`get_song_related` to the current gateway and frontend where supported.
See [ytmusicapi direct-source audit](docs/research/YTMUSICAPI_FULL_SOURCE_AUDIT.md).
Personal account-library methods may need **ytmusicapi browser authentication**,
which is different from a YouTube Data API developer key. No credentials are
configured or committed in this repository. Live no-auth testing found real
search results but `get_song` returned `LOGIN_REQUIRED` on the sampled track.

## Reliability fixes and native smoke checks

[See the V8 reliability repair audit](docs/quality/V8_RELIABILITY_REPAIR.md). This documents
codec fallback, working mobile queue, corrected live-provider response shapes, and
platform-specific blockers. The native compile smoke is manual-only and makes no
release. The React web build and Python mock contracts do **not** prove real
provider audio/video playback, Cloudflare/Railway deployment, or all Linux distros.

## Optional private OAuth integration for local development

The separate **private diagnostic CLI** can construct an authenticated
ytmusicapi client using a user-approved OAuth token and matching Google OAuth
client ID/secret. The public HTTP gateway **never** loads one person's
OAuth session. No credentials are needed for the guest video attempt.
Configuration is documented in
[private ytmusicapi OAuth setup](docs/architecture/YTMUSIC_PRIVATE_OAUTH_SETUP.md).
This does not sign in every Breezze user automatically and must not use a
shared personal Google account in a public gateway. No Google Cloud OAuth
project/client or consent session has been created by this change.

## Optional private browser authentication for LOGIN_REQUIRED

Breezze's private `auth_probe` CLI also accepts a locally stored
`ytmusicapi` **browser** session (`BREEZZE_YTMUSIC_BROWSER_FILE`). This is
separate from the existing OAuth option; setting both is rejected. The helper
`python -m services.ytmusicapi_gateway.auth_browser_setup` collects headers
from the **developer's own desktop browser** and writes a private file; the
safe probe `python -m services.ytmusicapi_gateway.auth_probe --video-id VIDEO_ID`
checks upstream status without printing sessions or signed URLs. See
[private browser authentication](docs/architecture/YTMUSIC_PRIVATE_BROWSER_SETUP.md).
This is **not configured with any account** and **does not prove that direct
audio playback works**. Never publish a shared personal browser session.

## Guest video playback (no Google login)

The app now attempts official embedded YouTube playback by default using
a validated, already-discovered video ID. The public HTTP playback endpoint
does the same without making the account-restricted `get_song` call.
Users are **not** asked for developer OAuth credentials, cookies or Google passwords.
See [guest playback boundaries](docs/architecture/GUEST_PLAYBACK.md).
The provider's embedded player still decides which videos can actually play.

## LOGIN_REQUIRED fix and remaining limitation

The default public playback route no longer calls unauthenticated
`ytmusicapi.get_song`. The live smoke report distinguishes the app's guest
video attempt (`playerStatus=GUEST_PUBLIC_UNVERIFIED`) from a separate
optional direct-player probe (`upstreamGetSongStatus`, possibly
`LOGIN_REQUIRED`). This prevents a metadata-only provider restriction from
being confused with the user's own iPhone login. It does **not** grant
full-length audio access, make all YouTube embeds playable, or let the app
silently reuse another app's Google session. Per-user Google OAuth consent
and authorized music playback are separate workstreams.

## Audio fallback for the primary catalog

`ytmusicapi` remains Breezze's discovery catalog and first audio source. When
it has no supported audio stream, the gateway can search Internet Archive's
public read API without a user login, OAuth token, API key or secret. Breezze
only accepts an exact title/artist match with a full audio file and an
allowlisted CC0, CC BY, CC BY-SA or public-domain-mark license. Restricted,
nonmatching and non-open recordings are rejected. This is a usable no-secret
fallback for independently released and historical open-catalog music; it
cannot unlock copyrighted commercial masters that are not openly licensed.
Real full-length playback still depends on the source file being reachable and
the device/browser decoding it; playback is not marked verified until the
player reports actual audio events.
