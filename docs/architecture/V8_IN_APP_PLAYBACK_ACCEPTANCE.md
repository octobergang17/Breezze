# Breezze V8 — Inside-the-app playback acceptance

**Branch:** feat/v8-in-app-now-playing-20261129 (stacked draft)
**Product rule:** Pressing Play, retrying, choosing an alternative video, queue
navigation, or switching available formats never intentionally sends users to a
different website/app. The music and player surface remain inside Breezze.

## Working implementation in this draft

1. Selecting a real provider song/video begins with a resolving state, opens
   the in-app Now Playing view and calls the local guest-first metadata route.
2. A permitted public YouTube video is rendered by the official IFrame Player
   API **inside the app**, with an actually visible video. The frame respects
   the provider's minimum 200 by 200 px requirements, including mobile,
   compact and expanded player layouts. It must never be concealed behind
   album art as a background audio-only iframe.
3. Apple Music/YouTube Music-inspired (not cloned) OLED-black, silent-white
   Now Playing stage supports album artwork, title/artist, Previous, Play/Pause,
   Next, seek when duration exists, queue, lyrics where available, repeat,
   audio/video choices *only when a real direct transport exists*, and
   Expand/Minimize including on touch screens.
4. The current player stays mounted when resizing between expanded and dock
   views; no web navigation or remount is needed just to minimize.
5. On an actual provider error, the player keeps its Breezze screen and shows
   Retry plus up to eight real video alternatives searched by title and artist.
   Only results with valid 11-character video IDs are selectable. Selecting
   another candidate **still requires** the real embedded player to report
   PLAYING; discovery cannot guarantee embed availability.
6. Blocked metadata requests still render the app's own recovery UI instead of
   dropping the player entirely.
7. External `Open on YouTube Music` failure links are removed from the normal
   player experience. If a provider disallows embedding (YouTube 101/150),
   Breezze says the selected video is unavailable in-app rather than
   extracting its audio or escaping to an outside URL.
8. Fullscreen remains a Breezze screen, not a call to a different app.
   Appropriate focus/escape key and prefers-reduced-motion behavior apply.

## Limitations / explicit non-goals

- **YouTube embed is not a licensed stand-alone audio SDK.** Silent audio-only
  background playback obtained by hiding its video is not implemented.
- Direct audio can only be selected if a source returns an actual supported
  stream URL. After the primary `ytmusicapi` source fails, the gateway can
  search Internet Archive's public read API (no login or API credentials) for
  exact title/artist/duration matches that declare an allowlisted CC0, CC BY,
  CC BY-SA or public-domain-mark license. This open catalog does not contain
  every commercial master. No cipher-only formats are decoded; no media bytes
  are proxied, cached, or downloaded.
- Audio provider coverage, production licensing, offline downloads, network
  access, carrier limits, autoplay refusal and YouTube 150 still need to be
  verified separately.
- Independent end-user OAuth connections and device-specific playback remain
  future work and must be device-verified.
- Mobile Capacitor WebViews, Tauri desktop distributions and Linux media
  controls require real-device tests; a green web CI is not equivalent to
  successful full-length audio on all platforms.
- No Breezze release/merge until app behavior is verified.

## Automated player verification added on draft PR #27

- The browser suite tests the in-app YouTube IFrame API **state contract**
  with a controlled synthetic IFrame API fixture. A loaded/READY player must
  **not** be reported as playing; a real `onStateChange(PLAYING)` event is
  required. A provider-style error 150 triggers alternate-video recovery
  **inside Breezze**, without external navigation. The fixture does *not*
  download, stream or prove sound from YouTube.
- A player-readiness watchdog reports an error if the WebView never makes
  the embedded player ready. A separate startup watchdog requests a manual
  Play gesture if READY arrived but PLAYING never did, without claiming audio.
  Both timers are cancelled on real player events and component unmount.
- The responsive suite verifies a six-second, non-silent, **original**
  WAV file through the actual HTML audio element, including metadata,
  PLAYING, advancing time, pause, resume, seeking and the ENDED state.
- The browser suite also generates an original WebM from a local canvas and
  verifies the in-app HTML video decoding and completion when the browser
  supports media recording. This does **not** verify codec compatibility on
  a physical iPhone/Android device.
- Local file MIME fallback supports iOS/Android document pickers that report
  blank or generic MIME types; only known local media extensions qualify.
  Browser and domain tests verify this without network or provider access.

**Unverified:** A real YouTube iframe's audible output, native WebView client
identity/referrer acceptance, full-length commercial streams, signed media,
phone call interruption/resume, Bluetooth controls and actual iOS/Android/
Windows/macOS/Linux device playback. The suite makes no claim otherwise.

## Manual QA (record evidence, not just checkboxes)

- Start a publicly embeddable video from Home/Search/Playlist; confirm
  media visibly plays **inside** Breezze on web/mobile/desktop.
- Minimize and expand without restarting the track; verify position retained.
- Try Prev/Next, seek, queue drawer, volume inside official player, lyrics.
- Test YouTube video 150/101; ensure in-app error and video alternative
  buttons rather than a new browser tab.
- Test LOGIN_REQUIRED and upstream 502. Expect public guest-first
  attempt, no request to private developer session, no misleading playing.
- For iOS/Android WebViews verify YouTube iframe player context and
  referer/embedded-player application integrity requirements.
- Test reduced motion, keyboard, accessibility, screens 320/375/768/1440.
- Verify playback only reports playing upon provider/player event.

## Official references

- https://developers.google.com/youtube/iframe_api_reference
- https://developers.google.com/youtube/player_parameters
- https://developers.google.com/youtube/terms/developer-policies
