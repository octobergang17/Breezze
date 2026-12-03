# Breezze performance checks

- Home starts before secondary Explore/Charts fetches. Accessible skeletons reserve
  space for cold results; existing discovery content remains available on refresh.
- Search and autocomplete debounce separately. Enter submits immediately, old
  requests can be canceled, and optional artist suggestions don't block results.
- Identical concurrent metadata reads share one HTTP request per base URL and
  session. The last subscriber can abort it; results and failures are not kept
  in the client. Playback, readiness and account traffic are excluded.
- Personalization uses a single mixed search per seed instead of separate song
  and artist searches. Artist detail and release navigation reuse bounded public
  metadata and share identical provider discography requests. Cloud library sync
  reads a single profile document, not one database query per displayed track.
- Search offers bounded pages for YouTube Music and the Internet Archive. See
  [catalog pagination](../architecture/CATALOG_PAGINATION.md) for limits.
- Recognized public provider artwork uses correctly sized WebP variants with
  original-image fallback. Below-fold artwork is lazy-loaded; featured artwork
  is eager. Original brand SVGs and unknown or signed URLs remain unchanged.
- Approved static files have explicit MIME, compression and caching rules.
  Protected HTML, readiness and APIs still use no-store. The hosted CDN workflow
  must pass on the deployed revision before claiming a live cache hit.
- Only public discovery refresh runs in the [background queue](DISCOVERY_REFRESH.md).
  Its work is in memory, bounded and intentionally non-durable.

## Regression checks

Run `npm run test:domain` and `npm run test:gateway`, then run
`npx playwright test tests/browser/performance-search.spec.mjs tests/browser/artwork-delivery.spec.mjs`.
The fixture tests assert request counts and ordering, not real-world latency.
After deploying a protected preview, validate the CDN response for an asset in
that exact build, and check a cold and warm load on a throttled mobile browser.
