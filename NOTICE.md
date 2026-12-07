# Breezze – notices, dependencies and engineering references

Breezze is an independent music client. Breezze's original source is licensed
under the MIT License in [LICENSE](LICENSE).

## Active architecture

Shared React/TypeScript UI (web/PWA), Capacitor (Android/iOS), Tauri 2
(Windows/macOS/Linux), and a small Python **sigma67/ytmusicapi-only** discovery
gateway. Flutter is not the active application stack.

[sigma67/ytmusicapi](https://github.com/sigma67/ytmusicapi) is MIT licensed.
Its software license **does not confer** rights to access or redistribute
music, to bypass playback rules, or to remove advertisements shown by YouTube.

[BitChord](https://github.com/kushagrasinghx/BitChord) is GPL-3.0.
[tryliner/desktop](https://github.com/tryliner/desktop) is a restricted
source-available project. Both are *engineering references only*; no source,
artwork or protected assets have been copied into Breezze.

YouTube Music and Spotify user-interface patterns may inform the information
architecture, but Breezze uses its own components, branding and code. No
Spotify, Apple Music, Deezer or other music-source adapter is included.

The archived `breezze-ytmusicapi-integration.zip` was inspected on
2026-11-29: it contains an older TypeScript prototype, a Python metadata
bridge, tests and a LICENSE, **not Flutter source or official Breezze images**.
It also contains obsolete Radio Browser and YouTube Data API adapters. The ZIP
is retained for source provenance, not used by the active build.

## Convx Listen Together service

The standalone [services/listen-together](services/listen-together/README.md) service is copied from [Convx at 00377fe3b6ff63dfaa8abb385c6035eb137a596f](https://github.com/cosmictaserdev-creator/Convx/tree/00377fe3b6ff63dfaa8abb385c6035eb137a596f/listen-together-server), copyright Convx contributors, under [GPL-3.0](services/listen-together/LICENSE). The worker configuration and local integration documentation are modified for Breezze. The service is not bundled into the MIT React application or deployed. Its GPL license is retained separately.
