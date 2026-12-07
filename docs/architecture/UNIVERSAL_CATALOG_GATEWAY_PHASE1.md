# Universal Catalog Gateway — phase 1

The active Breezze application is React/TypeScript with Capacitor and Tauri, backed by the existing Python ytmusicapi gateway. Convx Kotlin/KMP is a reference, not the active stack.

## Active wiring
- `src/api/musicProviders.ts` owns the single facade over the current provider router.
- All song pagination in App.tsx (YouTube Music, Internet Archive, Wikimedia Commons), mood song search and all existing playback resolution now use that facade.
- Existing media resolution and authorized fallback remain unchanged. The local adapter delegates to profile-scoped device storage.
- Other provider-specific metadata calls (home, explore, radio, artist/album/playlist details, video search, suggestions and lyrics) are still direct; migrate them incrementally.
- Capability flags describe potential resolution, not a streaming entitlement.

## Identity and migration
`BreezzeRecording`, `SourceLink`, `StreamHandle`, `CapabilityFlags` and `ProviderAdapter` establish the domain boundary. A reversible `brz:v1:<provider>:<legacy-id>` seed identity gives a stable source mapping without asserting equivalence across providers. The facade accepts either format. Do not replace persisted library IDs yet. In the next phase, dual-write a recording ID mapping, verify profile separation, version local library/cloud schemas, backfill idempotently, preserve playlist references and Recap/history counts, and test export/import and rollback before switching keys. No global metadata cache or media storage is introduced.

## Next phases
1. Migrate remaining metadata entry points and persist mappings with compatibility reads.
2. Introduce explicit cross-provider links based on verified recording identifiers; ISRC, duration and normalized title/artist are candidate evidence, not automatic rights or proof of identical versions.
3. Rank authorized source links with capability/health gates and bounded failover; never substitute unrelated songs.
4. Add network-storage adapters for user-owned media and other approved open sources. Preserve the current no-Audius policy and provider restrictions.

No new media provider, credentials, commercial playback entitlement or native-device claim is introduced by this change.

## Compatibility migration (implemented)

Favorites, history, saved playlist tracks, and Recap metadata now dual-write canonical recording IDs alongside unchanged legacy source keys. The local/cloud sanitizer derives identity from the actual validated source key on import, so forged IDs cannot link unrelated recordings. Profile-scoped reference maps are derived from retained records, playlist references, pins and listening signals, not separately stored: history clearing leaves no shadow mapping. Old version-2 documents and rollback clients retain the original keys. No database schema change or local-file metadata sync is introduced. Full canonical key migration, cloud size acceptance and verified multi-source links remain open.

## Phase 2 — candidate matching foundation

The new `recordingMatching.ts` compares distinct public provider identities using strict normalized title and artist, explicit version qualifiers, bounded duration agreement and optional validated ISRC. Conflicting or invalid ISRCs, private local files, video/episode records, and missing duration are rejected. At most 500 inputs and 20 unique ranked hints are considered. These are discovery candidates, not verified source associations: existing library keys, search deduplication and playback remain unchanged. Provider-supplied evidence ingestion, verified cross-source association and authorized failover are still required.

## Metadata gateway follow-up

The application now uses `musicProviders.metadata` for Home, Explore, charts, taste seeds, moods, catalog search/pagination/suggestions, radio, queue context, lyrics, related items, artist details and pagination, albums and provider playlists. These 17 operations (19 application call sites) remain backed by the existing provider; this is a boundary migration, not multi-provider metadata parity. Existing return types, cancellation parameters, caching and request ordering are retained. A source-level regression test guards the application boundary.

Full source equivalence verification, canonical ID replacement, per-recording entitlements, provider health and network storage remain separate work. No new media access or deployment configuration is introduced.
