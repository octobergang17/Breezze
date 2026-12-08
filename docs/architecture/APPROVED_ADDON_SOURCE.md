# Approved BitChord-compatible music sources

Breezze's Python gateway can now consume a BitChord add-on's HTTP catalog protocol: `GET /manifest.json`, `GET /search?q=...&quality=HIGH&atmos=off`, and `GET /stream/{id}?quality=HIGH&atmos=off`. The server normalizes results, and the application resolves the exact source-owned ID through its existing decoder. The source is independent of YouTube. No remote JavaScript is downloaded or executed.

An operator must explicitly configure a catalog they are authorized to stream worldwide in full. The source is disabled by default; do not configure an endpoint without its owner's permission and appropriate recording rights. An example configuration shape (illustrative hostnames, not a working service):

```json
{
  "id": "your-catalog",
  "scope": "worldwide-full-stream",
  "baseUrl": "https://catalog.example",
  "credit": "Authorized catalog operator",
  "sourceUrl": "https://catalog.example/music",
  "licenseUrl": "https://catalog.example/rights",
  "mediaHosts": ["media.example"]
}
```

Set this JSON as `BREEZZE_APPROVED_ADDON_CONFIG` on the gateway only. The manifest ID must equal the configuration ID and explicitly declare search and stream. The operator-provided rights URL must document the permission for the configured catalog, not merely identify the software license. Do not reuse an ID for a different catalog. The configuration may be an array of up to four entries with unique IDs. Each has its own concurrency limit and circuit breaker; searches run in parallel, with stable interleaving and independent failures.

BitChord-only authentication, lossless-output admission, encrypted media, HLS/DASH and unknown formats are not supported. Media is decoded on the device; the backend does not proxy or store media. Stream URLs are resolved at playback, never returned in search. The media hostname is checked against configuration; operators must ensure media destinations and redirects remain within their approved service. Downloads are not authorized by this adapter.

Search includes configured add-on results in All sources and offers a Connected music source filter. The catalog has its own identity namespace and does not silently substitute another recording. All sources shows the first bounded page; the Connected music source filter supports pagination across the combined snapshot (up to 24 results per configured source). Source-specific quality negotiation remains future work. The existing publisher and open-license sources remain available. The obsolete optional Audius startup switch is no longer wired to the gateway.

CI tests use a deterministic add-on response and generated audio. A passing fixture does not demonstrate access to any third-party commercial catalog. Before production enablement, test the actual configured service, permissions, full recording durations, regional coverage, and real devices.

### Artwork and stereo compatibility

An optional `artworkHosts` array (up to 16 exact HTTPS hostnames) allows source-supplied `artworkURL` or `albumArtworkURL` to appear on Breezze track rows and cards. Omission preserves the existing no-cover behavior. Only operator-approved artwork origins are admitted; no image proxy is introduced. Immersive mixes declared in the audio mode list, quality, codec, or format are rejected for this progressive stereo route. These changes do not activate a new provider or grant streaming permission.

Optional `quality` selects an operator-approved audio tier (default `HIGH`). When a manifest enumerates quality options, the tier must be advertised; non-default tiers require an explicit declaration. No user-controlled provider parameters or lossless device admission bypass are introduced.
