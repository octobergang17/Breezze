# Breezze V8 — full-stack backend and platform acceptance gates

**Release policy:** no merge to production and no release until each mandatory
gate has evidence from actual platforms. A passing TypeScript/Chromium test
does not prove real provider playback or secure native deployment.

Breezze is a **React + TypeScript/Vite** client for Web, Capacitor Android/iOS
and Tauri Windows/macOS/Linux, with a **Python sigma67/ytmusicapi gateway**
for *public* discovery. Spotify-inspired desktop and YouTube Music-inspired
mobile are UX architectures, **not automatically licensed media sources**.
No Audius, no database of commercial music bytes, no developer Google session
shared through HTTP.

## Architecture and actual status

| Workstream | Implemented / verified scope | Missing production acceptance |
| --- | --- | --- |
| Discovery source | Python ytmusicapi: search, suggestions, home, explore, charts, moods, artist, album, playlist, lyrics, related, queue | Live provider reliability, version pin/reproducible deployment, throttling tests, region-specific results |
| Gateway request security | 127.0.0.1 binding, no CORS, Host/Origin checks, no private session, bounded upstream concurrency, public metadata cache, query validation, max JSON bytes, sanitized 429/503/504 | Authenticated public HTTPS service, deployment capacity, real load/abuse tests, monitoring and alerts |
| Gateway observability | /health liveness, /ready available concurrency, Profile diagnostics and Retry | External uptime alerts, upstream latency/error rates and safe aggregate observability; /ready is NOT playback verification |
| Browser and native connectivity | Browser-dev Vite proxy and explicitly configured HTTPS API supported | Production HTTPS ingress and native URL configured; packaged native apps fail fast without it |
| Full-length commercial audio | Experimental short-lived format descriptors only; actual playing must come from HTML media events | Rights, authorized media backend/SDK, real full-length decoding, codecs/CORS, lawful cache policy, signed URL expiry |
| Official visible YouTube video | In-app YouTube IFrame with error recovery and alternative public search | Real device WebView origin/Referer, owner-allowed embeds, 101/150 restriction handling; no silent hidden iframe audio |
| Native lifecycle | Capacitor/Tauri source configurations and manual compile CI targets | Five OS compilation results, media keys, iOS lock-screen/routing/call interruption, Android media session, native signed packaging |
| Account/auth | Supabase JS email UI + owner-specific RLS SQL in draft | Existing Supabase project is INACTIVE; activation review, deployed schema, auth templates/redirects, two-user RLS isolation, secure session behavior |
| Library state | Local-first profiles, favorites/history, following, playlists, four-cover mosaic/custom covers, preference events | Live remote snapshot sync and multi-device conflict strategy; photo cloud storage/covers independent from local data URLs |
| Local offline playback | On-device user-owned file import, IndexedDB Blob, queue/player integration, Playwright import/reload/play/delete | Real device persistence, storage eviction, quota, secure encrypted offline files, background media service |
| Commercial downloads | No protected stream ripping/decryption/caching | Authorized download entitlement/content protection and provider-specific policy; cannot be enabled by ytmusicapi alone |
| Queue/recommendations | Local Up Next, reorder/remove, actual tracks, lightweight history/likes/skips curation | Queue resume across devices, robust recommender, experiment data and privacy review |
| Responsive UX | Browser CI at 320, 375, 768, 1024, 1600px; design-shell split | Human screenshot aesthetics, VoiceOver/TalkBack, phone/tablet/desktop functional QA, signed app testing |
| Operations | Python gateway unit tests, TS/domain/brand/build/source checks, Chromium browser snapshots, manual native compile workflow | Staging/prod deploy, SLO/metrics, failover and incident handling, dependency locks/SBOM/CI artifact retention |

## Backend API contract

- `GET /health`: process liveness only; response includes
  `ok: true`, `source: ytmusicapi`, `mediaStored: false`,
  `authentication: public-only`. No provider call is performed.
- `GET /ready`: immediate capacity check. **200** when an upstream
  request slot is available; **503** with `Retry-After` and a machine
  reason `upstream_slots_full` when all slots are used. It does not
  test the provider, YouTube embedding, authorization or stream decoding.
- `GET /v1/search?q=...&filter=songs|videos|artists|albums|playlists`;
  `/v1/home`, `/v1/explore`, `/v1/charts`, `/v1/moods`,
  `/v1/artist/<browseId>`, `/v1/album/<browseId>`,
  `/v1/playlist/<playlistId>`, `/v1/queue/<videoId>`,
  `/v1/lyrics/<browseId>`, `/v1/related/<browseId>`,
  `/v1/playback/<videoId>?guest=1`.
- **429** upstream throttle; **503** backend slot saturation/provider
  unavailable; **504** upstream timeout; **502** provider/response failures;
  **400** invalid query arguments. Never forward provider exception text or
  private signed media information into error messages.
- No wildcard CORS. This **dev loopback HTTP** service must not be
  exposed directly to the internet or treated as a production backend.
  A separately reviewed authenticated, rate-limited TLS service and
  native client configuration are needed.

## Verification still mandatory before declaring 100%

1. **Public source E2E:** Search for actual artist, album, playlist, audio,
   video, region chart and lyrics. Inspect normalized fields against real
   ytmusicapi versions. Verify rate-limiting, recovery and server error UX.
2. **Backend production:** Establish a properly controlled HTTPS gateway;
   no global browser-embedded secret token, no shared private developer
   cookie. Perform CORS, origin, limits, abuse, health and security audits.
3. **Media:** Start, seek, finish, pause/resume full songs and visible
   videos inside Breezze on every target device. Record actual media events
   and 101/150 failures. Never label an iframe URL as verified audio.
4. **Library/accounts:** Reactivate authorized Supabase project only after
   billing review; apply RLS after review, test two independent users and
   two devices, and exercise opt-in upload/restore/delete offline.
5. **Native/UX:** Complete manual compile gates, iOS/Android WebView audio,
   Windows/macOS/Linux media-key QA, screen readers and local file
   persistence after restart.
6. **No premature launch:** Do not merge stacked drafts, sign packages,
   create Releases or publish source archives as Releases until end-to-end
   acceptance is documented.

## Code owners / evidence locations

- Gateway: `services/ytmusicapi_gateway/core.py`,
  `server.py`, `public_cache.py`, `tests/test_*.py`
- Cloud: `src/cloud/`, `sql/breezze_library_snapshots_rls.sql`
- Playback: `src/player/`, `src/domain/playbackPipeline.ts`,
  `src/offline/offlineMedia.ts`
- Frontend: `src/App.tsx`, `src/api/ytmusic.ts`,
  `src/ui/GatewayDiagnostics.tsx`,
  `src/domain/backendEndpoint.ts`
- CI: `.github/workflows/`, `tests/browser/`, artifact screenshots

**Status language:** Only automated tests explicitly completed in a commit
can be called *passed*. Anything not run on real devices is *unverified*.
