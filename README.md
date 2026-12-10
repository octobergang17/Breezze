# Breezze

Breezze is based on the actual Convx application source at revision `00377fe3b6ff63dfaa8abb385c6035eb137a596f`, with original Breezze branding and OLED defaults. The root Gradle project replaces the former React/Python application. This is a migration candidate, not a verified public release. BitChord source is retained for settings and engine linkage. Upstream release workflows are archived, not activated. See LICENSE and NOTICE.

## Platform commitment

Breezze remains a music and music-video streaming platform for Web, iOS, Android, macOS, Windows and Linux. The upstream source replacement is not a reduction in that scope. Android has the original full app; the KMP shared code and iOS controller are present, with a thin iOS host at clients/kmp/iosHost. A desktop host at clients/kmp/desktopHost mounts original Convx shared screens with a JavaFX audio transport; compilation, packaging, video and device acceptance remain pending. A browser host using Convx source components still needs implementation and acceptance. Do not merge this replacement into the active release branch until every platform has its own working entry point and audio/video acceptance evidence.

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/breezze-logo-white.svg">
    <img src="public/brand/breezze-logo-black.svg" width="420" alt="Breezze">
  </picture>
  <p>Independent music and music-video experience.</p>
</div>

The official Breezze marks in `public/brand/` are the sole product identity. Upstream code, functional icons and layouts may be reused, but upstream logos, promotional art and release links are not Breezze branding. Preserve source attribution and license notices.

## Features

### Playback

- Browse and stream music through the integrated InnerTube client.
- Keep listening in the background with notification, lock-screen, and Android Auto controls.
- Save music for offline listening and manage a local library.
- Build queues and playlists, set a sleep timer, change playback speed, and use the equalizer.
- Use crossfade, Automix, and DJ-style transitions.

### Lyrics and artwork

- Follow synchronized lyrics with word-level highlighting.
- Explore animated artwork and album-inspired colors.
- Browse lyrics from multiple providers.

### Library and integrations

- Browse local music and network shares, including SMB and WebDAV.
- Import playlists from Spotify.
- Connect Discord Rich Presence, Last.fm, music recognition, and Listen Together.

### Interface

- Frosted, refractive glass surfaces for menus, sheets, and floating controls.
- Cupertino-style controls built for the shared HIG and Android interaction patterns.
- Adaptive themes and layouts for phones and wider screens.

## Release status

This migration is not a verified public release. Use only Breezze builds from this repository after platform acceptance. Upstream APKs are not Breezze releases.

## Project structure

Breezze is a Gradle multi-module Android project. Keep code in the module that owns the capability, and use its existing public APIs when another module needs it.

| Path | Responsibility |
| --- | --- |
| `app/` | Android application, screens, ViewModels, navigation, playback service, persistence, and app wiring. |
| `hig/` | Shared Cupertino-style controls, theme primitives, accessibility helpers, and glass utilities. |
| `innertube/` | InnerTube client and related models. |
| `lyrics/` | Lyrics providers, parsing, and lyrics support. |
| `canvas/` | Animated canvas and catalog features. |
| `artwork/` | Artwork loading, caching, and transitions. |
| `spotify/` | Spotify authentication and playlist import. |
| `integrations/` | Discord, Last.fm, music recognition, and related integrations. |
| `network-storage/` | SMB and WebDAV music sources. |
| `spine/` | Add-on module hosting and lifecycle. |
| `listen-together-server/` | Server component for Listen Together. |

The Android app uses Jetpack Compose for UI, Media3 for playback, Room for the local library, and DataStore for preferences. App modules are wired through the existing Hilt setup.

## Build locally

### Requirements

- JDK 21
- Android Studio with Android SDK 37 installed
- Android NDK for native components

Clone the repository, open it in Android Studio, and let Gradle sync. To build a debug APK or run unit tests from a terminal:

```bash
./gradlew :app:assembleUniversalFossDebug
./gradlew :app:testUniversalFossDebugUnitTest
```

On Windows, use `gradlew.bat` with the same task names. The `Foss` build omits Google Play services; the `Gms` build includes Google Cast support.

## Credits

Breezze builds on upstream open-source work. The following credits preserve the original source lineage.

- **Convx** by [Cosmic Taser](https://github.com/cosmictaserdev-creator) ([Repository](https://github.com/cosmictaserdev-creator/Convx)) — primary application source and architecture.

- **Vivi Music** by [vivizzz007](https://github.com/vivizzz007) ([Repository](https://github.com/vivizzz007/vivi-music)) — the base app Convx was forked from.
- **Mochy Music** by [realidkroo](https://github.com/realidkroo) ([Repository](https://github.com/realidkroo/Mochy-Music)) — the player sheet handle, flow lyrics page, and player motion are adapted from Mochy, along with design inspiration for several features.
- **BitChord** by [kushagrasinghx](https://github.com/kushagrasinghx) ([Repository](https://github.com/kushagrasinghx/BitChord)) — the lyrics providers and parsers, and the lyrics panel, are adapted from BitChord.
- **Flamingo** by [Yos-X](https://github.com/shouryadixitisverycool) ([Repository](https://github.com/shouryadixitisverycool/Flamingo)) — the lyrics renderer and player chrome values.
- **MeloX-Android** by [lladlam](https://github.com/lladlam) ([Repository](https://github.com/lladlam/MeloX-Android)) — the artwork transition timing in `artwork/`.
- **Square** by [Lelonio](https://github.com/Lelonio) ([Repository](https://github.com/Lelonio/Square)) — official music video matching.
- **compose-hig** by [ienground](https://github.com/ienground) ([Repository](https://github.com/ienground/compose-hig)) — portions of the `hig/` module.
- **librespot** by [librespot-org](https://github.com/librespot-org) ([Repository](https://github.com/librespot-org/librespot)) — the Spotify Connect core vendored under `spotify/native/vendor/`.

The full license and attribution details live in [NOTICE](NOTICE).

## Contributing

Bug reports, fixes, and feature contributions are welcome. Start with the [Contributing Guide](.github/CONTRIBUTING.md), follow the [Code of Conduct](CODE_OF_CONDUCT.md), and read the [Security Policy](SECURITY.md) before reporting a vulnerability.

AI agents should also follow the [Agent Contribution Guide](AGENT_CONTRIBUTION_GUIDE.md). Its Android, animation, code review, and requirement discovery skills are bundled under [`contributor/skills/`](contributor/skills/) and work offline.

## Legal

Breezze is independent and is not affiliated with, endorsed by, or connected to YouTube, Google, or their affiliates. Third-party interfaces may change or stop working. Follow applicable laws and service terms.

The integrated GPL-3.0 source remains licensed under the GNU General Public License v3.0. See [LICENSE](LICENSE), [NOTICE](NOTICE) and [LICENSES/MIT.txt](LICENSES/MIT.txt) for license and attribution details.
