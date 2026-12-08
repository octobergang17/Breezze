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

Search includes configured add-on results in All sources and offers a Connected music source filter. The catalog has its own identity namespace and does not silently substitute another recording. All sources shows the first bounded page; the Connected music source filter supports pagination across the combined snapshot (up to 96 results per configured source). Optional operator `quality` (default `HIGH`) is matched case-insensitively to declared manifest choices; if unavailable, the declared default or first valid choice is used. Only bounded quality tokens are accepted and immersive mixes remain excluded. Catalog artwork is accepted only over HTTPS from the configured catalog or media hosts. No generic remote settings or download permissions are enabled. The existing publisher and open-license sources remain available. The obsolete optional Audius startup switch is no longer wired to the gateway.

CI tests use a deterministic add-on response and generated audio. A passing fixture does not demonstrate access to any third-party commercial catalog. Before production enablement, test the actual configured service, permissions, full recording durations, regional coverage, and real devices.

A native media network failure or known expired grant may trigger one fresh exact-ID resolution of the same approved add-on recording, preserving the current queue and position. Explicit access blocks and ordinary decoding failures do not trigger this retry. The fresh response is validated by the same gateway; no alternate provider or recording is silently substituted.

When a catalog song fails in audio mode, the in-app recovery rail searches the configured add-on registry in parallel with the existing alternate-version search. Connected candidates require explicit song metadata, matching title and artist and a known close runtime. The listener chooses a source-owned recording; Breezze does not treat discovery evidence as an automatic cross-provider identity grant. Selected recordings use the exact approved source ID and full-duration validation.

Recovery also searches the approved add-on registry after an add-on recording fails. A different add-on namespace can be presented as a candidate only when the same strict recording evidence matches; the failed ID and other editions from its own namespace are excluded. Independent audio never enters YouTube search as a fallback. This is explicit listener selection, not silent cross-source substitution.

### Convx Spine HTTP compatibility

Convx's Eclipse adapter already uses the same HTTP paths as BitChord; the default `eclipse-http` protocol covers these sources. For an authorized operator service exposing the Convx `ModuleSearchResponse` and `ModuleStreamResponse` JSON shapes on those same paths, set `"protocol": "convx-spine-http"` in that source's configuration. Its manifest still must declare search and stream and match the configured ID. The search parser accepts `albumCover`; stream resolution requires `track.id` to equal the requested exact source ID, maps `streamUrl` and nested rendition metadata into the existing publisher-audio descriptor, and rejects inconsistent identities, encryption, immersive formats, manifests and unapproved media hosts. This is a contract for an operator-owned HTTP service, not a claim that native Spine modules are HTTP servers or that any particular service is already connected. No remote module code is executed. Both protocols use the same registry, player, library and permission policy.

### Back-to-back playback for verified recording links

The two engine protocols now share an automatic resolution path. In each approved source configuration, optionally set `"recordingLinks": {"abcdefghijk": "provider-owned-track-id"}`. These are operator-verified same-master mappings, not search matches; never populate them without recording identity evidence and independent full-stream rights. Up to 2,000 links per source; ambiguous reverse aliases are rejected. For an existing catalog song with a verified link, the active playback API resolves the configured sources independently in parallel and returns the first valid stream plus authorized alternatives in configured order. A selected add-on ID retains its own identity and takes priority; only explicitly linked copies qualify as alternatives. The current native decoder tries valid candidates after a media failure. Unmapped songs retain the existing playback path; no native module code, provider credentials, or unauthorized catalogs are enabled. These links require actual operator configuration and do not prove commercial catalog coverage.

### Legacy audio cutover

Set `BREEZZE_AUDIO_ENGINE=dual-only` only after populating and independently verifying approved recording links. The gateway refuses startup without any links. In this mode unmapped catalog audio is explicitly unavailable, and neither catalog-only nor open-audio requests can silently re-enter the retired catalog-audio route. Explicit video, standalone open recordings and local media are unaffected. In both modes, a linked dual-engine result never escalates to legacy audio stages in the client; runtime validation also covers linked recordings. The default remains `compatible` until real coverage and device acceptance are established. This is a reversible configuration boundary, not a production activation or proof of catalog coverage.
