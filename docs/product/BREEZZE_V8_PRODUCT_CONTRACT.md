# Breezze V8 — complete product requirements and feature contract

**Updated:** 2026-11-29. **Status:** project specification, NOT a statement that all features are implemented.  
**Source of truth:** [FEATURE_REGISTRY.json](FEATURE_REGISTRY.json) (74 individually tracked capabilities), [platform design](../design/PLATFORM_DESIGN_CONTRACT.md) and [media gates](../architecture/MEDIA_AND_CAPABILITY_GATES.md).

## 0 — Immutable project constraints

1. Music-data discovery and player responses use **only [sigma67/ytmusicapi](https://github.com/sigma67/ytmusicapi)**. No Spotify, Deezer, Jamendo, Audius, Radio Browser, Apple Music or other provider backend in code. Spotify/Apple/YouTube Music are *UX and feature references*, not licensed catalog sources or dependencies.
2. Breezze is **free of first-party advertising, subscriptions and premium tiers**. It cannot guarantee removing or skipping ads served by external player providers and cannot override those providers' subscription or playback controls.
3. Breezze is **storage-minimal**: only opt-in history, accounts, playlists, likes, recommendations preferences, user-created cover references and metadata, never recordings or commercial music/video catalog files. Normal in-memory playback buffers do not count as catalog storage.
4. Audio **and** video are first-class product modes. Use provider-supported streams/embeds, distinguish official recordings from uploaded videos, and preserve queue/position when switching is technically possible; do not fake it.
5. One React+TypeScript experience, **mobile inspired by YouTube Music's current flows**, **web/desktop inspired by Spotify's workspace organization**, both branded Breezze. Capacitor Android/iOS, Tauri 2 Windows/macOS/Linux, web/PWA.
6. Genuine official Breezze mark, wordmark and icons from approved project assets. Entire base #000 OLED with silent-white interactive design, accessible contrast and reduced motion.
7. **No release until functional and real-device verification.** No fabricated catalog results, playback, audio quality badges, animations or mocked "success" states. No automatic merge.

## 1 — Actual content architecture

```text
React/TypeScript (shared UI, platform-aware responsive layouts)
  Mobile: YouTube Music-inspired compact flow (Capacitor)
  Desktop/Web: Spotify-inspired 3-column flow (Tauri/PWA)
              |
  Domain state: catalog IDs / saved playlists / recommendations
              |
  Stateless typed API -> Python sigma67/ytmusicapi
         |                |                    |
    Music discovery    Player response       Lyrics / Queue
              |
  Platform-approved embedded player / permitted supported media
              |
  OS integration: media sessions / interruptions / accessibility
              |
  Optional private metadata storage only (never media)
```

User-selectable Audio/Video modes must honestly reflect provider playback rights, supported modes and platform state. An embedded YouTube video is *not* proof of standalone direct audio playback. No file downloads or DRM circumvention are in scope under the current storage policy.

## 2 — Complete feature coverage

Every item from the expanded feature request is catalogued with a stable ID and feasibility in [FEATURE_REGISTRY.json](FEATURE_REGISTRY.json). The registry deliberately distinguishes a **requested capability** from a **guaranteed implementation**. Future PRs update individual statuses and attach tests/evidence.

### Audio and playback

- Full song and video playback; studio audio/video switch preserving approximate position where an authorized counterpart exists.
- Play/pause, seek, previous/next, shuffle/repeat, queues, radio queues, mini-player, fullscreen, PiP where available.
- AAC/Opus quality detection and device capability negotiation; no unearned claims of lossless audio or Dolby Atmos.
- User-requested high-end reference features: ALAC 24-bit/192kHz, Dolby Atmos, dynamic head tracking, AutoMix/beat matching/time stretch, crossfade, gapless, Sound Check, music haptics.
- Screen-off/background media, hardware controls, playback interruption recovery, stable volume, sleep timer, casting and queue sync.
- Requests for high-volume music/video downloads, Smart Downloads and 100,000-item offline storage remain **out of scope**, conflicting with no-media-storage and external playback restrictions.

### Lyrics and karaoke

- Plain, line-timed, timed scrolling and potential word-level animation; native lyrics view and attribution.
- Translation and pronunciation aids when rights and data permit; cached lyrics only where specifically authorized.
- Karaoke vocal attenuation, duet view, stem isolation, background vocals and TV microphone are ambitious gated features requiring suitable licensed stems/OS integration; Breezze cannot claim Apple Music Sing or Apple Continuity functionality.

### Discovery, personalization, radio and AI

- Quick Picks, recently played, listen again, trending, albums, new releases, artist recommendations, moods and genres, podcasts, video shows and real imagery.
- Prompt-based playlist playground, user radio, track radio, artist radio, up to 30-artist custom station builder and discovery sliders.
- Weekly mixes, Supermix-style playlists, Replay/Recap, Discover/Archive/New Releases/Mood mixes as **Breezze-generated equivalents**.
- Queue tuner for Familiar, Discover, Deep Cuts, Workout, Chill, Party; sample/video discovery feed.
- AI conversational playlist composer and podcast briefing *only* when privacy, provider data and model permissions are established. Avoid referring to an unrelated product's named assistant as if embedded.
- Speed Dial 3×3; hum-to-search, music recognition/shazam-like matching, tour setlists and live radio only if supported by source or independently licensed infrastructure. Apple-exclusive radio stations are not accessible through ytmusicapi.
- Unofficial/user-uploaded videos, DJ sets, covers, live recordings and remixes may appear *only* if genuinely available and permitted.

### Library and social

- Liked Songs, playlists, favorites, user artist/album/playlist pins, folders, smart rules, history and Replay stats. Metadata records only.
- Real playlist cover montage from first four valid track artworks; optional user-created custom cover if an approved image-only storage choice is accepted.
- Privacy-controlled profiles/account switching, social following, activity inbox and friend recommendations.
- Collaborative playlists, user reactions, QR code listening sessions, synchronized queues, friend mix, comments and moderation through Breezze-owned social metadata services, not Apple SharePlay or Spotify proprietary controls.
- Cloud music locker/uploading personal audio, device-file libraries and cross-service metadata syncing are explicitly excluded under the current no-local-music/no-other-provider rules. Metadata-only cross-device sync remains allowed.
- Classical-specific work/composer/conductor metadata is aspirational and can only use fields actually available from the sole source.

### Visual experience and Liquid Glass-style effects

- OLED black base; silent white interactions; artwork-gradient tint, blurred artwork mesh, skeletons/shimmer, tactile transitions and optional animated/immersive media artwork.
- User-requested glass refinements: adaptive tinting, refraction-like light distortions, specular highlights, morphing pills, concentric geometry and dynamic soft glow.
- Web: create original Canvas/WebGL/CSS approximations with battery/reduced-motion/fallback gates; Apple-only Metal/Core Animation or native SwiftUI materials may be optional future platform adaptations. Do not present native Apple proprietary shaders as available on Linux/Android.
- VisionOS is not a committed release target; no gaze-hover/spatial-glass claims until explicitly adopted.

## 3 — UI/page inventory

Mobile: onboarding -> Home, Search+Explore, Library; immersive player with song/video mode, queue/lyrics tabs, album/artist/playlist detail, samples feed, podcast detail, profile/settings/account, history, activity and playlist editing. Every visible action needs a real destination.

Desktop/web: workspace left library tree -> center Home/Search/Browse/album/artist/playlists -> right Now Playing/activity/lyrics/context -> bottom player. Resizable/collapsible panels, right-click/context menus, drag/drop where practical, keyboard shortcuts and direct playlist editing.

The same data contracts and provider IDs drive both. No unrelated copy of the Spotify app is being embedded.

## 4 — Acceptance and status

- `planned` means specified but not shipped.
- `in_progress` requires branch/code evidence.
- `verified` requires named unit/integration tests, real provider result evidence and OS acceptance if platform-dependent.
- `blocked`/ `out-of-scope` remain visible for requirement tracking; do not silently delete the original user request.
- Production freeze remains until all critical P1/P2 acceptance criteria and policy gates pass.

## 5 — Reference sources

- https://github.com/sigma67/ytmusicapi
- https://9to5google.com/2026/11/17/youtube-music-no-samples-tab/
- https://9to5google.com/2026/06/10/youtube-music-search-bottom-bar-wide/
- https://newsroom.spotify.com/2023-06-20/spotify-desktop-experience-redesign-your-library-now-playing-views-customize/
- https://support.apple.com/en-ae/118295
