# Media, licensing, quality and feature feasibility gates

This document prevents a requested **premium-style feature experience** from being mistaken for provider-granted capabilities.

| Feature or request | Provider reality | Breezze decision |
|---|---|---|
| Full-length music audio | ytmusicapi `get_song` may return `streamingData.adaptiveFormats`; no universal working raw stream guarantee | Experimental descriptors only, source/embed rules, live playability and codec validation needed |
| Music videos | Video IDs and metadata returned for applicable content | Test provider-permitted iframe or app route on every target |
| Seamless studio-audio/video toggle | `get_watch_playlist` may return song/video `counterpart` | Pair by exact provider ID, seek where permitted, retain queue; fallback for unmapped tracks |
| 256kbps audio | Quality values depend on actual source and access | Display verified bitrate only, never hardcode |
| Apple Music ALAC 24/192 lossless | Requires ALAC source and rights; ytmusicapi does not supply Apple catalog | Block until alternative source explicitly approved |
| Dolby Atmos/spatial head tracking | Requires genuine Atmos masters and native renderer | Block absent source + native support |
| Beat-matched AutoMix / vocal separation | Requires decoded audio and independent PCM processing not supported by embeds | Research only under authorized content and streaming constraints |
| Offline downloads / smart caching of songs and videos | Contradicts storage-less policy and may violate provider playback restrictions | Out of scope. No bypass/unauthorized downloader |
| Background/screen-off audio | Subject to provider, OS, webview and media-session rules | Per-OS acceptance, don't mislabel untested |
| Apple-exclusive catalog/radio/Sing/Continuity/Classical app | Service-specific rights/technology | Reimplement independent UX where possible, not a promise of access to exclusives |
| User cloud music locker and metadata tag editing | Requires actual user media files and uploads | Excluded under no media/local music requirement |
| AI radio, playlist prompts, friends, collaborative queues, statistics | Can use metadata IDs and opted-in history | Feasible in staged releases; require secure user data and privacy controls |
| No ads/subscription from Breezze | Breezze can avoid its own ads/paywall, not provider-served ads | Free/no first-party ads; don't claim external player is ad-free |
| Liquid Glass on all devices | Native Apple optical effects are unavailable as-is on non-Apple webviews | Brand-original optimized WebGL/CSS/native variants, reduced-motion fallback |

**Quality gates:** YouTube Music API success != usable audio; returned stream URL != permission; nonempty lyrics != word timestamps; registered feature != implemented feature; CI web build != signed desktop/mobile binary.

**Platform checks:** Web/PWA/Chrome/Edge/Firefox/Safari, Android WebView, iOS WKWebView, Windows WebView2, macOS WKWebView, Linux WebKitGTK. Test media focus, interruptions, codec support, accessibility and native packaging separately.

**Security:** No credential exposure, no open proxy media gateway, no persistence of signed stream URLs, strict validation, metadata-only RLS, recording of opt-in consent, secure collaborative share controls.
