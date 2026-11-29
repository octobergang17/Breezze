# Breezze V8 — Adaptive desktop and mobile design system

**Product rule:** one Breezze identity, one user profile/library state, one
playback engine; two *intentionally different* navigation and composition
systems. This is a code implementation document, not a screenshot promise.

## Desktop and desktop web — Spotify workspace × Apple Music details

**Root:** `data-shell=desktop`, when a browser is wider than 920px and the
platform is not a native iOS/Android Capacitor app. Tauri (macOS, Windows,
Linux) uses the desktop shell at desktop window sizes.

| Layer | UI | Functional action |
| --- | --- | --- |
| App navigation | Home, Search, Discover, Your Library | Route to real Breezze pages |
| Left Your Library | All, Playlists, Artists, search | Filter current profile's real saved metadata |
| Library shortcuts | Liked Songs and Recently Played | Open corresponding filtered library page |
| Playlist rows | Actual playlists and custom covers | Open playlist, rename, cover upload, delete |
| Saved track rows | Real liked songs | Play inside existing Breezze renderer |
| Followed artists | Saved names | Search real provider artist entities |
| Home | Hero, Speed Dial, Quick Picks, Mixes, recent, liked, charts, new releases | Play, pin, toggle mood, open details, follow |
| Discover | New releases, charts, artists, videos, Samples | Open detail, Play, search or video discovery |
| Artist | Popular, Videos, Albums, Singles/EPs, Fans Also Like | Actual provider metadata and browse endpoints |
| Album | Tracklist, Play Album | Real provider track queue |
| Right Now Playing | Artwork, track title/artist, actual queue | Open queue and click real queue tracks |
| Player | Prev, Play/Pause, Next, Repeat, volume, Lyrics, Queue, audio/video only if available | Existing verified-event transport controls |
| Shortcuts | Space, Cmd/Ctrl+K, Cmd/Ctrl+Arrows | Playback, search and queue transport when not editing |

Composition: pinned left library, scrollable center feed, optional right Now
Playing at >= 1481px, bottom media bar; at narrower desktop sizes hide the
optional right rail before reducing usable center width. Shell never uses
actual Spotify/Apple icons or trademarked visual assets.

## Native iOS/Android and narrow web — YouTube Music discovery × Apple details

**Root:** `data-shell=mobile`. Capacitor iOS and Android always choose the
mobile shell, including landscape phones and large tablets. Narrow browser
windows (< 921px) adapt automatically without UA sniffing.

| Screen | Sections | Actual action |
| --- | --- | --- |
| Home | Real featured track, moods, Speed Dial, Quick Picks, personal mixes, recent, liked, user playlists, charts, videos, artist cards | Play, pin, follow, save, navigate |
| Explore/New | Samples entry, album releases, video/track discovery, charts, featured artists | Fetch provider content, open album/artist, Play |
| Samples | Real music video candidates, swipe up/down, buttons, keyboard keys | Like locally, Play inside Breezze, Retry on provider failure, Search |
| Search | Songs, videos, artists, albums, playlists, mood suggestions | Real provider search, details, media playback |
| Library | All, Playlists, Liked Songs, Recently Played, Following Artists | Filter real local metadata, playlist CRUD, artist search |
| Profile & Settings | Switch on-device profiles, interests, mood, privacy, motion | Existing local-only state, no cloud account pretense |
| Now Playing | Mini bar, fullscreen, seek/queue, lyrics/volume, embedded visible video, error recovery | Actual YouTube IFrame or permitted direct transport |

Four mobile tabs are preserved from the Breezze user specification: Home,
Explore, Library, Search. **Samples is a real Explore subsection**, matching
the current YouTube Music shift away from a dedicated Samples bottom tab.
The original mark and wordmark come only from `public/brand/`.

### Native and responsive details

- Touch targets >= 44px for navigation actions; keyboard focus rings, text
  truncation and reduced-motion behavior.
- Native safe-area insets for the bottom nav, top actions, mini-player and
  fullscreen Now Playing. The player does not automatically open another app.
- Phone widths 320–760px: stacked fullscreen controls/video layout.
- Native iPad/Android tablet: still mobile shell; compact navigation remains,
  Now Playing uses a tablet-friendly two-column control arrangement.
- Desktop windows 921–1480px: library+content, right rail hidden.
- Desktop >=1481px: library+content+Now Playing sidebar.
- A provider's YouTube video must remain visibly embedded and may refuse
  playback (101/150). A search result is never a guarantee of playability.

## Still NOT 100%; never claim these are working without evidence

- No production/full-length commercial audio transport, rights-cleared offline
  audio/video downloads, native background service, cross-device library sync,
  Spotify/Apple Music SDK transport, or DRM entitlement implementation in this
  UI PR. Audio mode appears only if the real source supplies an accepted
  transport and the player confirms it.
- Upstream ytmusicapi discovery can be empty, blocked or throttled; no fake
  song catalogs, artist biographies, venue tours or generated content stand in
  for missing provider fields.
- Browser visual QA, TalkBack/VoiceOver, actual Android/iOS WebView player,
  desktop media keys and 320/375/768/1024/1440 screenshots remain release
  gates, not assumptions inferred from TypeScript passing.
- No merge/release until product acceptance.

## Key implementation files

- `src/domain/adaptiveNavigation.ts` — platform IA, active navigation and
  library categories
- `src/ui/DesktopLibraryPanel.tsx` — desktop library interactions
- `src/ui/MobileSamples.tsx` — swipe/keyboard video discovery and in-app play
- `src/App.tsx` — routes and live shared user/playback state
- `src/platform-shells.css` — platform-specific responsive composition
- `src/domain/desktopShortcuts.ts` — non-invasive desktop keyboard controls
- `src/api/ytmusic.ts` — real provider artist/discography parsing

## Reference principles

- Spotify desktop: independent Your Library and optional Now Playing sidebars
  (Spotify community product documentation).
- Apple HIG: adapt to available width, meaningful safe areas, readable content,
  stable tab behavior, mini-player accessory and keyboard/focus accessibility.
- YouTube Music November 2026: Samples discoverable without a dedicated
  bottom tab. Breezze retains the four mobile tabs expressly requested by
  its author rather than copying every upstream experiment.
