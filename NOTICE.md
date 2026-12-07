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

## Convx Cupertino motion

The original `CupertinoTween.kt` is copied verbatim from [Convx, commit 00377fe3b6ff63dfaa8abb385c6035eb137a596f](https://github.com/cosmictaserdev-creator/Convx/blob/00377fe3b6ff63dfaa8abb385c6035eb137a596f/core/hig/src/commonMain/kotlin/zone/ien/hig/CupertinoTween.kt), with its original Apache-2.0 header. Copyright (c) 2023–2024 Compose Cupertino project and open source contributors; (c) 2025 Scott Lanoue; (c) 2026 IENGROUND of IENLAB. See [vendored source](third_party/convx-cupertino-motion/CupertinoTween.kt) and [Apache license](third_party/convx-cupertino-motion/LICENSE). Breezze's CSS maps the source's transition duration and cubic Bézier easing to its web cards; the Kotlin source itself is not compiled in the web application. This import does not include Convx's GPL-3.0 application code.
