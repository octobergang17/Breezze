# Breezze V8

**Status:** development foundation; release freeze remains active.

## Architecture

Flutter is no longer the active application framework. Breezze shares one **React + TypeScript + Vite** interface across:
- Web/PWA — modern browsers
- Android/iOS — Capacitor native shells
- Windows/macOS/Linux — Tauri 2 desktop shells

**Only music source:** [sigma67/ytmusicapi](https://github.com/sigma67/ytmusicapi). The Python gateway under `services/ytmusicapi_gateway` provides search, artist, album, home, queue, lyrics and player responses. It is stateless and stores no media. No Spotify, Deezer, Audius, Jamendo, Radio Browser or music catalog database is part of the new web client.

**Playback:** Provider-permitted YouTube embedded playback is the initial integration. `ytmusicapi.get_song()` can expose adaptive audio information, but no playback URL is assumed universally playable or authorized. Breezze cannot promise removal of ads from a third-party embed or universal offline downloads.

## Development

```sh
npm install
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
src/player/YouTubePlayer.tsx Official YouTube IFrame API integration
src/domain/                  Playback/session logic and recommendation rules
services/ytmusicapi_gateway/ Python metadata-only gateway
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
covers, optional tiny custom image covers, native SVG UI controls and an
embedded provider player. These features are **in development**. They do not
constitute signed mobile binaries, real cross-platform playback tests or
Supabase cloud accounts. Full details: [implementation and cloud roles](docs/architecture/V8_EXPERIENCE_IMPLEMENTATION.md).

The current backend binds to loopback for development and must not be exposed
on Railway/Cloudflare without HTTPS, authentication and rate limiting. No
music/video storage or proxy is required.
