# Breezze

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/breezze-logo-white.svg">
    <img src="public/brand/breezze-logo-black.svg" width="420" alt="Breezze">
  </picture>
</div>

Breezze plays music and music videos, with OLED defaults and album artwork that colors the Home screen.

## Platform builds

| Platform | Source and current coverage |
| --- | --- |
| Android | CI builds SDK 37 FOSS and GMS debug APKs and runs both unit suites. |
| iOS | The [SwiftUI host](clients/kmp/iosHost) uses the shared music controller and AVPlayer. Simulator launch passed. Physical-device playback and in-app video acceptance are pending. |
| macOS, Windows, Linux | The [desktop host](clients/kmp/desktopHost) uses the shared catalog and playback UI. CI produced a macOS DMG, a Windows MSI, and Linux x64 and ARM64 DEBs and portable archives. Linux CI exercised local audio and video. [Desktop packages](https://github.com/octobergang17/Breezze/actions/runs/48572750474) |
| Web | Chromium acceptance covers settings persistence, local audio and video, and the Breezze browser companion connection. Live provider playback still needs an authenticated session test. [Web client](upstream/bit_chord/web) |

Build the browser companion for your Breezze web origin using `BITCHORD_SITE_ORIGINS` and the extension's `package` script in the BitChord web workspace. Build the app with `VITE_PARTY_SERVER_URL` pointing to your deployment of the [imported backend](upstream/bit_chord/backend). Use the workspace's pinned pnpm version and lockfile.

Use the official Breezze marks in [`public/brand/`](public/brand) for product branding.

## Android features

### Playback

- Browse and stream music through the integrated InnerTube client.
- Keep listening in the background with notification, lock-screen, and Android Auto controls.
- Save music for offline listening and manage a local library.
- Build queues and playlists, set a sleep timer, change playback speed, and use the equalizer.
- Use crossfade, Automix, and DJ-style transitions.

The Android audio resolver has retired its built-in TIDAL proxy and private JioSaavn adapters. Full-length support for either service requires a provider-authorized integration and entitlement checks. The source inventory records the retired code.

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

Public release acceptance is pending. Breezze release builds will be listed in this repository's [GitHub Releases](https://github.com/octobergang17/Breezze/releases).

See the [release acceptance inventory](docs/architecture/RELEASE_ACCEPTANCE_INVENTORY.md) for the active code paths, test evidence and outstanding gates.

## Project structure

Breezze is a Gradle multi-module Android project. Keep code in the module that owns the capability, and use its existing public APIs when another module needs it.

| Path | Responsibility |
| --- | --- |
| `app/` | Android application, screens, ViewModels, navigation, playback service, persistence, and app wiring. |
| `core/hig/` | Shared Cupertino-style controls, theme primitives, accessibility helpers, and glass utilities. |
| `core/innertube/` | InnerTube client and related models. |
| `feature/lyrics/` | Lyrics providers, parsing, and lyrics support. |
| `canvas/` | Animated canvas and catalog features. |
| `artwork/` | Artwork loading, caching, and transitions. |
| `spotify/` | Spotify authentication and playlist import. |
| `integrations/` | Discord, Last.fm, music recognition, and related integrations. |
| `network-storage/` | SMB and WebDAV music sources. |
| `spine/` | Add-on module hosting and lifecycle. |
| `listen-together-server/` | Server component for Listen Together. |

The Android app uses Jetpack Compose for UI, Media3 for playback, Room for the local library, DataStore for preferences, and Koin for dependency injection.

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

On Windows, use `gradlew.bat` with the same task names. The `Gms` build includes Google Cast support through Google Play services.

### Android listening servers

Breezze builds can set `BREEZZE_PARTY_SERVER_URL` for the HTTPS party backend and `BREEZZE_LISTEN_TOGETHER_SERVER_URL` for the WSS room backend in `local.properties` or the build environment. Both endpoints are optional public URLs. Leave them empty to make the user choose a self-hosted service in the corresponding in-app settings. When using a custom room backend, its participants need the same server configured.

## Reproduce the upstream inventory

Run these commands from a full checkout with the pinned import in Git history.

```sh
python3 -B tools/test_upstream_source.py
python3 tools/audit-upstream-source.py --inventory-json upstream-inventory.json
```

The report compares committed `HEAD` with import baseline `1411cd2d65d9a6e8330819b7ae16863bfe7ee147`. Each original path maps to its target, Git blob IDs and change status. The four BitChord settings models also identify their native copies. The audit checks both copies against the pinned originals and checks preservation of donor license files and the original Convx notice.

Under `gradle.builds`, each project's `reachable_from` lists native entry points with a path through literal `api`, `implementation` or `runtimeOnly` project dependencies. An empty list flags an included module for review in that build. `gradle.no_host_path` lists module scripts outside all traced paths, including the standalone BitChord reference modules. This static check does not evaluate Gradle conditions, distinguish source sets, trace web or backend imports, or prove runtime use. Verify each candidate against the application's actual call chain before changing dependencies.

## Credits

Breezze uses Convx application source at revision `00377fe3b6ff63dfaa8abb385c6035eb137a596f` and imports the BitChord browser client, Listen Together backend, and native settings models. The source inventory checks both imported snapshots. [Source inventory](tools/audit-upstream-source.py)

- **Convx** by [Cosmic Taser](https://github.com/cosmictaserdev-creator) ([Repository](https://github.com/cosmictaserdev-creator/Convx)) — primary application source and architecture.
- **Vivi Music** by [vivizzz007](https://github.com/vivizzz007) ([Repository](https://github.com/vivizzz007/vivi-music)) — the base app Convx was forked from.
- **Mochy Music** by [realidkroo](https://github.com/realidkroo) ([Repository](https://github.com/realidkroo/Mochy-Music)) — the player sheet handle, flow lyrics page, and player motion are adapted from Mochy, along with design inspiration for several features.
- **BitChord** by [kushagrasinghx](https://github.com/kushagrasinghx) ([Repository](https://github.com/kushagrasinghx/BitChord)) — browser client, Listen Together backend, settings models, lyrics providers, parsers, and lyrics panel.
- **Flamingo** by [Yos-X](https://github.com/shouryadixitisverycool) ([Repository](https://github.com/shouryadixitisverycool/Flamingo)) — the lyrics renderer and player chrome values.
- **MeloX-Android** by [lladlam](https://github.com/lladlam) ([Repository](https://github.com/lladlam/MeloX-Android)) — the artwork transition timing in `artwork/`.
- **Square** by [Lelonio](https://github.com/Lelonio) ([Repository](https://github.com/Lelonio/Square)) — official music video matching.
- **compose-hig** by [ienground](https://github.com/ienground) ([Repository](https://github.com/ienground/compose-hig)) — portions of the `core/hig/` module.
- **librespot** by [librespot-org](https://github.com/librespot-org) ([Repository](https://github.com/librespot-org/librespot)) — the Spotify Connect core vendored under `spotify/native/vendor/`.

The full license and attribution details live in [NOTICE](NOTICE).

## Contributing

Bug reports, fixes, and feature contributions are welcome. Start with the [upstream Contributing Guide](upstream/convx-original-github/CONTRIBUTING.md), follow the [Code of Conduct](CODE_OF_CONDUCT.md), and read the [Security Policy](SECURITY.md) before reporting a vulnerability.

AI agents should also follow the [Agent Contribution Guide](AGENT_CONTRIBUTION_GUIDE.md). Its Android, animation, code review, and requirement discovery skills are bundled under [`contributor/skills/`](contributor/skills/) and work offline.

**Agent contributor:** GitHub Copilot coding agent (`copilot-swe-agent[bot]`), which contributes isolated, tested engineering changes for review and Breezze integration.

## Legal

Breezze is independent and is not affiliated with, endorsed by, or connected to YouTube, Google, or their affiliates. Third-party interfaces may change or stop working. Follow applicable laws and service terms.

The integrated GPL-3.0 source remains licensed under the GNU General Public License v3.0. See [LICENSE](LICENSE), [NOTICE](NOTICE) and [LICENSES/MIT.txt](LICENSES/MIT.txt) for license and attribution details.
