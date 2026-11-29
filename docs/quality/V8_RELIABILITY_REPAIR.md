# Breezze V8 — reliability repair and release-blocker evidence

Date: 2026-11-29. PR #6. No release authorized.

## Reproduced source-level issues and fixes

| Problem | Cause observed in repository | Repair | Regression evidence |
|---|---|---|---|
| Mobile Explore unreachable | DESKTOP_NAV excluded new/Explore from MOBILE_NAV | Four primary tabs restored; four-column layout on compact devices | React code + web build |
| Queue button visually toggled but did not open a queue | showQueue changed only an icon; right sidebar hidden on narrow screens | Accessible queue drawer with close and Escape, real metadata-backed rows | New React queue implementation |
| Next/Previous frequently disabled | Queue defaulted to one song when get_watch_playlist failed | Provider-first, discovery-metadata fallback with deduplication | playbackRecovery tests |
| Playing a direct stream could get stuck in error | Highest-bitrate-only format descriptor, no source fallback | Bounded alternative codecs, canPlayType filter, retry through alternate direct media then iframe if available | Python gateway + playbackRecovery tests |
| Failed iframe API initialization prevented subsequent attempts | Failed script remained in DOM after timeout | Remove failed script and restore API callback; retries create a fresh script | TypeScript build; browser integration still required |
| Video/audio mode switch stuck in terminal error state | Playback reducer rejected READY/PLAYING after error | Explicit SWITCH state transition back to resolving, no fabricated playing state | playbackPipeline tests |
| Music Explore sections silently empty | Upstream separates playable content into top_songs.items, trending.items and new_videos; new_releases are album browse IDs | Parse real fields and show new album releases as album cards | catalogParsing tests using upstream-shaped data |
| Chart shelves silently empty | get_charts returns chart playlist IDs and artist IDs, not playable songs | Validate playlist IDs and resolve real tracks through get_playlist() | Python contract tests + HTTP-shaped frontend tests |
| API proxy HTML could be mistaken for valid metadata | HTTP 200 from SPA fallback was blindly parsed as JSON | Validate JSON content type and distinguish network timeout vs missing backend | HTTP-shaped unit tests |

## Environment audit (read-only)

- GitHub repository: octobergang17/Breezze; original official Breezze SVG source preserved.
- Railway project "Breezze" exists, but its production environment currently contains **no live deployment**. One API service is **staged-create**, with no source or public domain confirmed. No Railway changes applied in this repair.
- Earlier connected Supabase Breezze project was **INACTIVE**. No changes applied to authentication or schema.
- Python ytmusicapi gateway still binds **127.0.0.1** and has no end-user authentication. A local process cannot provide the API endpoint to browsers or phones across the internet.
- Live unauthenticated upstream smoke previously returned 20 real songs, but the sampled get_song() returned **LOGIN_REQUIRED** and no audio/video descriptors. No device audio playback verified.

## CI and OS acceptance

- Automated React/TypeScript, domain tests, source/brand validation and Python gateway tests: check PR checks tab for exact commit-specific results.
- Manual-only workflow `.github/workflows/native-compatibility.yml` scaffolds Android/iOS Capacitor shells and compiles Tauri on Ubuntu/Windows/macOS. **This is not yet executed** and does not ship installers or releases.
- Required before 100% acceptance: accessible HTTPS authenticated/protected gateway on deployed mobile, web and desktop builds; real upstream audio/video decode and CORS/codec/region behavior; Android/iOS real-device lock-screen/background/headset testing; Windows/macOS media integration; Linux distro-specific WebKitGTK/codecs/installers; accessibility and offline-rights verification.
- Offline downloaded songs/videos are **not implemented**; no audio/video files are stored by Breezze.

## Architecture invariants

Only sigma67/ytmusicapi for music data. A YouTube video iframe is a rendering fallback, not an additional catalog provider or an official Data API credential. Keep OLED-black identity and original approved Breezze assets; no Flutter, no Spotify/Deezer/Audius/Jamendo, no music storage, no subscriptions and no releases until fully accepted.
