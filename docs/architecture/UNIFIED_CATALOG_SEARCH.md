# Unified catalog search

Search opens in **All sources** for a new listening session. For Songs, one
debounced query starts independent lookups of YouTube Music metadata, the
Internet Archive open catalog, and CC0 audio on Wikimedia Commons. Individual
catalog filters remain available for deeper browsing.

The two open catalogs publish independently. Search can show and play an
authorized Archive recording while YouTube Music is still loading or Commons
is down. The open preview is bounded to four rows per source. Selected rows
keep a provider-qualified ID and an in-source queue; they are never treated
as different providers' copies of the requested track. Existing playback
adapters recheck rights and use the provider's media directly. Breezze does not
proxy, store or extract media. Search is not evidence that an audio or video
stream will play: actual behavior comes from the in-app player.

Other result types use the existing YouTube Music metadata interface. A
restricted YouTube video is not a stand-alone audio stream; paid or gated
catalog tracks do not become free through a provider adapter.

Verify the primary failure/partial-result path with
`npx playwright test tests/browser/federated-catalog.spec.mjs`. The browser
fixture purposely holds YouTube Music, fails Commons, and decodes an original
synthetic WAV through the Internet Archive adapter with no YouTube media calls.
