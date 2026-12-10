# Breezze

Breezze is based on the actual Convx application source at revision `00377fe3b6ff63dfaa8abb385c6035eb137a596f`, with original Breezze branding and OLED defaults. The root Gradle project replaces the former React/Python application. This is a migration candidate, not a verified public release. BitChord source is retained for settings and engine linkage. Upstream release workflows are archived, not activated. See LICENSE and NOTICE.

## Platform commitment

Breezze remains a music and music-video streaming platform for Web, iOS, Android, macOS, Windows and Linux. The upstream source replacement is not a reduction in that scope. Android has the original full app; the KMP shared code and iOS controller are present, with a thin iOS host at clients/kmp/iosHost. A desktop host at clients/kmp/desktopHost mounts original Convx shared screens with a JavaFX audio transport; compilation, packaging, video and device acceptance remain pending. A browser host using Convx source components still needs implementation and acceptance. Do not merge this replacement into the active release branch until every platform has its own working entry point and audio/video acceptance evidence.

![Official Breezze logo](public/brand/breezze-logo-black.svg#gh-light-mode-only)
![Official Breezze logo](public/brand/breezze-logo-white.svg#gh-dark-mode-only)

## Brand identity

Breezze uses its own official logos, symbols and app icons. The canonical vector originals are in [public/brand](public/brand). Imported upstream source code, generic UI controls and engineering patterns do not authorize shipping upstream product marks, release promotions, or donation branding. Preserve OLED defaults and artwork-derived ambient colors. Keep compatible internal identifiers, provider names and required license notices intact.

## Source and attribution

Breezze incorporates source from [Convx](https://github.com/cosmictaserdev-creator/Convx) and [BitChord](https://github.com/kushagrasinghx/BitChord). See [LICENSE](LICENSE) and [NOTICE](NOTICE) for attribution. Upstream releases are not Breezze releases. See the upstream repositories for their original documentation.
