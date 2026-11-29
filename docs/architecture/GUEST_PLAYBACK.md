# Breezze: Guest playback without Google sign-in

Breezze's only music discovery and metadata backend remains **sigma67/ytmusicapi**. Account-specific YouTube authentication is optional and is not configured for this feature.

## What works in source

When a user selects a song or video:

1. Breezze receives a valid track `videoId` from ytmusicapi discovery, then builds the official public YouTube embed attempt **locally**. There is no redundant login/player-metadata request.
2. The public gateway's default `/v1/playback/:videoId` route also returns the guest attempt without calling `get_song`; `?guest=1` remains supported.
3. The YouTube IFrame player makes the final playback decision and reports actual READY/PLAYING/ERROR events; an embed URL alone is **never** a playability proof.
4. An explicitly enabled, local direct-descriptor experiment can call `get_song`, which may still return `LOGIN_REQUIRED`. This does not mean Breezze can read a user's iPhone session.
5. No user password, browser cookies, developer credentials, cipher work or downloads are needed for the **public guest attempt**. The YouTube player itself may still require user login for restricted videos.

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

## LOGIN_REQUIRED correction

The original default HTTP player endpoint called unauthenticated
`YTMusic.get_song` even when native audio was disabled. This yielded a
misleading `LOGIN_REQUIRED` result on normal guest requests. The endpoint
now returns a credential-free, **unverified** embedded-video attempt by
default. The optional live provider smoke separately reports
`upstreamGetSongStatus` for direct-player diagnostics instead of confusing
that response with the app's guest playback status.
