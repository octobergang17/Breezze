# ADR-001 — React web core + Capacitor + Tauri 2

**Date:** 2026-11-29. **Decision:** Adopted as the next Breezze V8 technical foundation.

## Selection

- One React 19 + TypeScript strict + Vite UI, design-token system, navigation and music models.
- Capacitor on Android/iOS, including native plugins for media session, lifecycle, notifications, audio focus, lock-screen controls and interruption handling where permitted.
- Tauri 2 on Windows/macOS/Linux, with Rust used only for privileged OS integration. Webviews: WebView2 (Windows), WKWebView (macOS), WebKitGTK (Linux).
- Standalone React web build; the user-supplied Breezze app icon and manifest are now present; still add service worker and perform web installation tests.
- sigma67/ytmusicapi **sole music-data source**, accessed through a secure stateless Python gateway. The provider can return `streamingData.adaptiveFormats` via `get_song` in some cases; playback status, stream URL validity and licensing still require verification. Use provider-permitted embed first. No DRM or signature bypass; no media relay, file storage or third-party platform aggregation.
- Only metadata, user profiles, playlists, favorites, settings and listening history may be persisted.

## Why not Flutter or one wrapper?

Flutter was explicitly rejected as the long-term framework. Tauri 2 can target mobile too, but Capacitor's established mobile web-to-native integration is preferable for critical audio focus and handset lifecycle, while Tauri targets efficient desktop packaging. This adds two **thin native wrappers**, not two copies of the app UI. Electron has broader uniform Chromium behavior but higher runtime footprint. React Native would leave Linux desktop and PWA requiring more separate adaptation.

## Runtime topology

```mermaid
flowchart TB
 U[React and TypeScript shared UI] --> W[Web / PWA]
 U --> M[Capacitor Android + iOS]
 U --> D[Tauri 2 desktop]
 U --> G[Typed metadata API]
 G --> Y[Python ytmusicapi]
 U --> E[Permitted YouTube embedded player]
 U --> H[Private user metadata + history]
```

A browser cannot run Python directly, so a stateless HTTPS gateway or a platform-specific securely packaged service is necessary. The gateway never hosts or caches recordings. No local catalog or audio storage.

## UI contract

Four primary tabs: Home, New/Explore, Library, Search. OLED #000 base; white interaction/selection; original Breezze mark, wordmark and icons (now extracted from the supplied historical repo archive and imported); accessible focus and reduced motion; artwork-led cards; persistent mini-player; real artists and thumbnails; functional queue with previous and next; lyrics, song/video switch, activity, profile, account switch and playlists in later verified stages.

## Risks and verification

- Linux WebKitGTK packages and codecs differ by distribution; no promise that every Linux build works without matrix testing.
- iOS webview, YouTube embedding, background playback, PiP, lock-screen controls and Bluetooth require physical acceptance.
- Web and native app networking differ: no hardcoded localhost for shipped phones.
- No guarantee of audio URLs in all `ytmusicapi` player responses. Unavailable responses must not be displayed as successful playback.
- A third-party embed can show provider advertising; Breezze's own UI contains no advertisements.
- Do not ship or merge without a verified source/license audit, CI, native media tests, accessibility audit and release approval.
- Retain the historical `breezze-ytmusicapi-integration.zip` as read-only source provenance. The separate user-uploaded `Breezze-main.zip` supplied official brand SVGs now used by the React UI; no old Flutter/backend source was imported.

## Sources

https://capacitorjs.com/docs  
https://tauri.app/  
https://tauri.app/reference/webview-versions/  
https://github.com/sigma67/ytmusicapi