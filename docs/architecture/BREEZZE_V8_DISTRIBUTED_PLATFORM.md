# Breezze V8 — Storage-light, multi-provider music platform

**Status:** architectural foundation, not a production deployment, catalog license,
provider authorization, actual offline download, or verification of audible playback.
**Canonical repo:** `octobergang17/Breezze`.
**Stack actually present:** React 19 + TypeScript/Vite; Tauri 2 desktop;
Capacitor 8 mobile shells; Python sigma67/ytmusicapi development gateway.
Do not rewrite this project as Flutter without an explicit migration decision.

## Product goal

A premium original Breezze visual and interaction experience with YouTube
Music-inspired current mobile layouts, Spotify-inspired desktop organization,
OLED true black (#000), silent-white interactions and original SVG mark.
All catalog tracks must be obtained from live compatible sources, not embedded
sample IDs, fake streams, or a centrally cloned commercial catalog.
User playlists, metadata, history and preferences may sync securely; media
bytes do not need Breezze-hosted storage.

**Rights boundary:** An external API can retrieve metadata while having zero
rights to provide stream URLs, DRM licenses or downloads. Unauthorized signature
deciphering, shared session cookies, DRM circumvention and download relaying are
not substitutes for playback authorization. YouTube IFrame error 150 is an
owner embedding restriction, not an authentication challenge.

## Architecture overview

```text
Web / Tauri / Capacitor apps (Breezze brand)
   │
   ├── UI state / reduced motion / navigation / persistent player
   ├── Account session: independent per-user authentication
   ├── Capability-gated source selection (src/domain/sourceCapabilities.ts)
   ├── Consent-aware recommendation and preference event sink
   └── Compatible playback renderers (provider SDK / embed / HLS / DASH)
         │
     Cloudflare edge / WAF / caching layer
         │
         ├── Public metadata cache (no user's private home)
         ├── Authenticated, rate-limited API on Railway or Cloudflare Workers
         │     ├── catalog/search aggregator
         │     ├── provider authorization / capability inspection
         │     ├── short-lived playback grant broker, not universal URL decoder
         │     ├── queue/session coordinator
         │     ├── per-user library, playlist, preference and sync API
         │     ├── recommendation candidate retrieval / ranking
         │     └── observability with structured, redacted errors
         ├── Supabase Auth + Postgres (RLS on every exposed user table)
         ├── Redis/managed KV: bounded anonymous public metadata cache
         ├── R2: OWNED or explicitly licensed media only, signed URLs
         └── Sentry: no tokens, URLs containing signatures, or music cookies
                  │
             Provider origin/CDN
               (controlled by each provider, not copied by Breezze)
```

## 1. Playback: tap-to-sound pipeline

1. User taps on a real `providerId + providerTrackId`. UI switches into
   `resolving`, not `playing`. It sends user-scoped request to the source
   adapter, never the developer's personal browser session.
2. The adapter returns a **capability/availability record**:
   auth/subscription requirement, territory, playback method, allowed stream
   formats, license/DRM ownership if applicable, and expiry. It must not
   fabricate stream URLs from metadata-only search results.
3. A verified grant selects either provider-owned SDK, permitted embedded
   player, or source-authorized HLS/DASH/progressive manifest. DRM stays
   inside the compatible platform's permitted CDM and licensing flow.
   Breezze does not collect provider decryption keys or strip encryption.
4. The platform's player observes actual `playing` and buffering events;
   only then does the UI show Play as active. Network loss, provider quota,
   autoplay refusal, 150 embed restriction and expired grants are typed
   outcomes with user-visible remedies.
5. ABR and partial-range buffering are delegated to permitted provider SDK,
   HLS/DASH-capable engine or OS media framework. Prefetch is enabled only
   when the exact provider grants permission and the bytes remain inside
   the approved SDK/cache; otherwise leave it disabled.
6. Queue transport states `idle -> resolving -> loading -> playing ->
   buffering -> paused -> ended` plus `blocked/expired/failed`.
   On source switches, preserve timeline only when the two renditions
   represent the same recording and support seek; do not assume all
   song/video pairs can switch seamlessly.

**Target latency** should be measured at P50/P95 by provider, device and
region. A streaming API alone does not guarantee 'milliseconds from tap
to sound'; network, codec, DRM and first-buffer startup vary.

## 2. Source adapters

A source is not an 'unlimited catalog API'. Every source must declare
capabilities independently for `discovery`, `audio`, `video`,
`playlists`, `offline`, `provider-sdk`, `user auth`, country and
feature entitlement.

| Source | Metadata/discovery | Licensed playback route | Offline |
|---|---|---|---|
| Public ytmusicapi | Existing live metadata/search | **Not** a licensed raw music transport | No |
| Official YouTube | Public video browse/watch IDs | YouTube IFrame API if video permits embedding | No arbitrary download |
| Spotify | Official metadata APIs after access approval | Web Playback SDK for eligible Premium users; other platforms have different SDK restrictions | SDK/terms-controlled only |
| Apple Music | MusicKit authorized catalog metadata | MusicKit with eligible user/territory/device | MusicKit-managed only, where supported |
| Deezer | Only currently approved accessible endpoints | Do not assume free full-track stream API | Not assumed |
| User-owned media | User explicitly supplies media with rights | Authorized direct HTTPS, HLS, DASH or self-hosted server | Yes, with validated user entitlement |

Source status is a separate question from intended integration. Disabled
adapters must fail closed until provider-specific credentials, rights,
approval, error handling, token security and device QA pass. Never reuse
another user's source token.

## 3. Storage-light encoding, CDN and offline model

- **Third-party owned commercial media:** do not re-encode, proxy, mirror,
  or store it in R2 by default. Source provider owns codec options, DRM
  license server, distribution network and caching policy.
- **Authorized user media:** direct-to-storage signed upload, optional
  malware/format validation; isolated user key namespace, capacity quotas,
  on-demand transcode only when needed. Serve through provider-approved
  CDN or signed URLs with short TTL and entitlement checks.
- Codec/quality tiers are **negotiated**, not promised: AAC, Opus, MP3,
  FLAC, ALAC, HLS and DASH when present and actually playable.
  'Lossless', Atmos and 24-bit/192 kHz may not be exposed by third-party
  SDKs. Never label normal compressed audio as lossless.
- Offline cache is opt-in and **rights-scoped**. A cache index stores
  provider, user, resource, entitlement expiry, encryption metadata and
  clear/delete lifecycle. For provider SDKs, rely on provider-owned
  download APIs, not scraped URLs. For owned media, encrypt at rest and
  recheck rights according to the grant. Revocation deletes or invalidates
  offline data.
- `canSaveOffline()` in the code fails closed on missing user, license,
  playback grant or offline authorization. It is not a download engine.
- Cloudflare R2 signed URLs are bearer capabilities; never print them in
  logs, analytics, error messages or public app state.

## 4. Recommendations (safe incremental ladder)

**P0 now:** purely local/private profile history, likes, follows, completed
listens, skip signals and genre selections, applied to real catalog
candidates; recent activity decays; avoid repeating the same artist.
First-launch data is public discovery, not the developer's Google account.

**P1:** server-assisted public candidates, freshness/novelty boosts, popular
tracks across multiple countries and languages, session-aware quick picks,
repeated-hit suppression, anonymous cold-start quality measurement.

**P2, only with informed opt-in:** aggregate anonymized/cohort-level
interaction events, hybrid nearest-neighbor embeddings for artists/tracks,
contextual reranking. Use Postgres + pgvector or managed index as warranted.
Never scrape lyrics or waveform analysis without needed rights.

**P3:** experimentation, privacy budgets, bias/region review, retraining and
measured offline evaluation. Avoid asserting that commercial providers use
the same internal model architecture. Their exact designs are proprietary.

The Home UI must not show hardcoded country-only trending; use real worldwide
discovery candidates then personalize, and label the source/region accurately.

## 5. User accounts and RLS

- Current local Breezze profiles are **not** secure online identities.
  The developer's `~/.config/breezze/ytmusic-browser.json` remains a private
  localhost test resource; production must NEVER mount or share it.
- Future Auth: per-user Supabase Auth with PKCE for browser/mobile, verified
  server-side identity, provider-linked OAuth tokens encrypted server-side,
  revocation and account deletion.
- Create user-owned tables `profiles`, `favorites`, `playlists`,
  `playlist_items`, `listening_events`, `devices`,
  `provider_connections`, `offline_entitlements`. Every exposed table
  must enable RLS and require `user_id = (select auth.uid())`
  for read/write. UPDATE requires both USING and WITH CHECK. Never rely on
  JWT `user_metadata` as permission data or expose service-role tokens.
- Verify cross-user read/write denial with two *real* test accounts before
  enabling cloud sync; add rate limits, account/device listing and
  revocation controls. Do not claim live cloud account switching until
  these tests pass.

## 6. Premium product feature matrix

**Already in current V8 draft:** transparent SVG Breezze wordmark,
Previous/Next buttons, YouTube embedded playback attempts, audio/video
renderer selection where genuine streams exist, live metadata/search,
playlist four-tile covers and custom covers, profile-local library, activity
read/unread, skeletons, taste-based Home, 3×3 Speed Dial, Quick Picks, mixes,
OLED black/silent white, mood chips, artist images and contextual rails.

**Needs implementation + QA:** provider-by-provider playback adapters,
supplied-user OAuth, independent cloud accounts, production storage schema,
encrypted authorized offline audio/video, full-screen native video polish,
real haptics/spatial audio, synced timecoded lyrics when licensed, casting,
device handoff, gapless/crossfade where possible, smart downloads, podcast
native data, social collaboration, shazam-like recognition, streaming
quality controls and desktop/mobile OS playback interruptions.

**Third-party product names are references, not entitlements.** Apple
Music Sing/Atmos, Apple-exclusive radio, Spotify Connect, YouTube private
recommendations/Smart Downloads and proprietary services cannot simply be
activated inside Breezze without independent access, rights and code.

## 7. Deployment gates

| Stage | Infra | Proof required before next stage |
|---|---|---|
| A | existing local gateway + web CI | TypeScript, domain, Python contracts; no private leak |
| B | staging Supabase Auth/Postgres | two-user isolation tests, RLS adviser, secret scan |
| C | staging Railway API/Cloudflare edge | auth/per-provider source tests, quotas, cache isolation |
| D | optional R2 for user-owned media | signed upload access test, eviction/revocation and billing limits |
| E | staged Sentry tracing | scrub JWTs, OAuth headers, signed URLs and cookies |
| F | Android/iOS/desktop/web QA | audible play, next/previous, seek, lockscreen, phone calls |
| G | licensed media downloads | encryption, offline/reconnect, expiry and delete tests |
| H | release candidate | security, accessibility, crash-free rates and packaging signoff |

**NO production deployment, PR merge, or release based on this design alone.**
Keep the previously requested release freeze until every target is verified.

## Sources (checked 29 Nov 2026)

- https://developer.spotify.com/documentation/web-playback-sdk/howtos/web-app-player
- https://developers.google.com/youtube/iframe_api_reference
- https://developers.cloudflare.com/r2/api/s3/presigned-urls/
- https://supabase.com/docs/guides/database/postgres/row-level-security
