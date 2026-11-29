# Breezze V8 — implementation evidence, infrastructure and remaining gates

**Scope:** work/v8-product-experience-profile-playlists-video. **No production release.**

## Deliverables implemented in source

1. Original Breezze wordmark/symbol and Apple/iPhone-inspired, cross-platform SVG controls.
2. Responsive OLED-black Home, Explore, Search, Library, Artist/Album detail, Profile/Settings and Activity interfaces.
3. Real ytmusicapi source calls for Home, Explore, artist details, album details, categories and song metadata. All cards are sourced from API responses, not fabricated songs.
4. Profile onboarding with mood selection and user-controlled history, ambient effects, notifications and reduced-motion preferences.
5. Functional **local-only** profile switching. Each profile gets independent history, favorites, playlists and follows; new profiles do not represent Supabase login or cloud authentication.
6. Personal playlists: create, rename, delete, add/remove song references, four-tile artwork montage, optional user-selected compressed image cover (<= ~256 KiB). No music/video file storage.
7. Activity read/unread, mark all read, clear and real user-action notices. "Suggested artists" are derived from discovered provider metadata, not fake push notifications.
8. Embedded YouTube player with play/pause/previous/next/seek/repeat, expanded video, actual READY/PLAYING/BUFFERING event states, queue handling. User history is recorded only after PLAYING.
9. Potential song/video paired source via the optional `counterpart` field returned by ytmusicapi `get_watch_playlist`. The counterpart is checked for embed playability; the client asks the provider's player to start near previous time. **This is NOT standalone audio-only streaming**.

## Architecture and cloud roles (optional; do not store music)

| Platform | Appropriate role | Security / operational guardrail |
|---|---|---|
| Cloudflare | HTTPS frontend and optionally access proxy / abuse protection | No media proxy, origin allowlist, rate limiting; use user-owned domain and environment configuration |
| Railway | Stateless Python ytmusicapi metadata gateway | Bind only behind authenticated/restricted ingress; no audio bytes, DRM keys or cached catalog |
| Supabase | User authentication and per-user playlist/history/favorites/preferences | Owner-scoped RLS; no service-role key in clients; avoid saving signed media URLs |
| Sentry | Opt-in errors and QoE, anonymized session failures | Scrub user identifiers, URLs/tokens, queries and personal history; sample minimally |

**Current integration status:** The Supabase Breezze project was inspected and found **INACTIVE** as of 2026-11-29; no schema, auth changes or deployments were applied. Railway/Cloudflare/Sentry are not yet deployed for this branch. Local accounts are implemented to allow profile management without pretending cloud login is working.

**Production blocker:** `services/ytmusicapi_gateway/server.py` presently binds to loopback and has no authentication, appropriate ONLY for development. Do not expose it publicly until gateway authentication, HTTPS, quotas, CORS policy and source access agreements are verified. The installed React app's `VITE_BREEZZE_API_URL` will need to target an approved endpoint on actual phones/desktops; device localhost is not the developer's server.

## User requests that remain blocked or contingent

- Universal full-length standalone **audio-only** playback: ytmusicapi can return some adaptive media information but this branch does not prove reliable direct audio across webviews or grant provider permission.
- Offline audio/video **downloads**: excluded by explicit no-media-storage rule and by provider usage restrictions. No unauthorized downloading or scraping bypass.
- Signed mobile packages, phone-call pause/resume, lock screen/Bluetooth media controls, Linux media keys, WebKitGTK codecs, web PWA service worker and installers: not built/tested yet.
- True multi-user cloud sign-in and cross-device playlist sync: requires active Supabase project, RLS validation and securely configured OAuth.
- Native music haptics, DSP/AutoMix, audio lossless/Atmos and advanced karaoke: not implemented and not automatically available from this source.

## Acceptance matrix

| Test | Status |
|---|---|
| TypeScript strict validation | CI pending / verify checks tab |
| Domain tests: media state + library + recommendations | CI pending / verify checks tab |
| Official brand tests and source-provider scan | CI pending / verify checks tab |
| Web production build | CI pending / verify checks tab |
| Python gateway contract tests (mocked upstream) | CI pending / verify checks tab |
| Live ytmusicapi metadata smoke (no media requests) | Separate experimental check |
| Real device audio/video | NOT TESTED |
| Android/iOS/Windows/macOS/Linux native packaging and accessibility | NOT TESTED |

## References

- Official YouTube IFrame API https://developers.google.com/youtube/iframe_api_reference
- ytmusicapi watch playlist counterpart https://ytmusicapi.readthedocs.io/en/1.12.4/reference/watch.html
- YouTube policies https://developers.google.com/youtube/terms/developer-policies-guide
- Supabase Auth React https://supabase.com/docs/guides/auth/quickstarts/react

No merged PR or passing build should ever be described as proof that all user requirements work.

## Unauthenticated player responses — public iframe fallback

The optional live provider metadata smoke on November 29, 2026 returned **20 real search entries**, but the unofficial `get_song` endpoint reported `LOGIN_REQUIRED` for the first returned video ID. To avoid treating unofficial response failure as proof that a public YouTube video cannot play, the gateway now permits a **strictly unverified official iframe attempt** when `status=LOGIN_REQUIRED` and `playableInEmbed` is not explicitly false. This does NOT retrieve any direct media URL, defeat an access gate, or claim actual sound. The official YouTube player enforces its own login/region/embed policy and its `PLAYING` event is the only success signal. For `UNPLAYABLE` and explicit `playableInEmbed=false`, the fallback remains blocked.

This change must be verified on actual browser/WebView devices. No claim of full-track or background audio completion is made.
