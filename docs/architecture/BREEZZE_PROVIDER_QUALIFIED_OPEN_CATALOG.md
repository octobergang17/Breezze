# Breezze provider-qualified open audio — 2026-12-01

## Implementation
- Search has two explicit sources: YouTube Music discovery and no-login, independently searchable Internet Archive audio items.
- The Archive source searches its own metadata (no YouTube IDs or matching), filters for recognized CC BY, BY-SA, CC0 or public-domain license declarations, and uses provider-qualified Archive item IDs.
- At the moment of playback, the gateway revalidates the item license, public file status and an audio format. It returns a direct Archive HTTPS URL and source/license attribution. Breezze plays it with an HTML audio element and real media events.
- Queue, local favorites, history, playlists and recommendations retain the provider ID. YouTube Music, the YouTube iframe and the prior exact-match fallback remain available.
- API search and playback do not require a Google login, developer secrets or commercial-platform credentials.

## Constraints and acceptance
- Internet Archive item metadata is uploader-supplied and is not independent proof of rights. Respect source licensing and takedown requests.
- Search results are candidates, not guaranteed streams. Some items have no playable file or working media CDN redirect. Recording files are not hosted, cached, proxied or downloaded by Breezze.
- The backend marks streamVerified=false. Audible full-track playback, codec support, iOS/Android WebView behavior and network reliability require real device tests.
- The change does not unlock commercial YouTube Music, Spotify or Apple Music playback, remove any content restrictions or supply DRM decryption.
- The gateway binds loopback only until separately deployed behind secure HTTPS and authentication.
