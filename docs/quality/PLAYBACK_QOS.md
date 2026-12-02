# Playback QoS & acceptance (Breezze)

Breezze is storage-light. Clients receive **references** to permitted streams; media bytes are delivered by the rights holder or open catalog, not by Breezze infrastructure.

## Metrics to collect on the client

| Metric | Why it matters |
|--------|----------------|
| Time-to-first-audio (TTFA) | Startup delay |
| Rebuffer count / duration | Stalls during playback |
| Fatal playback errors | Hard failures |
| Provider used | Routing quality |
| Network type (wifi / cellular) | Context for QoS |

These should be recorded locally and, when the user consents, sent as aggregate (never raw media URLs or personal listening history) to a private collector.

## Acceptance checklist (per platform)

### Web
- [ ] Play a permitted track from home / search / open catalog
- [ ] Pause / seek / resume works
- [ ] Error state shown when provider is unavailable
- [ ] No licensed media cached in Service Worker beyond short-lived metadata

### Capacitor (iOS / Android)
- [ ] Background audio behaviour matches platform expectations
- [ ] Interruption (call / other app) handled cleanly
- [ ] Offline-permitted content (if any) respects storage quotas

### Tauri (desktop)
- [ ] System media keys work where supported
- [ ] Window close / minimize does not corrupt playback state

## Forced failure tests

1. Disable network mid-track → UI shows recoverable error, no crash.
2. Circuit open on gateway → client receives 503 with Retry-After and backs off.
3. Invalid / expired stream reference → clear error, no infinite spinner.

## What must never happen

- Breezze servers storing or proxying commercial audio/video bytes
- Caching of signed private stream URLs in shared caches or CDNs
- Cross-account leakage of listening history or playlists

## Link to production gates

Full release still requires the evidence listed in `docs/quality/PRODUCTION_GATES.md` (Gate 4 — Playback acceptance).
