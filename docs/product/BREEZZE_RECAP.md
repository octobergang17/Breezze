# Breezze Recap

Breezze Recap turns measured listening into an annual story collection using the existing Breezze identity, library, player and profile boundaries. It extends PR #54. The current year is explicitly a year in progress; earlier years can be selected when records exist. No demo statistics are inserted into real accounts.

## Experience and coverage

Spotify changes Wrapped each year. This implementation maps the official 2026 experience and retains useful 2025 stories. It uses independent Breezze logic; it does not claim access to Spotify's proprietary models, global population, licensed creator footage, or private user history.

| Reference section | Breezze behavior | Data requirement / difference |
| --- | --- | --- |
| Wrapped entry and hub | Recap entry on Home and Profile, year selector, chapter grid | Active local profile only |
| Intro Track | First recorded music track in the year | Not described as the first-ever listen |
| Listening minutes | Actual measured elapsed time, days, distinct songs and qualifying plays | No duration multiplication or backfill from old untimed history |
| Top songs / top song quiz | Top five, interactive guess/reveal, play action | 30 observed seconds qualifies a play |
| Top Song Journey | First recorded date, minutes, plays and active days for top three songs | Separate music and podcast rankings |
| Top artists / trading cards | Top five cards with credited minutes, distinct tracks and days | 70% primary / 30% collaborators; no invented Listening Power or global percentile |
| Top Artist Sprint | Select a month and see its five leading artists with proportional bars | Uses the same receipts as annual totals |
| Top Album Crate | Ranked albums, playable tracks, album coverage when track count is known | Ranked by qualifying track plays, not Spotify's undisclosed album score; no inferred album metadata |
| Top 5 Genres | Source genre rankings and playable song for each | Shown only when the source supplies genre tags |
| Top Playlists | Ranks listening started from local/provider playlist pages | Queue continuations retain origin; saving a song in a playlist is not listening to it |
| Listening Receipts | Top 20 songs/artists/albums/genres/playlists/podcasts; monthly breakdown and dates | Details are derived from stored daily rows |
| Sound Status / Clubs | Six Breezze listening identities with measured repeat and artist shares | Deterministic Breezze interpretation, not a trained or demographic classification |
| Listening Place | Original setting description based on leading supplied genre | Clearly described as an interpretation; no fake location footage |
| Listening Age | Listening-era story from known release years | Age itself remains blocked without suitable demographic/cohort data |
| Podcasts | Show rankings and minutes | Requires episode metadata with a real show ID/name; no guess from artist name |
| Audiobooks / Your Year as a Book | Not generated | Breezze has no audiobook product/source contract yet |
| Listening Archive | Biggest day and four further memorable listening days | Deterministic facts, no synthetic AI memories |
| Time Machine | Previous-year comparison and year selector | Appears only with actual recorded previous-year data |
| Audio Twin | Closest match among explicitly shared Recap Party cards, plus a song discovery | Worldwide anonymous matching remains blocked on an opt-in social backend and suitable population |
| Wrapped Party | Private party-card export/import, eight-person comparison, awards, group quiz | Local comparison workflow; not live/hosted rooms. No hidden upload or publication |
| Artist / podcaster / author clips | Not generated | Requires actual creator submissions and rights |
| Fan leaderboard / global annual charts | Not generated | Requires a trustworthy, consented cohort and server-side abuse controls; client summaries are not trusted leaderboard inputs |
| Top 100 playlist | Creates or refreshes a ranked annual playlist, up to 100 real songs | Idempotent; library limits respected |
| Summary / sharing | Branded 1080×1920 PNG for every story, native file share, download and text copy | No automatic send; no account IDs or private credentials in the export |

## Accounting and persistence

- A playback meter accepts observed position movement only while the provider reports PLAYING. Paused/buffering/error events reset the position anchor. Backward seeks, forward discontinuities and gaps over three seconds do not accrue time. Provider playback rate converts media movement to elapsed time, so 2× playback does not double minutes.
- A logical listen survives transport retries and audio/video changes. A separate selection starts another listen. ENDED resets the qualifying-play counter for repeat. Late request/candidate events are rejected before accounting.
- Music identity follows the original selected recording across a permitted mode counterpart. Actual video mode is recorded separately.
- Daily rows retain track metadata, first/last observed timestamps, optional playlist context and playback mode. Intervals crossing local midnight split between dates, including December/January. Local calendar dates are captured at playback time and retained across timezone changes.
- State is partitioned by local profile. Disabled history refuses new events. Clear history and history opt-out erase Recap rows under the existing app policy. Profile switching stops the previous player and resets the meter.
- Library writes are throttled to one per second and flushed on pagehide. Failed writes retain the existing storage warning. Up to 20,000 daily/context rows are retained; the viewer explicitly warns at the cap. The bounded limit is not a promise of unlimited lifetime retention.
- Existing authenticated cloud backup preserves sanitized Recap metadata. It is snapshot backup/restore, not concurrent-device event aggregation. It retains the existing 1.4 MB document limit and authenticated ownership checks. Automatic cross-device merging and immutable server-year snapshots are still open.
- Sparse records never receive invented album, genre, release year, show, global rank, age or historical minutes. Only sections with usable data enter the story sequence; the hub explains availability.
- Opening the viewer freezes its data for that viewing session so playing a song cannot reorder the story currently being read. Reopen Recap to include newly recorded plays.

## Interaction and privacy

The responsive hub and story player support buttons, arrow keys, space to pause, swipe, hold-to-pause, and optional auto-advance. Auto-advance stops during quizzes, image generation, page hiding and reduced-motion mode. Charts have text alternatives and all image/card controls have accessible names. Receipts use native expandable details. Sharing creates original geometric/text cards without fetching third-party artwork into the canvas.

Party export is an explicit action with a visible data disclosure. A card includes a chosen nickname, year, totals, and at most twenty songs and artists. No profile/account identifier, provider token, complete listening history, raw timestamps of individual plays, location or age is exported. Import is capped at 24 KB and eight participants, rejects wrong years, malformed IDs and cards older than 24 hours, and projects onto allowed fields. Imported cards are held in this screen's memory only. A recipient can retain a downloaded file; expiration is an import rule, not remote deletion. Party statistics are shared claims, never global ranking evidence.

## Validation and release boundary

- `npm run check`, `npm run build`, `npm run test:domain`
- `node --experimental-strip-types --test src/player/spatialAudio.test.ts`
- `npm run test:brand`, `npm run check:source`, `npm run check:native`
- `node scripts/verify-feature-registry.mjs`
- `npx playwright test tests/browser/recap.spec.mjs`

Tests cover elapsed time at different speeds, seeks, duplicate provider state, retries, repeats, stale gaps, profile isolation, privacy clearing, year boundaries, metadata validation, weighted artist totals, playlist origins, idempotent playlist save, conditional story coverage, party validation/matching, responsive story traversal, keyboard navigation, receipts, image bytes/dimensions and empty states. Browser fixtures exist only in tests and do not verify commercial-provider audible playback or physical devices.

The spatial-audio test inherited from main imported an undeclared Vitest dependency. It now uses the repository's Node test runner and a scoped storage stub so typechecking remains possible without adding an unrelated framework.

## Reference evidence

Reviewed December 3, 2026, using Spotify's own announcements:

- https://newsroom.spotify.com/2026-12-02/2026-wrapped-user-experience/
- https://newsroom.spotify.com/2026-12-02/wrapped-explained-listening-receipts/
- https://newsroom.spotify.com/2025-12-03/2025-wrapped-user-experience/

Spotify's 2026 cutoff, demographic eligibility and proprietary scores are not claimed as Breezze rules. The feature remains on a reviewable development branch; browser checks do not replace native-device acceptance or release approval.

### Verification recorded on December 3, 2026

The TypeScript check and production build passed. All 153 domain tests, the inherited spatial-preference test, seven brand tests, source-policy validation, native configuration validation and feature-registry validation passed. The complete 34-test browser suite passed in Chromium, including all seven Recap tests and layouts at 320, 390, 768 and 1440 pixels. Header controls also fit within the Recap content area, including when they need to wrap on narrow phones. The provider-event integration test verifies that the real player component polling path persists elapsed seconds and one qualifying play, while a seek jump and pause add nothing.

The existing open-catalog browser test now waits for actual PLAYING after selecting a track or Next instead of toggling the transient Play label, which could pause an already-starting track. That test also passed three consecutive runs. These are test-fixture and browser results, not a claim of live provider audio or physical-device acceptance.
