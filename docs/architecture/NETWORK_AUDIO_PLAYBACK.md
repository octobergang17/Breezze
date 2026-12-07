# Private network audio playback

This follows the Convx network playback split between logical identities, remote file handles and player resources. The existing GPL-3.0 Convx-derived scanner and read window remain in use.

The Network settings panel now opens audio from its current session's scan results. Mounted-share playback uses the selected directory's file handle and a file-backed Blob. WebDAV uses one authenticated, capped GET of a known-size audio file (16 MiB maximum), verifies the returned size, and creates a temporary Blob. It does not claim progressive remote streaming. HTTPS, CORS, redirect rejection and no implicit cookies remain unchanged.

The native HTML audio control supports play/pause and seek on compatible codecs. Opening or clearing a new scan, closing the player, leaving settings or switching profiles cancels pending reads, pauses audio and revokes object URLs. Starting network audio pauses the main player; starting/resuming the main player pauses network audio. No network track identity, path, credentials, media or listening history enters synced library state or IndexedDB.

Tests include injected HTTP/handle contract tests and a Chromium acceptance scenario with a generated WAV and mocked user directory handle. A passing browser test establishes software decoding and playback events only, not physical audio output or NAS interoperability.

## Remaining
- Progressive authenticated remote byte-range streaming and native SMB protocol support.
- Shared main-player queue, media controls, sleep timer, background playback and explicit privacy-safe history semantics.
- Physical NAS / device acceptance and live authenticated WebDAV with compatible TLS/CORS.
- Verified public catalog source associations and commercial recording rights are separate workstreams.

## Shared renderer and private queue

The Network settings panel now uses the same YTMusicStreamPlayer HTML media renderer as Breezze's catalog and local playback. An opt-in native-controls presentation avoids changing the main player layout. The private queue preserves scan order, filters unsupported formats and oversized/unknown WebDAV files, and offers previous/next track selection. Each new selection requires a Play gesture; there is no auto-advance or prefetch. The current private queue never enters the main synced library or Recap. Closing the panel still ends the private session. Browser tests cover the shared renderer, track switching and disposal of both temporary media URLs.
