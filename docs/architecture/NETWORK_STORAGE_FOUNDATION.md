# Network media transport foundation

Reference: [Convx network storage](https://github.com/cosmictaserdev-creator/Convx/tree/00377fe3b6ff63dfaa8abb385c6035eb137a596f/feature/network-storage) and [playback fixes](https://github.com/cosmictaserdev-creator/Convx/blob/00377fe3b6ff63dfaa8abb385c6035eb137a596f/docs/NETWORK_STORAGE_PLAYBACK_FIXES.md).

Convx (GPL-3.0) provides the architecture reference: separate transport and player boundaries, relative paths, bounded byte reads, private credential handling. Breezze is MIT-licensed. This is an independent TypeScript implementation, not a port of GPL source.

## Implemented
- Read-only client WebDAV: HTTPS, Depth 1 PROPFIND, DAV namespace validation, same-origin immediate-child filtering, capped XML, bounded byte ranges, cancellation, no redirects or implicit cookies. Optional Authorization is in memory only. Requires compatible CORS including Content-Range exposure.
- Mounted-share transport: read-only directory handle supplied by user selection; OS owns the SMB connection and credentials. Bounded Blob slices. Not a native SMB wire client.
- No server-side arbitrary URL fetching, public catalog association, media cache or cloud credential sync.

## Pending before product availability
- Native SMB protocol transport and secure native credential storage.
- Profile-bound logical IDs, explicit directory picker/connection UI, capability reporting and stream bridge to player. No transport is exposed through the application UI yet.
- Real WebDAV XML listing in browser, live NAS and range/seek tests on physical targets, including iOS, Android and desktop. Current automated tests use injected HTTP/handle fixtures and do not prove actual playback.
- No cross-provider recording associations are asserted by these transports. Verified matching and playback rights are independent requirements.

## GPL transition and Convx runtime reuse

The initial transport implementation was developed under MIT. The combined application subsequently adopts GPL-3.0-only while retaining the original MIT notice. `networkReadWindow.ts` ports Convx's `ReadWindow` into the WebDAV and mounted-share read paths. See root NOTICE for the exact upstream revision and modification notice. This remains a transport-level integration, not a native SMB or player implementation.
