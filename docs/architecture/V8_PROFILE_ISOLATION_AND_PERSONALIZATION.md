# Breezze V8: Personal privacy and genuine adaptive discovery

**Status: implementation on a draft PR; not cloud accounts and not a
commercial-scale ML recommender.**

## Why this change

Previously, the Python gateway instantiated one `YTMusic` client using a
private browser login and passed that same client into both `/v1/home`
and `/v1/playback`. A developer's YouTube Music personalized Home could
therefore have appeared to every browser served by that gateway. This is
unacceptable for a multiuser product.

## New privacy boundary

- **Public discoverer, no login:** `YTMusic()` serves Home, Search, Explore,
  Charts, Artists, Albums, Playlists, Queue, Lyrics, related content.
- **Optional private player:** the developer's existing browser/OAuth session
  is used solely by `/v1/playback/:id`, and only on a localhost gateway
  during private development.
- **Explicit guest-video attempts:** `?guest=1` uses the public client and
  never touches the private session.
- **No shared personal-account production gateway:** browser cookie sessions
  must never be published to Railway/Cloudflare or exposed over public HTTP.
- The optional private session is NOT a substitute for end-user login, and
  must be removed before configuring production users.

## How personalization works for each profile

1. New users begin with a fresh local profile and a first-run optional
   genre selection (up to four) plus mood. Genre names are search seeds,
   **not hardcoded songs or playlists**. The genres can be edited later
   from profile settings. There is no inherited developer's music history.
2. Shared discovery candidates are fetched from public ytmusicapi
   Home/Explore/Charts and profile-specific searches of artists the user
   followed, liked or listened to.
3. A local algorithm scores only actual provider candidates using:
   liked songs, followed artists, recent listening artists, replays,
   completed tracks and early skips, with 12-week time decay.
4. The algorithm diversifies artists and avoids reusing favorites/history
   in the **Made for you** discovery rail where possible. A cold-start
   profile has genuine public charts, Explore and selected mood candidates.
5. The trending rail is **public global Charts + Explore candidates**, then
   re-ranked per-profile. This is not a claim of proprietary global charts
   or fully personalized Spotify-like collaborative filtering.
6. Only minimal event metadata is stored on-device for the active profile
   (max 300 events); no audio files, no provider cookies, no server log of
   listening activity. Disable history or Clear History to purge history
   and derived listening signals.
7. Profiles can be switched on the same device without cross-leaking local
   recommendation signals or ephemeral search/queue UI results.
8. Public metadata can be re-fetched on demand using **Refresh music**, and
   after the browser is focused again after 15 minutes. With multiple interests,
   the search seeds rotate on refresh to broaden candidates. Repeating a
   provider result is possible and never misreported as new content.

## Limitations and production prerequisites

- **Local profiles are not authenticated user accounts.** Another user on
  the same OS/browser profile can view the same local storage. Do not
  claim this is a secure multi-tenant account system.
- **No personal YouTube Music history/playlists from each user's Google
  account.** That would require separately authorized, supported
  per-user access flows and a secure server-side session architecture,
  with explicit consent, token revocation and account deletion.
  Users must never manually copy cookies into a public Breezze client.
- **Cross-device sync and account recovery are not implemented.**
  Cloud account authentication, isolation rules, database tables, backups
  and privacy/security testing are separate release gates.
- **No guaranteed playable direct audio.** `get_song` may return
  `signatureCipher` rather than a usable URL. `OK` is a metadata
  status, not proof of audible playback. YouTube embedding error 150
  represents provider content restrictions.
- This is a transparent deterministic ranking algorithm, not the
  internal models of Spotify, Apple or Google. Collaborative filtering
  requires a sufficiently large consented dataset and validated pipeline.
- Rebuild and test on actual Android/iOS, desktop and web devices
  before promising availability. The release freeze remains active.

## Source-of-truth tests

- `tests/test_public_session_boundary.py`: public discovery does not
  touch private developer login; `?guest=1` never calls private player.
- `src/domain/localLibrary.test.ts`: listening events and Clear History
  scoped to the active profile, including opt-out.
- `src/domain/recommendations.test.ts`: different profiles rank same
  public candidates differently; cold start and artist diversity.
- `npm run check`, `npm run build`, `npm run test:domain`,
  `npm run test:gateway`: automated validation only, not device acceptance.
