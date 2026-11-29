# Breezze V8 — distributed media delivery and playback architecture

**Architectural status:** Selected design, not a production proof. **Date:** 2026-11-29.

Breezze is not a full-catalog origin server or a Spotify/Apple/Google CDN. It is a **stateless, metadata-only music client + thin gateway** that reuses *provider-controlled* delivery mechanisms. This is deliberately different from a licensed first-party streaming platform.

## 1. End-to-end design

```mermaid
flowchart TD
  TAP["User selects a song/video"]
  UI["Shared React UI: Web, Capacitor, Tauri"]
  STATE["Local playback session + queue state machine"]
  GATE["Stateless HTTPS gateway: auth, validation, quotas, observability"]
  MUSIC["Python sigma67/ytmusicapi: search, watch playlist, get_song"]
  VALID{"Provider response playable?"}
  META["Metadata: artist, cover, lyrics, queue, capability flags"]
  EMBED["Official embeddable YouTube player API"]
  SOURCE["Provider-operated edge/CDN and media formats"]
  CACHE["In-memory metadata cache: bounded TTL, no media bytes"]
  HIST["Private user metadata: history, likes, playlist IDs, preferences"]
  ERR["Explicit unavailable / retry state"]
  TAP --> UI --> STATE --> GATE --> MUSIC --> VALID
  MUSIC --> META --> CACHE
  VALID -- "allowed embedded player" --> EMBED --> SOURCE
  VALID -- "no supported/available mode" --> ERR
  STATE --> HIST
  CACHE --> UI
  EMBED --> STATE
```

The `ytmusicapi` implementation emulates YouTube Music web requests. It is **unofficial** and may return a player response with `streamingData.adaptiveFormats` and temporary URLs. This is useful source information, **not** a guarantee the resulting media can legally or technically be played. Native players and iframe embeds have different capabilities. The only active UI playback path currently is the embedded YouTube player; standalone direct audio is an opt-in experimental descriptor in the Python adapter.

## 2. Playback path, with ownership and failure gates

1. **Tap + local session:** user selects a valid YouTube video ID; UI updates its state to `resolving`, preserves queue position, and records the correlation ID for stale-response cancellation. Do **not** mark as playing yet.
2. **Discovery/auth gateway:** request a playback capability descriptor from the stateless HTTPS gateway. Validate inputs and source output. Provider account status, region, rate limits, age and embed restrictions remain provider-owned. Unlike catalog companies, **Breezze does not issue DRM licenses or evaluate subscription rights itself**.
3. **Provider response:** `ytmusicapi.get_song(videoId)` may return `playabilityStatus`, adaptive formats, embed-related restrictions. `get_watch_playlist(videoId)` returns a related queue and can contain a song/video `counterpart`. Return metadata and *availability*, not media bytes.
4. **Player initialized:** use the documented official YouTube IFrame Player API where permitted and supported. Player events (ready, playing, paused, buffering, ended, errors, autoplay blocked) update the local state. A successful HTTP 200 or an iframe URL is not evidence that audio started. A native audio adapter can be added only when supported by provider access and device restrictions.
5. **Media delivery:** provider player directly obtains content from **provider's own edge delivery network**. Breezze does not run a CDN, decrypt encrypted chunks, re-sign ephemeral URLs, cache songs or proxy bytes.
6. **Buffering/adaptive quality:** provider player decides network adaptation, segment fetching, codecs and buffering. Breezze may show exposed player state and actual quality when available, but **must not claim it controls HLS/DASH bitrate selection** in embeds.
7. **Next song:** fetch/warm only next *metadata* and queue IDs; do **not** predownload 10–15 seconds of the next commercial song. When `ended` arrives, ask provider for the next permitted player instance.
8. **History:** store only video IDs, titles/artwork references and user preference events with opt-in retention; no signed media URLs, encryption keys or audio blobs.

### Distinction from commercial streaming services

| Layer | Spotify / Apple Music / YouTube Music (provider-controlled) | Breezze V8 |
|---|---|---|
| Catalog ownership/licensing | Rights and distribution contracts, account entitlements | No catalog; ytmusicapi search and capability metadata |
| Load balancing/microservices | Multiple specialized global services | One modular stateless gateway first; split services **only if metrics justify it** |
| Media transcoding/packaging | Multiple AAC/Opus/FLAC/ALAC representations as available | Never encode/copy the commercial catalog |
| CDN | Paid/global provider-controlled edges | **No Breezze media CDN**; player requests media from provider |
| DRM/encryption | DRM and key-issuing systems on supported services | No DRM implementation, license issuance or key extraction |
| Buffer and ABR | Media SDK/player selects next media chunks | Provider iframe does this; Breezze shows buffer state where supported |
| Next-song preloading | Provider may be permitted to prefetch media | Breezze prefetches **metadata only** |
| Handoff | Dedicated provider protocols | Own opt-in queue state across Breezze devices, subject to available playback |
| Playback metrics | Full QoE telemetry and licensing reports | Anonymized opt-in session state, no content logging or signed URLs |

## 3. API contracts

Existing endpoints:
- `GET /health`
- `GET /v1/search?q=&filter=songs|videos|artists|albums|playlists`
- `GET /v1/home?limit=5`, `GET /v1/explore`
- `GET /v1/artist/:browseId`, `GET /v1/album/:browseId`
- `GET /v1/queue/:videoId`
- `GET /v1/lyrics/:browseId`
- `GET /v1/playback/:videoId` (availability descriptor; `streamVerified: false`)

**Production additions (not shipped):** authentication and per-user metadata RLS, global quota/rate limits, correlation IDs, platform-aware capability checks, provider failure circuit breaker, key rotation, allowed origins, and an HTTPS deployment accessible to real mobile/web users.

### Playback state contract

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> resolving: select video ID
  resolving --> ready: player initialized
  resolving --> blocked: unavailable / embed restricted
  resolving --> error: network or invalid provider response
  ready --> playing: actual player PLAYING event
  playing --> buffering: provider buffering event
  buffering --> playing: provider playing event
  playing --> paused: provider paused event
  paused --> playing: provider playing event
  playing --> ended: provider ended event
  ended --> resolving: next queue item
  blocked --> resolving: choose another video
  error --> resolving: retry
```

The UI must not mark `playing` until an authoritative player event. Autoplay denial is a recoverable blocked/waiting-for-user state, not successful playback.

## 4. Quality of experience (QoE) and operational targets

Proposed **targets, not measured results**: 95th-percentile playback descriptor under 1.5 s on a healthy connection; first audible playback under 3 s for a supported embed on reference hardware; transition to next audio/video under 2.5 s when source playback permits; UI input response under 100 ms; search UI uses 350 ms debounce; display buffering vs paused vs blocked separately.

Measure: request latency, error-category distribution, startup-to-first-PLAYING, time-buffering, failed or geo-blocked embeds, next-track failures, device/OS/codec compatibility, platform interruption recovery. Protect user privacy: aggregate and opt-in only, scrub video URL credentials, auth headers and user identifiers.

Do **not** confuse user-perceived first sound with `ytmusicapi.get_song` returning HTTP 200 or the iframe's `onReady` callback. Audio output testing still requires real device instrumentation.

## 5. Non-goals for the storage-less policy

No: uploading or hosting commercial masters; fake DRM licensing server; direct encryption-key handling; media retransmission; catalog mirroring; server-side FFmpeg transcoding; unauthorized media chunk prefetch; unbounded Redis storage; background song downloads; pretending to control a provider's bitrate.

Redis or a distributed cache is only a later option for **public metadata with TTL**, not an automatic requirement; user tokens/private history must not enter shared caches. No Kafka, vector database or hundreds of services for an early-stage single-source app.

## 6. Research/evidence

- Official documented IFrame API and player events: https://developers.google.com/youtube/iframe_api_reference
- sigma67 implementation of `get_song`: https://github.com/sigma67/ytmusicapi/blob/main/ytmusicapi/mixins/browsing.py
- sigma67 watch playlist and related queue: https://github.com/sigma67/ytmusicapi/blob/main/ytmusicapi/mixins/watch.py
- Notes: commercial codecs, cache timings, DRM details and vendor internals vary by device, date and licensing configuration. The supplied generic description is a useful reference, not an exact implementation specification for every provider.
