# Breezze V8 engineering instructions

Read these project contracts before proposing, generating or changing source code:
1. `docs/product/BREEZZE_V8_PRODUCT_CONTRACT.md`
2. `docs/product/FEATURE_REGISTRY.json`
3. `docs/design/PLATFORM_DESIGN_CONTRACT.md`
4. `docs/architecture/MEDIA_AND_CAPABILITY_GATES.md`
5. `docs/architecture/ADR-001-web-core.md`

Do **not** revert to Flutter. One React/TypeScript frontend, Capacitor Android/iOS, Tauri 2 Windows/macOS/Linux, and web/PWA.

**Design:** Mobile follows current YouTube Music UX patterns; desktop/web follows Spotify-inspired three-column workspace. Keep original Breezze identity, OLED #000 backgrounds, silent-white interactions, and user-provided icon/mark. No copied brand assets/proprietary code.

**Single music source:** sigma67/ytmusicapi only. Do not add Spotify, Deezer, Audius, Jamendo, Radio Browser, Apple Music or any competing audio source as a backend. Source names only for UX inspiration, capability comparison or citation. Never fabricate music data, direct audio access or playback success.

**Playback:** Native/embedded features must respect capabilities and provider restrictions. Do not bypass DRM, signed URL protection or subscription access. Distinguish playable audio from a metadata-only API response, and accurately label video/ audio mode availability. No media downloads, commercial catalog storage, upload lockers or media relay. Only authorized user metadata, favorites, playlists, history, settings and approved user cover images may persist.

**Product scope:** Every item in FEATURE_REGISTRY is a requested goal; a planned item is NOT implemented. Unsupported high-end features (ALAC/Atmos, Apple exclusives, offline downloads) are gated, not silently marked complete.

**Implementation:** Source files must be real, use strongly typed contracts and real UI actions, unit tests, error handling, accessibility, privacy and performance. Keep plans and evidence in GitHub. Work on a reviewable development branch, draft PR, no automatic merge and **no release** until full acceptance.

If existing archive contains Flutter or original Breezze marks, inspect and migrate legitimate source/assets before deleting anything. Do not claim the ZIP has been inspected without access to its bytes.

**Distributed playback and intelligence:** Implement according to `docs/architecture/DISTRIBUTED_STREAMING_V8.md` and `docs/architecture/RECOMMENDATION_ENGINE_V8.md`. Do not propose Breezze-run audio CDN/DRM/large microservice or transcoding infrastructure without a revised, authorized product scope. The client owns playback UI state; real provider/player events own playback truth. Preload next metadata, not media chunks. Recommendations must rank only real ytmusicapi candidates based on consented/local interactions; no fake ML claims. Tests: `npm run test:domain`.

**Brand and icon authority (2026-11-29):** `breezze-brand-assets.zip` is the ONLY official identity source: `breezze-app-icon.svg`, white/black `breezze-logo` and white/black `breezze-symbol`. Use the SHA-256 checksum tests. Never invent extra B-note or glossy-logo variants. The separate 73-icon Breezze navigation library is iPhone/Apple Music-inspired but **original, platform-neutral**, built as standalone SVGs under `public/icons/` and exposed via `src/ui/icons.ts`. It MUST work in Android/iOS Capacitor, web browsers, Windows/macOS/Linux Tauri webviews; no SF Symbols, SwiftUI, Apple-exclusive renderer or CSS mask dependency. Test WebKitGTK codecs/packaging per Linux distro; do not assert all Linux distros are already verified.
