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

## Playback is a separate decision

Independent search results are not interchangeable. The operator-managed
recording grants can now attach up to three ordered `alternates` to one exact
recording group. Each alternate must carry its own `scope` of
`worldwide-full-stream`, direct HTTPS media URL, supported audio MIME type,
credit, source URL, license URL and, when applicable, expiry. Keep one row per
recording group and use its `videoIds` as aliases; do not use similar titles
or a shared composition as evidence that sources carry the same version.
Use a verified recording identifier or file-level provenance and prefer
independent media hosts so a single outage does not take every source down.

The gateway omits expired grants and returns the remaining descriptors in
one response, without contacting the catalog or hosting audio. The player
skips unsupported formats and tries an alternate in place, retaining the
selected track, queue and per-source credit. If no approved alternate is
configured, behavior is unchanged. This is not automatic cross-catalog
deduplication or evidence of broad commercial playback. Discovery indexing,
stable Breezze recording IDs and reviewed rights coverage remain separate
work.
