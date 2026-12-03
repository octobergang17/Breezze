# Open a media link in Breezze

Paste a full HTTPS share URL into Search. Breezze recognizes exact source hosts
and recording IDs, then uses the established in-app player. Unknown links are
not fetched or sent as search queries. There is no login-sharing, conversion,
download, or media proxy in this flow.

- **YouTube or YouTube Music video:** visible provider embed only, subject to
  the provider's embedding policy; a supported start timestamp is retained.
  A disabled embed is not treated as permission for a separate audio stream.
- **Internet Archive item:** choose audio or video explicitly. The gateway
  rechecks the exact item's license, expected media type, and a public file in
  a supported format. The browser streams the source file and links to the
  source and license. No unrelated recording is substituted.
- **Public SoundCloud track:** the existing provider widget stays inside the app.

This reproduces the paste-link and media-choice flow for supported sources, not
VidMate's internal retrieval method. The existing exclusion of Audius and the
storage-less catalog model remain in place.
