# Breezze: free, storage-light streaming product contract

Breezze is a free listener application, with no Breezze advertising, subscription
paywall, or centrally hosted song/video catalog. Provider-imposed ads, access
checks and entitlement requirements remain under provider control.

## Runtime architecture

- Catalog: ytmusicapi supplies live song IDs, videos, artists, albums, playlists,
  charts, mood categories, lyrics where available and radio metadata.
- Playback: resolve the exact selected recording and choose a supported authorized
  transport. Render media inside Breezze; discovery alone never establishes
  playback access. Official visible YouTube embed for permitted video; separately
  authorized audio/video sources for native streaming. No extraction around
  provider restrictions, ad filtering or shared developer login.
- Delivery: provider infrastructure supplies media; the app buffers and decodes
  supported streams without a Breezze central media store.
- Personal services: isolated accounts, saved references, queues, likes, history,
  personalized ranking, and optional cross-device sync. Record actual listening
  events rather than treating catalog resolution as successful playback.
- Offline: only explicitly authorized media, never copied provider streams.
- UX: original Breezze experience with responsive mobile and desktop navigation,
  real artwork, in-app player, playback controls, lyrics and actionable errors.

## Acceptance gates

| Gate | Evidence required |
| --- | --- |
| Catalog | Live search, album, playlist and radio return real provider IDs |
| Audio | Audible full-track playback from an authorized audio source |
| Video | Visible in-app playback with actual provider playing events |
| Switching | Matching recording, preserved position where supported |
| Reliability | Queue, pause, seek, recovery and end-of-track tests |
| Personalization | Separate listener histories and recommendations |
| Free experience | No Breezze ads or billing gates; provider restrictions accurately disclosed |
| Release | Production backend and real device acceptance on target platforms |

Existing draft #26 verifies catalog discovery and mocked player behavior. It does
not establish unrestricted commercial audio access, provider ad-free playback,
or full native-device acceptance. These remain release blockers.
