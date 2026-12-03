# Listening reliability

- **Data Saver:** Profile → Settings offers Automatic, On, and Off on this
  device. Automatic uses the browser's network hints when available. On skips
  optional discovery and next-track preloads and requests smaller supported
  artwork. It does not lower audio quality, disable Explore, or convert a
  restricted recording into a playable one. The last successful feed stays
  visible if a refresh fails in the same app session.
- **Playback diagnostics:** Profile shows runtime-only counts by coarse
  playback source. Tap-to-start is based on player events, not speaker output.
  There is no upload, logging of track names, playback-URL storage, or
  persistence of diagnostic counts. Switching profiles or reloading clears them.
- **Resume:** With listening history enabled, Breezze saves the current
  recording, position and a bounded queue on this device, including a flush
  when backgrounded. It stores no stream URLs, cover URLs or media bytes in
  the checkpoint. It does not start on launch or after returning to a hidden
  video. The listener explicitly chooses Resume. Clearing listening history
  or turning recording of history off clears the checkpoint.
- **Android:** The native acceptance workflow compiles a debug build without
  production signing. A successful build does not prove physical-device
  audio, Bluetooth, media interruptions, or background playback.

## Verification

Browser automation tests Data Saver, warm-feed failure and retry, local
diagnostics, and a real local audio file resuming with its saved queue. Run
`npm run test:domain` and
`npx playwright test tests/browser/data-saver.spec.mjs tests/browser/playback-diagnostics.spec.mjs tests/browser/playback-resume.spec.mjs`.

Before a public release, record device model, OS version, source, interruption
and outcome on an iPhone and Android phone. Start from a supported recording,
pause or go offline, disconnect or change Bluetooth, take a call, then reopen.
Verify the queue and position remain correct and playback never starts
unexpectedly; confirm actual sound and the failure/retry handling separately.
