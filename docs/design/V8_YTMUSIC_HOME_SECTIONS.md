# Breezze V8 — premium YouTube Music-inspired Home implementation

**Date:** 2026-11-29 · **Status:** stacked draft, not merged or device-verified.
**Product ownership:** Original Breezze OLED-black mark and typography.
The product imitates familiar interaction patterns, not third-party branding
or copyrighted interface graphics.

## Sections and what each action does

| Home section | Inputs (never scripted songs) | Interaction | Constraint |
|---|---|---|---|
| Mood chips | User selection plus live searches | Re-query music by mood | Not a proprietary mood algorithm |
| Speed Dial | User's own local history, favorites, saved pins | 3×3, up to 3 pages; play, pin/unpin | Empty for untrained users; no other account's data |
| Quick Picks | Public Home + Explorer/Charts, user history and interests | Start provider radio from song; play local list; pin | Radio depends on get_watch_playlist response and real playback |
| Mixed for you | Locally ranked genuine public and liked track IDs | Play actual generated metadata queue, Previous/Next works | No claim of private Spotify/YTM mixes |
| Listen Again | Actual local playback history | Play and pin to Speed Dial | Playback history opt-out respected |
| Liked Songs | User's likes | Play and pin | Local metadata only |
| Your Playlists | User-created playlist IDs, real four-track mosaic | Opens playlist detail | Empty when no user playlists |
| Made for you | Artist-seeded live search plus public discovery | Play/pin | Depends on provider availability |
| Mood Discovery | Real songs from user-selected mood | Play/pin | Hides when mood All |
| Provider Home shelves | All 10 available upstream get_home shelves | Horizontal browsing, play/pin | Never invent missing shelves |
| Global charts | Public ytmusicapi chart playlist tracks | Play/pin | May be empty or change by availability |
| Trending you might like | Genuine global/public chart candidates ranked per profile | Play/pin | Not a regional chart personalization claim |
| Artists you follow | Provider songs discovered for locally followed artist | Play/pin | Only appears when matches exist |
| Related content | Provider get_song_related metadata | Play/pin | Only after a usable related browse ID |
| New albums & singles | ytmusicapi get_explore browse IDs | Open album page | Never attempt to play album browse IDs as media IDs |
| Music video discoveries | Public Explore video/song entries | Play/pin | Actual video can be embed-restricted |
| Moods & genres | User-selected genre query terms | Opens real song search | No invented catalog data |
| Artist discoveries | Genuine art and names from source metadata | Opens real artist search/details | No fabricated artist images |

## Interaction and design rules

- True OLED `#000` base; gray/white controls; subtle premium overlays.
- Speeds: 3×3 on desktop/mobile with three pages max; page arrow controls,
  spoken page labels and individual tile actions.
- Quick Picks: 3 columns desktop, 2 tablet, 1 mobile; playable radio seeds,
  per-track pins, Play All and Show All.
- Mix cards: four-artwork mosaic built from actual returned provider tracks,
  keyboard and touch activation; stable queue position for previous/next.
- Tracks: real source artwork, title, artist, visible keyboard focus, separate
  pin from play, no nested buttons. Artist artwork circular in artist rails.
- Empty states tell the truth rather than rendering dummy covers.
- `prefers-reduced-motion` disables hover motion; no auto-playing media
  or artificial progress; clip/scroll respects smaller screens.
- The Home rail should not claim audible media until the player reports
  actual playing. YouTube embed error 150 and cipher-only playback remain open.
- No automatic merge, release, Google cookie exposure or private backend sharing.

## Verification

`npm run build`, `npm run test:domain`, `npm run test:gateway`,
`npm run check:source`; manual browser scroll and keyboard checks on
mobile widths, 768/1024/1440, reduced motion, Firefox/Chromium, Android/iOS
devices. CI passing is not equivalent to physical acceptance.

## References for design patterns

- YouTube Music Speed Dial 3×3:
  https://9to5google.com/2024/10/28/youtube-music-speed-dial-redesign/
- YouTube Music Home official overview:
  https://blog.youtube/news-and-events/youtube-music-app-2023-guide/
- YouTube Music discovery documentation:
  https://support.google.com/youtubemusic/answer/13401025?hl=en
- Distinctions in 2026 mobile tabs:
  https://9to5google.com/2026/06/10/youtube-music-search-bottom-bar-wide/
