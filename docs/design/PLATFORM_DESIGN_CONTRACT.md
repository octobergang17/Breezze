# Breezze V8 — Mobile YouTube Music / Desktop Spotify-inspired UI contract

**Design priority:** Current YouTube Music interaction patterns on mobile; Spotify desktop/web workspace architecture; official original Breezze brand assets everywhere. The product should offer comparable usability and information hierarchy without copying logos, trade dress, screenshots, proprietary shaders or third-party code.

## Mobile — Android, iPhone, iPad

**Reference freshness:** As reported on November 17, 2026, YouTube Music removed the dedicated Samples bottom tab for many accounts and presents Home / Search / Library for Premium users. Explore was combined with Search in June 2026. Keep Breezze's `New/Explore` content accessible from Search via sections/chips, not necessarily as its own bottom tab. Samples is accessible as a full-screen discovery experience through artist/album/video destinations, not a fixed tab. Avoid blindly copying old YouTube Music navigation and flag rollout differences.

### Mobile navigation and page/subsection hierarchy

1. **Home:** top brand mark and account/activity, greeting, mood chips, Speed Dial 3×3, Quick Picks, Recents, Listen Again, selected mixes, recommendations, Trending, New Releases, Artists, Albums, Moods/Genres, Podcasts, Live Videos, Radio and contextual shelves. Horizontal rows and real vertical sections.
2. **Search + Explore:** persistent search field; recent queries, autocomplete, voice/hum option if supported, category chips (Songs, Videos, Artists, Albums, Playlists, Podcasts), genre/mood grid, charts, new releases, artist-first results, similar searches and source-specific availability. Only ytmusicapi results, never other provider buttons.
3. **Library:** liked tracks, listening history, folders, pinned artists/albums/playlists, followed artists, podcasts, created/saved playlists, recently added, sorting/filtering and metadata-only sync status. Empty, offline and unavailable states.
4. **Full-screen Now Playing:** full-bleed artwork or permitted video, ambient mesh, transparent transport zone, play/pause/previous/next, seek, queue, shuffle/repeat, like, add to playlist, verified quality info, song/video toggle, captions/lyrics, volume/output. Persistent mini-player floats above bottom navigation.
5. **Queue and lyrics:** Up Next, familiar/discover/mood chips, reorder if local queue controls allow, lyric line scroll and metadata credits; disabled control if unsupported.
6. **Artist detail:** artist hero photo, verified artist name, top songs, official videos, discography, singles, albums, related artists, radio and upcoming shows (if supported).
7. **Album/playlist detail:** original four-tile playlist cover montage, custom image override when permitted, title/creator/track count, play/shuffle, track list, action menu, sorting, share and collaborative controls if configured.
8. **Profiles/settings:** guest and account sign-in, switch accounts only when actual accounts exist, privacy/history management, theme and accessibility, playback quality constraints, notifications, connected device/session status, app information.
9. **Activity:** unread vs read, actionable notifications, distinct separators, suggested artists and following updates, optional social sections.
10. **Podcasts and Samples:** episodes/show details and swipeable permitted music-video previews, linked to actual watch IDs.

### Behavior

One-thumb targets, safe areas, system text scaling, swipe/back gestures, tactile feedback opt-in, proper keyboard/VoiceOver/TalkBack focus, transparent performance states. Avoid an empty UI because a source timed out: show structured retry and unavailable states.

## Web and desktop — Spotify-inspired organization

**Shell layout**

```text
┌────────────────────┬────────────────────────────────┬─────────────────────────┐
│ Left library/nav   │ Central feed and content       │ Context / Now Playing   │
│ Home / Search      │ Home recommendations & rows    │ Artwork / artist details│
│ Your Library       │ Search/Explore/Charts          │ Queue / lyrics / activity│
│ Pins + folders     │ Album/Artist/Playlist detail   │ Friend updates (opt-in) │
├────────────────────┴────────────────────────────────┴─────────────────────────┤
│ Persistent player: cover - title - controls - timeline - volume/output       │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Left library:** pinned/created playlists, artists, albums, liked tracks, history, collapsible folders, recently played; resize and collapse, search/filter and sort.
- **Central Home:** shelves/mixes/recent tracks, artist- and artwork-aware hero; interactive cards; contextual feed filters; real search and Browse.
- **Central detail:** consistent artist, album, playlist, charts, radio, samples, podcasts, lyrics-fullscreen, profile/settings, activity pages with nested subsection navigation.
- **Right pane:** Now Playing album art and details, artist links, credits, lyric excerpt, queue, Up Next filters, related releases and friend activity where permitted. Collapsible; no social placeholders.
- **Bottom transport:** persistent previous/play/next, shuffle/repeat, actual elapsed/seek/duration, verified audio quality, lyrics/queue/fullscreen, volume and output controls when player exposes them.
- **Input:** mouse, keyboard, context menus, shift-selection for library, drag-and-drop playlist editing where permitted, media keys and accessible focus.
- **Adaptation:** narrow browsers collapse side panels or switch to compact mobile-like pages, but keep desktop functionality accessible.

## Shared Breezze visual system

- Base #000000 true OLED everywhere; optional artwork-tint layer must not turn page backgrounds gray. Selected controls white, neutrals subtle grays; no Spotify green, YouTube red or Apple pink/red as Breezze interaction palette.
- Official mark/wordmark: backgroundless mark extracted from existing project assets; do not invent a visually different logo.
- Ambient album-art radial glow, mesh/blur blobs, low-opacity top gradient, elevated shelves, smooth color transitions, premium border-radius system, subtle shadow and legible text.
- Liquid-glass-inspired floating pills and specular focus geometry only if performant. Implement original browser CSS/WebGL/canvas variants; native Metal/SwiftUI effects optional solely on Apple. Offer reduced motion, low-power rendering, reliable fallbacks and WCAG-compliant contrast.
- Skeletons for loading and distinct error, empty, offline, geo-block and unsupported states.
- All cards use real metadata and correct artist images, not unrelated decoration or unverified artist claims.

## Implementation and test checklist

- Phone (compact/large) + tablet landscape and portrait, desktop 1024/1440/ultrawide.
- Active navigation and responsive location of Search, Explore and Samples.
- Readable type to 200% scaling, pointer+keyboard+assistive technology use, 44px targets where possible.
- Visual tests across all major page states using permitted reference images and design originality checks.
- 60fps target for common scroll transitions on representative devices; reduced motion and battery-aware fallback.
- Source account/profile/settings buttons must never claim switching/sync that the backend does not support.

## Research

- https://9to5google.com/2026/11/17/youtube-music-no-samples-tab/
- https://9to5google.com/2026/06/10/youtube-music-search-bottom-bar-wide/
- https://newsroom.spotify.com/2023-06-20/spotify-desktop-experience-redesign-your-library-now-playing-views-customize/
