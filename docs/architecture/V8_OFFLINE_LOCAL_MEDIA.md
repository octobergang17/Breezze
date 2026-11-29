# Breezze V8 — real on-device offline playback

This implementation is an **authorized local-file import**, not downloads from
YouTube Music or any other commercial service. It uses Breezze's existing
Now Playing player, OS media controls, queue and responsive surfaces.

## What works in code

- Library > Offline files > Import local file selects a file through the
  system file picker (audio or video owned or independently licensed by user).
- Supported MIME types: MP3, MP4/M4A, WAV, OGG, FLAC, WebM; max 150 MB per
  file. Actual decoding depends on browser/device codec availability.
- IndexedDB holds two stores: profile-local metadata and bytes. Files never
  leave this device or enter the cloud metadata backup.
- Selecting Play creates a temporary `blob:` URL and uses the same audio/video
  HTML media player, full-screen Now Playing, Next/Previous, repeat, seek,
  volume and actual playback state as online provider streams.
- Profile switches, cloud restore, deleting the playing file or selecting a
  different track revoke active blob URLs and reset old player state.
- Each profile lists and opens only records bearing its matching profile ID.
- Delete local copy removes the metadata and Blob in a single transaction
  after user confirmation. The origin's IndexedDB quota is OS-managed and
  can be cleared by browser/device storage settings.

## What this does NOT provide

- It does not download or decrypt YouTube Music, Spotify, Deezer or Apple
  Music songs; no stream caching, DRM bypass or unofficial music file scraping.
- Imported bytes are not end-to-end encrypted and are not synced between
  devices. Do not use this as private encrypted archival storage.
- Native Android/iOS filesystem/backup integration and phone-call/lock-screen
  QA remain open; IndexedDB persistence varies by WebView, OS and storage
  conditions. User must retain their original files.
- Offline music has a distinct local source ID, so cloud playlists, provider
  artist metadata and recommendation signals cannot incorrectly treat local
  files as YouTube IDs.
- Authenticated user accounts are a separate optional metadata feature;
  this local playback works without signing in.

## Acceptance before release

1. Import your own MP3, M4A, WAV and MP4 to library on Android WebView,
   iPhone WKWebView, desktop Windows/macOS/Linux WebView and browsers.
2. Confirm playback occurs *inside Breezze* with network disabled, plus
   Play/Pause, seek, queue Next, volume and background/interruption behavior.
3. Reload and reopen the file; check it remains available. Test 150 MB and
   quota exceeded errors, unsupported MIME and storage unavailable.
4. Switch profiles: previous profile's files must not appear or play.
5. Test device storage eviction, private browsing, native backup and
   account restore. Confirm cloud library JSON never contains audio bytes.
6. Visual/accessibility: mobile and desktop touch targets, keyboard, VoiceOver
   and TalkBack labels and local error recovery.

This is not a claim that commercial full-track download entitlement or native
background audio is implemented.

## Local file export and song-start reliability repair

- Offline files include **Save copy** for media the user already imported.
  On supported web browsers this exports the original stored Blob through a
  browser download. No YouTube Music/provider media is fetched or converted.
  Native webviews still need device-specific export validation.
- Online playback no longer blocks its manual Play/Pause controls while
  optional `get_watch_playlist` queue metadata is pending. A slow queue must
  not prevent the user from tapping Play after an autoplay restriction.
- Test coverage includes the original file's local export filename and a
  deliberately delayed queue response with the Play control enabled.

## Verified web playback checks (draft PR #27)

- Chromium Playwright imports a **six-second original non-silent PCM WAV**, reloads
  IndexedDB storage, checks duration, actual PLAYING/PAUSED events, playback
  time advancement, seek-to-near-end and actual ENDED. This is not merely
  asserting the existence of an `<audio>` tag or `blob:` URL.
- Browser acceptance also covers an original synthetic WebM produced from a
  canvas, decoded and completed in the HTML video player. No provider media
  or copyrighted music bytes are fetched or stored for these tests.
- An iOS/Android document-picker MIME fallback accepts only known supported
  local-media extensions when the OS reports blank/generic MIME types. Actual
  device decoding remains conditional on WebView codec support.
- Physical iOS/Android, Windows/macOS/Linux WebView testing is still required.
  Native builds are separately covered by manual, unsigned compile workflows,
  and a green Chromium test does not stand in for hardware validation.

**Commercial provider downloads remain unavailable without a provider-supported
per-user offline entitlement and valid media-delivery integration.**
