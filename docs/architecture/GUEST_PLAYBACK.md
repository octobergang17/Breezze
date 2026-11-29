# Breezze: Guest playback without Google sign-in

Breezze's only music discovery and metadata backend remains **sigma67/ytmusicapi**. Account-specific YouTube authentication is optional and is not configured for this feature.

## What works in source

When a user selects a song or video:

1. Breezze requests the existing ytmusicapi player response. Where permitted direct audio/video format URLs are available, it can try them in the native HTML player.
2. If the unauthenticated request **fails**, Breezze requests `/v1/playback/:videoId?guest=1` from the same gateway. The gateway does not call `get_song` on this path or access Google credentials.
3. The gateway returns the public embedded video URL only as an **unverified attempt**. The YouTube IFrame player checks its own restrictions and reports actual READY/PLAYING/ERROR signals.
4. No login prompt, user password, browser cookies, developer API credentials, DRM/cipher work or media downloads are needed for this **guest public-video attempt**.

Already-returned provider statuses explicitly prohibiting embeds (`playableInEmbed=false`, `UNPLAYABLE`) are not reclassified as available. Guest embed mode is **not** a source of direct audio files.

## What this does NOT guarantee

- Some YouTube videos are unavailable, region-restricted, sign-in-required, non-embeddable, or block playback in embedded players.
- Guest video rendering may show provider ads and does not necessarily support audio-only background play, offline listening, downloads or lock-screen controls.
- The app still needs a reachable HTTPS deployment of the stateless metadata gateway. Its local loopback server cannot magically be reached from user phones.
- The embedded player can require a valid HTTP(S) embedding page/referrer, especially on packaged iOS/Android WebViews. Only actual device testing confirms compatibility.
- No native-device or audible playback success has been verified by this PR. All releases remain frozen.

## API shape

`GET /v1/playback/{validVideoId}?guest=1` returns
`mode=embedded_video_attempt`, `status=GUEST_PUBLIC_UNVERIFIED`,
`requiresPlayerConfirmation=true`, `streamVerified=false` and the expected public YouTube embed URL. It never returns signed media URLs or authentication material.

Security tests reject invalid video IDs and verify that guest calls do not invoke `get_song`. Frontend tests verify the guest URL and unverified state.

This is the simplest initial **no-login** experience for public music videos, not a claim of a complete Spotify/Apple Music replacement.

## Cached-ID recovery (29 November 2026)

The client now creates the official public YouTube iframe URL directly from an
already-discovered, validated 11-character `videoId` instead of waiting for a
redundant `/v1/playback/:id?guest=1` HTTP request. This lets a user retry
previously discovered playback when the metadata gateway is offline or slow.
It never produces audio files or bypasses YouTube restrictions: only an actual
embedded-player `PLAYING` event confirms playback. New music discovery still
needs a working gateway.
