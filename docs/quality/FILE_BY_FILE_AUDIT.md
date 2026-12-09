# File-by-file engineering audit — batch 01

Baseline: `d18e26d23bc4c3bac47d9e832d7dfa4c057755dd` (4672 tracked files, 476 outside upstream/, 4196 imported upstream files). The audit is a coverage ledger, not a release certificate. Imported BitChord/Convx source is tracked separately from the active application; review integration boundaries first, then vendor code actually used by them. No file is marked verified solely because its name or CI run exists.

## Current delta — 2026-12-09

- Removed the unreferenced public Audius adapter, its tests and its obsolete standalone architecture note. The gateway had no runtime import of this adapter; the source guard had explicitly exempted the file, which is now corrected.
- The active provider guard now rejects Audius and the other disallowed catalog providers without a provider-specific exception. Policy references stating that Audius is not supported remain intentional.
- The imported BitChord and Convx snapshots remain untouched; no Audius implementation was found in either upstream tree.

## Batch 01 changes

- Gateway configuration: reject ambiguous URL spellings before browser normalization.
- Navigation request gate: deliver legitimate null results without allowing stale callbacks.
- Lyrics: reject negative timestamp activation and interpolation.
- Artwork: reject invalid responsive rendition width and malformed URLs.
- Home/AutoMix: reject malformed imported track metadata and invalid limits.
- Network storage: use playback transport's supported file types for scanning; reject extensionless artwork.

- Local library: deduplicate restored favorites, history, saved tracks, albums and playlist identities; reject malformed playlist covers and suppress false follow notifications at capacity.

CI pending for this batch. No production deployment or commercial audio entitlement is asserted. All source review statuses refer to the baseline, and subsequent changes require re-review. Partial reads are explicitly identified.

## Review order

1. Domain primitives and unit contracts (in progress).
2. API clients, search, catalog gateway, auth, data persistence and account isolation.
3. Player, offline/media bridges and UI components, including every route and interaction.
4. Backend providers, discovery, resilience, realtime, security and operations.
5. Native shells, deployment, migrations, CI, documentation, assets and upstream integration/licensing.
6. Full feature acceptance and physical device validation.

## First-party inventory

| File | Baseline blob | Status |
|---|---|---|
| `.dockerignore` | `95993f2c4835` | not reviewed |
| `.env.example` | `7d381b24f650` | not reviewed |
| `.github/copilot-instructions.md` | `a119f563419c` | not reviewed |
| `.github/dependabot.yml` | `ce47d078ee08` | not reviewed |
| `.github/workflows/capacity-recovery.yml` | `5708ff582ca0` | not reviewed |
| `.github/workflows/gateway-tests.yml` | `920255966cfc` | not reviewed |
| `.github/workflows/hosted-cdn-verification.yml` | `084dce024fa7` | not reviewed |
| `.github/workflows/hosted-preview-health.yml` | `e988d3527b2c` | not reviewed |
| `.github/workflows/import-upstream-snapshots.yml` | `186879e40a25` | not reviewed |
| `.github/workflows/listen-together-local.yml` | `14fe5ecca842` | not reviewed |
| `.github/workflows/live-addon-audio.yml` | `717773883613` | not reviewed |
| `.github/workflows/live-authorized-audio.yml` | `f4dc58f15565` | not reviewed |
| `.github/workflows/live-open-spine-audio.yml` | `95b27256c31d` | not reviewed |
| `.github/workflows/live-provider-smoke.yml` | `1b6036cb42a2` | not reviewed |
| `.github/workflows/native-compatibility.yml` | `8cf880f353c7` | not reviewed |
| `.github/workflows/native-compile-acceptance.yml` | `825f9babcc73` | not reviewed |
| `.github/workflows/protected-deployment.yml` | `84bcf850ef3d` | not reviewed |
| `.github/workflows/remediate-imported-convx-lock.yml` | `e567420a8649` | not reviewed |
| `.github/workflows/resolve-imported-tls.yml` | `1f48380373b6` | not reviewed |
| `.github/workflows/responsive-ui.yml` | `1368a3535c51` | not reviewed |
| `.github/workflows/security-scan.yml` | `6717a4551330` | not reviewed |
| `.github/workflows/source-duplication-audit.yml` | `a4a5b28b2073` | not reviewed |
| `.github/workflows/synthetic-monitor.yml` | `fd1382f8085a` | not reviewed |
| `.github/workflows/web-foundation.yml` | `cabcfc020ae5` | not reviewed |
| `.gitignore` | `919f59f5a93f` | not reviewed |
| `CONTRIBUTING.md` | `fb17166c4aeb` | not reviewed |
| `Dockerfile` | `84eafb31b9bd` | not reviewed |
| `LICENSE` | `228f9b3eb236` | not reviewed |
| `LICENSES/MIT.txt` | `8e516ff85b2a` | not reviewed |
| `NOTICE` | `018796c1b4a3` | not reviewed |
| `NOTICE.md` | `0fee3701ffdd` | not reviewed |
| `README.md` | `fcb0bd010180` | not reviewed |
| `SECURITY.md` | `e70d506b1a87` | not reviewed |
| `breezze-ytmusicapi-integration.zip` | `48d87df3334d` | not reviewed |
| `capacitor.config.ts` | `39d3c2f0f2a2` | not reviewed |
| `deploy/EDGE_OPERATIONS.md` | `343f5f161311` | not reviewed |
| `deploy/FIREWALL.md` | `e3b239e8ae61` | not reviewed |
| `deploy/README.md` | `81b790748db0` | not reviewed |
| `deploy/nginx-staging.conf` | `4cdd6ad69af6` | not reviewed |
| `deploy/physical-recovery-drill.sh` | `f62539a6a686` | not reviewed |
| `deploy/start-staging.sh` | `52db570c6ce6` | not reviewed |
| `docker-compose.staging.yml` | `adb43944011c` | not reviewed |
| `docs/architecture/ADR-001-web-core.md` | `555a3a6ebab6` | not reviewed |
| `docs/architecture/APPROVED_ADDON_SOURCE.md` | `9a9b07b6b170` | not reviewed |
| `docs/architecture/BREEZZE_FREE_STREAMING_CONTRACT.md` | `37fdd98c0d6e` | not reviewed |
| `docs/architecture/BREEZZE_NATIVE_GUEST_CATALOG.md` | `4ac4cef4ba30` | not reviewed |
| `docs/architecture/BREEZZE_PROVIDER_QUALIFIED_OPEN_CATALOG.md` | `3858e25fb5dd` | not reviewed |
| `docs/architecture/BREEZZE_V8_DISTRIBUTED_PLATFORM.md` | `0e7e226cfb66` | not reviewed |
| `docs/architecture/CATALOG_PAGINATION.md` | `11b1a78fdd48` | not reviewed |
| `docs/architecture/DISTRIBUTED_STREAMING_V8.md` | `8fcabcb322b1` | not reviewed |
| `docs/architecture/GUEST_PLAYBACK.md` | `23b11b1e23f0` | not reviewed |
| `docs/architecture/MEDIA_AND_CAPABILITY_GATES.md` | `c4757a88899b` | not reviewed |
| `docs/architecture/NATIVE_SPINE_RUNTIME.md` | `d1014215bd92` | not reviewed |
| `docs/architecture/NETWORK_AUDIO_PLAYBACK.md` | `a777fb18c870` | not reviewed |
| `docs/architecture/NETWORK_STORAGE_FOUNDATION.md` | `920839f8e464` | not reviewed |
| `docs/architecture/PLATFORM_MATRIX.md` | `d200e7e2a6eb` | not reviewed |
| `docs/architecture/PROVIDER_PLAYBACK_ROUTER.md` | `1b195e5a0d5e` | not reviewed |
| `docs/architecture/PUBLIC_EXTERNAL_CATALOG.md` | `9539ad9aab7b` | not reviewed |
| `docs/architecture/RECOMMENDATION_ENGINE_V8.md` | `239ad24a960b` | not reviewed |
| `docs/architecture/UNIFIED_CATALOG_SEARCH.md` | `110c20807236` | not reviewed |
| `docs/architecture/UNIVERSAL_CATALOG_CONTRACT.md` | `23488ef2e79c` | not reviewed |
| `docs/architecture/UNIVERSAL_CATALOG_GATEWAY_PHASE1.md` | `720f218411b9` | not reviewed |
| `docs/architecture/V8_CLOUD_LIBRARY_SYNC.md` | `996f325bc5f7` | not reviewed |
| `docs/architecture/V8_EXPERIENCE_IMPLEMENTATION.md` | `806380d1afc0` | not reviewed |
| `docs/architecture/V8_FULL_STACK_BACKEND_ACCEPTANCE.md` | `e9519d9bb4b1` | not reviewed |
| `docs/architecture/V8_IN_APP_PLAYBACK_ACCEPTANCE.md` | `91b49cbcf121` | not reviewed |
| `docs/architecture/V8_OFFLINE_LOCAL_MEDIA.md` | `58c4204ef614` | not reviewed |
| `docs/architecture/V8_PROFILE_ISOLATION_AND_PERSONALIZATION.md` | `3fe0e96f43eb` | not reviewed |
| `docs/architecture/V8_YTMUSICAPI_SONGS.md` | `63fa2498b7a0` | not reviewed |
| `docs/architecture/YTMUSIC_PRIVATE_BROWSER_SETUP.md` | `966bd7b3c02f` | not reviewed |
| `docs/architecture/YTMUSIC_PRIVATE_OAUTH_SETUP.md` | `5d2ca82f8d5d` | not reviewed |
| `docs/design/BRAND_ASSET_PROVENANCE.md` | `87cd0070ad05` | not reviewed |
| `docs/design/BREEZZE_V8_ADAPTIVE_PLATFORM_SYSTEM.md` | `c0bcfba28228` | not reviewed |
| `docs/design/CROSS_PLATFORM_ICON_SYSTEM.md` | `bf25d624b0e5` | not reviewed |
| `docs/design/PLATFORM_DESIGN_CONTRACT.md` | `50c5c603b060` | not reviewed |
| `docs/design/V8_YTMUSIC_HOME_SECTIONS.md` | `3a4e81f94f70` | not reviewed |
| `docs/product/BREEZZE_RECAP.md` | `f8a001a02834` | not reviewed |
| `docs/product/BREEZZE_V8_PRODUCT_CONTRACT.md` | `4182aaa10d0e` | not reviewed |
| `docs/product/FEATURE_REGISTRY.json` | `ae3640ad67cf` | not reviewed |
| `docs/quality/ACCOUNT_QUOTA_ACCEPTANCE.md` | `831762048bfc` | not reviewed |
| `docs/quality/DISCOVERY_REFRESH.md` | `28eb588a26d7` | not reviewed |
| `docs/quality/EXTERNAL_PROVIDER_ACTIVATION.md` | `b6a4979f8b97` | not reviewed |
| `docs/quality/LISTENING_RELIABILITY.md` | `cb777fed8386` | not reviewed |
| `docs/quality/LIVE_OPEN_SPINE_AUDIO.md` | `a47690af77ea` | not reviewed |
| `docs/quality/PERFORMANCE.md` | `58dfc5c8f473` | not reviewed |
| `docs/quality/PLAYBACK_QOS.md` | `ea7b057b438b` | not reviewed |
| `docs/quality/PRODUCTION_GATES.md` | `35f651fc7a3a` | not reviewed |
| `docs/quality/PRODUCTION_READINESS.md` | `8597e1a9ec8f` | not reviewed |
| `docs/quality/SHARED_QUOTA_RECOVERY.md` | `0859c4e58971` | not reviewed |
| `docs/quality/SPATIAL_AUDIO.md` | `78cf1fc12907` | not reviewed |
| `docs/quality/STAGING_OPS.md` | `5e3ae6ad28ff` | not reviewed |
| `docs/quality/V8_RELIABILITY_REPAIR.md` | `c633b06f792a` | not reviewed |
| `docs/research/LEGACY_ARCHIVE_AUDIT.md` | `7b2ccb45e5ee` | not reviewed |
| `docs/research/YTMUSICAPI_FULL_SOURCE_AUDIT.md` | `10e15a20d583` | not reviewed |
| `index.html` | `b5fef4d37e36` | not reviewed |
| `infra/README.md` | `0f5b5f2101c8` | not reviewed |
| `metadata-only.sql` | `8404b13c681a` | not reviewed |
| `native/LaunchScreen.storyboard` | `090ae65230bc` | not reviewed |
| `package-lock.json` | `53ea1afe12fc` | not reviewed |
| `package.json` | `13a59c0337d2` | not reviewed |
| `playwright.config.mjs` | `ec5eab999d35` | not reviewed |
| `public/brand/breezze-app-icon.svg` | `f03421141c84` | not reviewed |
| `public/brand/breezze-logo-black.svg` | `596879b73719` | not reviewed |
| `public/brand/breezze-logo-white.svg` | `5af598284ff6` | not reviewed |
| `public/brand/breezze-symbol-black.svg` | `f0aa05c2f38f` | not reviewed |
| `public/brand/breezze-symbol-white.svg` | `85f7cac184ce` | not reviewed |
| `public/icons/account-switch.svg` | `6b689ba708c3` | not reviewed |
| `public/icons/activity.svg` | `2afa5693b4a6` | not reviewed |
| `public/icons/add-to-playlist.svg` | `b82224985047` | not reviewed |
| `public/icons/airplay.svg` | `a0a71121a896` | not reviewed |
| `public/icons/albums.svg` | `f8d1d32d7d04` | not reviewed |
| `public/icons/arrow-left.svg` | `9310c26c01f1` | not reviewed |
| `public/icons/arrow-right.svg` | `6de70c6e71cb` | not reviewed |
| `public/icons/artists.svg` | `8ea1a0246c5a` | not reviewed |
| `public/icons/audio.svg` | `083389b5d1ae` | not reviewed |
| `public/icons/calendar.svg` | `799da7aa6a09` | not reviewed |
| `public/icons/camera.svg` | `2e026c49ec30` | not reviewed |
| `public/icons/captions.svg` | `934614879125` | not reviewed |
| `public/icons/cast.svg` | `02456b4203f0` | not reviewed |
| `public/icons/check.svg` | `a96fa5d9e3a0` | not reviewed |
| `public/icons/chevron-down.svg` | `67274e2e1c13` | not reviewed |
| `public/icons/chevron-left.svg` | `82216f582666` | not reviewed |
| `public/icons/chevron-right.svg` | `0e03f0c3815b` | not reviewed |
| `public/icons/chevron-up.svg` | `66c7f79c069c` | not reviewed |
| `public/icons/close.svg` | `cb795bb8f019` | not reviewed |
| `public/icons/devices.svg` | `9ed211d29da0` | not reviewed |
| `public/icons/downloads.svg` | `b2de7444a207` | not reviewed |
| `public/icons/edit.svg` | `8e286bbe293a` | not reviewed |
| `public/icons/ellipsis.svg` | `2851a4b2a147` | not reviewed |
| `public/icons/equalizer.svg` | `5714f816d731` | not reviewed |
| `public/icons/explore.svg` | `affff052b248` | not reviewed |
| `public/icons/filter.svg` | `14998c95433e` | not reviewed |
| `public/icons/folder.svg` | `bcde6b3fba33` | not reviewed |
| `public/icons/friends.svg` | `d118ab67e02e` | not reviewed |
| `public/icons/fullscreen.svg` | `dbe8ae91f9ad` | not reviewed |
| `public/icons/globe.svg` | `213c189b81f0` | not reviewed |
| `public/icons/headphones.svg` | `58fed1774ea2` | not reviewed |
| `public/icons/heart-filled.svg` | `88f41dfdda6e` | not reviewed |
| `public/icons/heart.svg` | `ddf5a54f08eb` | not reviewed |
| `public/icons/history.svg` | `621893e33f9a` | not reviewed |
| `public/icons/home.svg` | `46d8f34df2bb` | not reviewed |
| `public/icons/info.svg` | `96e4ffbece53` | not reviewed |
| `public/icons/library.svg` | `6650b42b9e18` | not reviewed |
| `public/icons/liked.svg` | `7f70b04136c9` | not reviewed |
| `public/icons/lock.svg` | `ded8d0abe2a0` | not reviewed |
| `public/icons/lyrics.svg` | `16c6273732cf` | not reviewed |
| `public/icons/microphone.svg` | `1544245bcdd1` | not reviewed |
| `public/icons/minimize.svg` | `4dbf064f49dc` | not reviewed |
| `public/icons/new.svg` | `86ee9a600cdc` | not reviewed |
| `public/icons/notifications.svg` | `945fee6c721b` | not reviewed |
| `public/icons/pause.svg` | `b4920f64fc61` | not reviewed |
| `public/icons/picture-in-picture.svg` | `71e294e801c1` | not reviewed |
| `public/icons/pin.svg` | `21def5218856` | not reviewed |
| `public/icons/play.svg` | `498bf1f9b735` | not reviewed |
| `public/icons/playlists.svg` | `005b64249992` | not reviewed |
| `public/icons/plus.svg` | `e2e4f69f6461` | not reviewed |
| `public/icons/podcasts.svg` | `88119569b791` | not reviewed |
| `public/icons/profile.svg` | `baf9c1c87e7e` | not reviewed |
| `public/icons/queue.svg` | `1b607abf4504` | not reviewed |
| `public/icons/radio.svg` | `f9e1a0721c7a` | not reviewed |
| `public/icons/refresh.svg` | `8b66bb7a6a70` | not reviewed |
| `public/icons/repeat-one.svg` | `8ed62b7f83f3` | not reviewed |
| `public/icons/repeat.svg` | `d37c748e8c06` | not reviewed |
| `public/icons/rewind-ten.svg` | `d42b5d442bd4` | not reviewed |
| `public/icons/samples.svg` | `8d6dfcffdda8` | not reviewed |
| `public/icons/search.svg` | `b09e62cf724a` | not reviewed |
| `public/icons/settings.svg` | `abbec904fec5` | not reviewed |
| `public/icons/share.svg` | `925d11ea5d0e` | not reviewed |
| `public/icons/shuffle.svg` | `a8390156b858` | not reviewed |
| `public/icons/skip-next.svg` | `4c3b63f875d1` | not reviewed |
| `public/icons/skip-previous.svg` | `5a5228d8d61a` | not reviewed |
| `public/icons/sleep.svg` | `7cacb1c45ab1` | not reviewed |
| `public/icons/sliders.svg` | `78a94863ff71` | not reviewed |
| `public/icons/songs.svg` | `f43d94a94884` | not reviewed |
| `public/icons/sort.svg` | `4fe76c9a4ba4` | not reviewed |
| `public/icons/sparkles.svg` | `3df14f9b7319` | not reviewed |
| `public/icons/trash.svg` | `8b6757d7a85e` | not reviewed |
| `public/icons/video.svg` | `773ac9407f7d` | not reviewed |
| `public/icons/volume-off.svg` | `853c961ba9af` | not reviewed |
| `public/icons/volume.svg` | `eeec3599d28a` | not reviewed |
| `public/icons/wifi.svg` | `cef8fd28cab3` | not reviewed |
| `public/network-media-range.mjs` | `7195da73ba50` | not reviewed |
| `public/network-media-worker.mjs` | `19ffe08c5b70` | not reviewed |
| `public/site.webmanifest` | `d00440afb3e4` | not reviewed |
| `run.sh` | `254162009882` | not reviewed |
| `scripts/audit-duplicate-files.mjs` | `a261728383de` | not reviewed |
| `scripts/check-native-config.mjs` | `c88abb4c8fad` | not reviewed |
| `scripts/live_addon_audio.mjs` | `5ac4184b1557` | not reviewed |
| `scripts/live_catalog_audio.mjs` | `ff0ee3aeea5b` | not reviewed |
| `scripts/live_native_guest_smoke.py` | `601ecec09e82` | not reviewed |
| `scripts/live_ytmusic_smoke.py` | `fbee21d273fa` | not reviewed |
| `scripts/open_spine_catalog.py` | `9d3c59fdae54` | not reviewed |
| `scripts/protected_quota_smoke.py` | `474b8ab2e552` | not reviewed |
| `scripts/sync-native-brand.mjs` | `3a11f654c2eb` | not reviewed |
| `scripts/synthetic_monitor.sh` | `c2b88adf574b` | not reviewed |
| `scripts/verify-feature-registry.mjs` | `4e17d2c162d5` | not reviewed |
| `scripts/verify-single-source.mjs` | `6c28c9579327` | not reviewed |
| `scripts/verify_rls_isolation.py` | `1e023190ce79` | not reviewed |
| `services/__init__.py` | `e7ea757f7374` | not reviewed |
| `services/listen-together/.gitignore` | `f048a6de740a` | not reviewed |
| `services/listen-together/LICENSE` | `228f9b3eb236` | not reviewed |
| `services/listen-together/README.md` | `c451ae568957` | not reviewed |
| `services/listen-together/package-lock.json` | `31678c138d89` | not reviewed |
| `services/listen-together/package.json` | `1c96b945bcab` | not reviewed |
| `services/listen-together/src/guard.ts` | `e98fa09665b8` | not reviewed |
| `services/listen-together/src/index.ts` | `5a6ee105a506` | not reviewed |
| `services/listen-together/src/protocol.ts` | `b78f0d6f65f0` | not reviewed |
| `services/listen-together/src/room.ts` | `f0b038257b03` | not reviewed |
| `services/listen-together/src/testclient.ts` | `a76677c25bf1` | not reviewed |
| `services/listen-together/test-protocol.mjs` | `f3d2d0cad7f6` | not reviewed |
| `services/listen-together/tsconfig.json` | `6cb3ebda3457` | not reviewed |
| `services/listen-together/wrangler.toml` | `9df9717f412f` | not reviewed |
| `services/ytmusicapi_gateway/Dockerfile` | `2388dbfc251e` | not reviewed |
| `services/ytmusicapi_gateway/__init__.py` | `a0dbe98fe220` | not reviewed |
| `services/ytmusicapi_gateway/addon_registry.py` | `82fdc96268bc` | not reviewed |
| `services/ytmusicapi_gateway/approved_addon.py` | `345b46bbcc6b` | not reviewed |
| `services/ytmusicapi_gateway/auth_browser_setup.py` | `5f01b91067b4` | not reviewed |
| `services/ytmusicapi_gateway/auth_config.py` | `9ff09881259d` | not reviewed |
| `services/ytmusicapi_gateway/auth_probe.py` | `1beaf5ca4440` | not reviewed |
| `services/ytmusicapi_gateway/auth_setup.py` | `dd871020b086` | not reviewed |
| `services/ytmusicapi_gateway/catalog_pages.py` | `5593d8956385` | not reviewed |
| `services/ytmusicapi_gateway/core.py` | `00a13246c2cb` | not reviewed |
| `services/ytmusicapi_gateway/discovery_jobs.py` | `ead3476d64fe` | not reviewed |
| `services/ytmusicapi_gateway/identity.py` | `f3532dfc829f` | not reviewed |
| `services/ytmusicapi_gateway/native_guest.py` | `96c6b74128d7` | not reviewed |
| `services/ytmusicapi_gateway/open_audio.py` | `00bd3d02e765` | not reviewed |
| `services/ytmusicapi_gateway/operations.py` | `81bbe0d6ed91` | not reviewed |
| `services/ytmusicapi_gateway/provider_ops.py` | `84e718326742` | not reviewed |
| `services/ytmusicapi_gateway/provider_router.py` | `cfbdeebbc933` | not reviewed |
| `services/ytmusicapi_gateway/public_cache.py` | `3a42600f6646` | not reviewed |
| `services/ytmusicapi_gateway/public_page_optimizer.py` | `cf8858de3697` | not reviewed |
| `services/ytmusicapi_gateway/publisher_recordings.json` | `0049b565710a` | not reviewed |
| `services/ytmusicapi_gateway/recording_audio.py` | `f30553bf2ff2` | not reviewed |
| `services/ytmusicapi_gateway/requirements.txt` | `9d10cc98c92e` | not reviewed |
| `services/ytmusicapi_gateway/sentry_optional.py` | `9213af7547b2` | not reviewed |
| `services/ytmusicapi_gateway/server.py` | `73a9a286e78d` | not reviewed |
| `services/ytmusicapi_gateway/shared_calls.py` | `b58b19e2b56a` | not reviewed |
| `services/ytmusicapi_gateway/spine_catalogs/commons_vorbis.js` | `55173db93cf1` | not reviewed |
| `services/ytmusicapi_gateway/spine_catalogs/incompetech_cc.js` | `e26e2147b799` | not reviewed |
| `services/ytmusicapi_gateway/spine_runtime.py` | `87de2a4787aa` | not reviewed |
| `sql/breezze_library_snapshots_rls.sql` | `3a5bdcce4d87` | not reviewed |
| `sql/retire_removed_legacy_profile_trigger.sql` | `eb1c7a1013cd` | not reviewed |
| `sql/ytmusicapi_provider_migration.sql` | `2be25c8ee30a` | not reviewed |
| `src-tauri/Cargo.toml` | `9184a4f829a4` | not reviewed |
| `src-tauri/build.rs` | `2846c573a499` | not reviewed |
| `src-tauri/capabilities/default.json` | `77bd49dc61b4` | not reviewed |
| `src-tauri/icons/icon.icns` | `e0aa5bce0267` | not reviewed |
| `src-tauri/icons/icon.ico` | `05ca388d3c42` | not reviewed |
| `src-tauri/icons/icon.png` | `41a63e90b020` | not reviewed |
| `src-tauri/src/lib.rs` | `263df8233da8` | not reviewed |
| `src-tauri/src/main.rs` | `c4afbc03ea6a` | not reviewed |
| `src-tauri/tauri.conf.json` | `b4eae0c3a595` | not reviewed |
| `src/App.tsx` | `13b8c4e0d7c1` | not reviewed |
| `src/api/commons.ts` | `d83f979c070d` | not reviewed |
| `src/api/musicProviders.ts` | `10b2df68e7fa` | not reviewed |
| `src/api/ytmusic.ts` | `d4decf595229` | not reviewed |
| `src/cloud/CloudAccountPanel.tsx` | `5913d4a4f7fd` | not reviewed |
| `src/cloud/cloudLibrary.ts` | `2c3ff3e63f3f` | not reviewed |
| `src/cloud/emailSignIn.ts` | `09b6accbbf0e` | not reviewed |
| `src/cupertino-motion.css` | `2677edc157c3` | not reviewed |
| `src/domain/adaptiveNavigation.test.ts` | `05a00f56e7e4` | not reviewed |
| `src/domain/adaptiveNavigation.ts` | `972e1036d2ed` | source read; not independently certified |
| `src/domain/artistFullDiscography.test.ts` | `bd63a89b9fa0` | not reviewed |
| `src/domain/artistSections.test.ts` | `1a3e6a3c6ba3` | not reviewed |
| `src/domain/artworkFormats.test.ts` | `4beb216125bb` | repair + regression pending CI |
| `src/domain/artworkFormats.ts` | `969bdedb0fb3` | repair + regression pending CI |
| `src/domain/audioFormatQuality.test.ts` | `cb9d95233b57` | not reviewed |
| `src/domain/audioFormatQuality.ts` | `e98fa0178cfa` | source read; not independently certified |
| `src/domain/backendEndpoint.test.ts` | `e1dbf5181c3b` | repair + regression pending CI |
| `src/domain/backendEndpoint.ts` | `f36e485c0752` | repair + regression pending CI |
| `src/domain/catalogBoundary.test.ts` | `d50704bc6f0f` | not reviewed |
| `src/domain/catalogDuration.test.ts` | `82b4bf8bb757` | not reviewed |
| `src/domain/catalogDuration.ts` | `fc8312930334` | source read; not independently certified |
| `src/domain/catalogParsing.test.ts` | `ea4243acea93` | not reviewed |
| `src/domain/cloudLibrary.test.ts` | `200e74ae16c0` | not reviewed |
| `src/domain/commonsCatalog.test.ts` | `98662f014bc9` | not reviewed |
| `src/domain/crossfadeGains.test.ts` | `5191247ec379` | not reviewed |
| `src/domain/crossfadeGains.ts` | `aee21a8400fc` | source read; not independently certified |
| `src/domain/desktopShortcuts.test.ts` | `8e5682ed1a01` | not reviewed |
| `src/domain/desktopShortcuts.ts` | `2b43c9f28e52` | source read; not independently certified |
| `src/domain/equalizer.test.ts` | `2ea0bdb6be50` | not reviewed |
| `src/domain/federatedSearch.test.ts` | `662f4699e1cc` | not reviewed |
| `src/domain/federatedSearch.ts` | `82d9b7d58f7b` | source read; not independently certified |
| `src/domain/gatewayErrorMessages.test.ts` | `1487c474e1d9` | not reviewed |
| `src/domain/gatewayErrors.test.ts` | `143c7603cfc6` | not reviewed |
| `src/domain/gatewayErrors.ts` | `a987d6f7845f` | source read; not independently certified |
| `src/domain/homeCatalog.test.ts` | `f38bd8f6012a` | not reviewed |
| `src/domain/homeCuration.test.ts` | `2c7b330f789e` | repair + regression pending CI |
| `src/domain/homeCuration.ts` | `f99cd4ad4a76` | repair + regression pending CI |
| `src/domain/inAppRecovery.test.ts` | `f77d9c949035` | not reviewed |
| `src/domain/inAppRecovery.ts` | `08702303c05e` | not reviewed |
| `src/domain/latestRequest.test.ts` | `a1799c4b55f2` | repair + regression pending CI |
| `src/domain/latestRequest.ts` | `555aa20ca6fe` | repair + regression pending CI |
| `src/domain/listenTogether.test.ts` | `46b20e1ac47d` | not reviewed |
| `src/domain/listenTogether.ts` | `47d128319f0a` | not reviewed |
| `src/domain/listenTogetherProtocol.test.ts` | `e5e89b3de5cb` | not reviewed |
| `src/domain/listenTogetherProtocol.ts` | `e326c9470eba` | not reviewed |
| `src/domain/localLibrary.test.ts` | `8a5bc39e8227` | repair + regression pending CI |
| `src/domain/localLibrary.ts` | `40e2f065dc8c` | repair + regression pending CI |
| `src/domain/lyricTiming.test.ts` | `7e3f56da240d` | repair + regression pending CI |
| `src/domain/lyricTiming.ts` | `02f532d741e9` | repair + regression pending CI |
| `src/domain/manualQueue.test.ts` | `ff5d7e54f348` | not reviewed |
| `src/domain/manualQueue.ts` | `4de2ea217a82` | not reviewed |
| `src/domain/mediaProgressWatchdog.test.ts` | `c9bd45d6e8a1` | not reviewed |
| `src/domain/mediaProgressWatchdog.ts` | `ae70f24cc898` | not reviewed |
| `src/domain/mediaSession.test.ts` | `ec2c042180c0` | not reviewed |
| `src/domain/mediaSession.ts` | `b8978b8ba361` | source read; not independently certified |
| `src/domain/musicProviderRouter.test.ts` | `0748b3e9fa01` | not reviewed |
| `src/domain/musicProviderRouter.ts` | `ab9be93e6de4` | not reviewed |
| `src/domain/networkLibrary.test.ts` | `e44e1b341204` | repair + regression pending CI |
| `src/domain/networkLibrary.ts` | `a39e0cf6c7cf` | repair + regression pending CI |
| `src/domain/networkMediaBridge.ts` | `5938d6ed086b` | not reviewed |
| `src/domain/networkPolicy.test.ts` | `6856b7533224` | not reviewed |
| `src/domain/networkPolicy.ts` | `d7b733d765f9` | source read; not independently certified |
| `src/domain/networkReadWindow.test.ts` | `7478320bce79` | not reviewed |
| `src/domain/networkReadWindow.ts` | `1246291412e4` | source read; not independently certified |
| `src/domain/networkStorage.test.ts` | `f5d9b1de323f` | source read; not independently certified |
| `src/domain/networkStorage.ts` | `5b83b0ee72c2` | partial source read |
| `src/domain/offlineMedia.test.ts` | `c96fa06d3935` | not reviewed |
| `src/domain/platformShell.test.ts` | `1af12726b319` | not reviewed |
| `src/domain/platformShell.ts` | `5aa9e8a2f693` | source read; not independently certified |
| `src/domain/playbackDiagnostics.test.ts` | `a11e20b9a4af` | not reviewed |
| `src/domain/playbackDiagnostics.ts` | `70f8003b36e5` | not reviewed |
| `src/domain/playbackPipeline.test.ts` | `7ff8c4a9b15d` | not reviewed |
| `src/domain/playbackPipeline.ts` | `2b3480224d07` | not reviewed |
| `src/domain/playbackRate.ts` | `34e4dcbe7a64` | not reviewed |
| `src/domain/playbackRecovery.test.ts` | `2db7ec7f5778` | not reviewed |
| `src/domain/playbackRecovery.ts` | `ed802d72f09f` | not reviewed |
| `src/domain/playbackResume.test.ts` | `aee4005ad3ec` | not reviewed |
| `src/domain/playbackResume.ts` | `a3d5a0ed4a30` | source read; not independently certified |
| `src/domain/playerVolume.test.ts` | `82ab821c1aa6` | not reviewed |
| `src/domain/playerVolume.ts` | `3a80b9923a85` | not reviewed |
| `src/domain/providerCatalog.test.ts` | `9d25d542f0a7` | not reviewed |
| `src/domain/providerTrackId.test.ts` | `01856ac92bbe` | not reviewed |
| `src/domain/providerTrackId.ts` | `a0c966f6f315` | source read; not independently certified |
| `src/domain/publicPlaybackFirst.test.ts` | `ecb56c500ce3` | not reviewed |
| `src/domain/queueCursor.test.ts` | `e64b61ce2693` | not reviewed |
| `src/domain/queueCursor.ts` | `4b6b61943249` | not reviewed |
| `src/domain/queueInsertion.test.ts` | `0a7943c94e83` | not reviewed |
| `src/domain/queueInsertion.ts` | `817cfb965bf4` | not reviewed |
| `src/domain/realSongDiscovery.test.ts` | `906675525547` | not reviewed |
| `src/domain/recap.test.ts` | `f270045502c5` | not reviewed |
| `src/domain/recap.ts` | `fada9b1edf0c` | not reviewed |
| `src/domain/recapMetadata.ts` | `48770ba06ee2` | not reviewed |
| `src/domain/recapParty.test.ts` | `b4ec0faf1353` | not reviewed |
| `src/domain/recapParty.ts` | `e38fe33025cc` | not reviewed |
| `src/domain/recapStories.ts` | `a0e4ba45bf8f` | not reviewed |
| `src/domain/recommendations.test.ts` | `a6f481cc02a3` | source read; not independently certified |
| `src/domain/recommendations.ts` | `a3c867e7f666` | source read; not independently certified |
| `src/domain/recordingIdentity.ts` | `3eba8592cb4b` | source read; not independently certified |
| `src/domain/recordingMatching.test.ts` | `9aabd13641ca` | not reviewed |
| `src/domain/recordingMatching.ts` | `79466ff013c6` | not reviewed |
| `src/domain/requestCoalescer.test.ts` | `0c1862d5122c` | not reviewed |
| `src/domain/requestCoalescer.ts` | `2042e153261e` | source read; not independently certified |
| `src/domain/richLyrics.test.ts` | `e1997f62dc1b` | not reviewed |
| `src/domain/richLyrics.ts` | `445b4ff2f47b` | not reviewed |
| `src/domain/sourceCapabilities.test.ts` | `713a2356e6cd` | not reviewed |
| `src/domain/sourceCapabilities.ts` | `bb7647b2f463` | not reviewed |
| `src/domain/sourceRouting.test.ts` | `ff50d5d7b254` | not reviewed |
| `src/domain/sourceRouting.ts` | `935b64b348a4` | not reviewed |
| `src/domain/universalCatalogGateway.test.ts` | `96feadc26b9d` | not reviewed |
| `src/domain/universalCatalogGateway.ts` | `281589df2529` | not reviewed |
| `src/domain/upNextQueue.test.ts` | `c44c8235eec6` | not reviewed |
| `src/domain/upNextQueue.ts` | `94070d835774` | not reviewed |
| `src/domain/youtubePlaybackAccess.test.ts` | `985735334d6c` | not reviewed |
| `src/domain/youtubePlaybackAccess.ts` | `e78a84bca8b1` | not reviewed |
| `src/main.tsx` | `f9915f833995` | not reviewed |
| `src/offline/CommonsImport.tsx` | `f173960b7228` | not reviewed |
| `src/offline/OfflineLibraryPanel.tsx` | `970b21715592` | not reviewed |
| `src/offline/offlineMedia.ts` | `c9aa6efc9252` | not reviewed |
| `src/platform-shells.css` | `3e745a992d34` | not reviewed |
| `src/player/YTMusicStreamPlayer.tsx` | `0b6f0a503d8b` | not reviewed |
| `src/player/YouTubePlayer.tsx` | `ce214c300e42` | not reviewed |
| `src/player/autoMixTransition.ts` | `a2702f433018` | not reviewed |
| `src/player/equalizer.ts` | `6f8943a882d5` | not reviewed |
| `src/player/spatialAudio.test.ts` | `d94e91c4c0f0` | not reviewed |
| `src/player/spatialAudio.ts` | `28243c028a8e` | not reviewed |
| `src/premium-controls.css` | `56a09a452e81` | not reviewed |
| `src/premium-v8.css` | `b9db6f59e003` | not reviewed |
| `src/styles.css` | `6b978c678eef` | not reviewed |
| `src/ui/AmbientArtwork.tsx` | `73a18afa1d42` | not reviewed |
| `src/ui/ArtworkImage.tsx` | `dc4635082a01` | not reviewed |
| `src/ui/DesktopLibraryPanel.tsx` | `20a9e38471fd` | not reviewed |
| `src/ui/EqualizerPreferences.tsx` | `7139ae6cc25a` | not reviewed |
| `src/ui/ExploreMoodGrid.tsx` | `e8be19ce03a7` | not reviewed |
| `src/ui/FeaturedHero.tsx` | `82a53537099a` | not reviewed |
| `src/ui/GatewayDiagnostics.tsx` | `7310c351cebd` | not reviewed |
| `src/ui/HomeSections.tsx` | `27dae801e527` | not reviewed |
| `src/ui/InAppPlaybackRecovery.tsx` | `97414e7f8547` | not reviewed |
| `src/ui/ListenTogetherPanel.tsx` | `aab14a4c6941` | not reviewed |
| `src/ui/LoadingSkeleton.tsx` | `bfa58cca359b` | not reviewed |
| `src/ui/MobileSamples.tsx` | `525d2f2ddf60` | not reviewed |
| `src/ui/NetworkLibraryPanel.tsx` | `ee5f96c5b61a` | not reviewed |
| `src/ui/NetworkPreferences.tsx` | `e6ce27537dc0` | not reviewed |
| `src/ui/PlaybackAvailability.tsx` | `c8143f566a98` | not reviewed |
| `src/ui/PlaybackDiagnosticsPanel.tsx` | `bbcd131370d3` | not reviewed |
| `src/ui/PlaybackTimebar.css` | `16a74b231b17` | not reviewed |
| `src/ui/PlaybackTimebar.tsx` | `165f54b209e4` | not reviewed |
| `src/ui/PlayerPanel.tsx` | `472b11f07e6b` | not reviewed |
| `src/ui/PlaylistArtwork.tsx` | `0ea38fd2116d` | not reviewed |
| `src/ui/Recap.css` | `eff9d87ef131` | not reviewed |
| `src/ui/Recap.tsx` | `fd909c5eaa6e` | not reviewed |
| `src/ui/RecapParty.tsx` | `b4e512a15433` | not reviewed |
| `src/ui/SyncedLyrics.tsx` | `1dc05e892a79` | not reviewed |
| `src/ui/TrackActions.tsx` | `7913b5220f6a` | not reviewed |
| `src/ui/icons.ts` | `055d9b1d8015` | not reviewed |
| `src/ui/recapShare.ts` | `cb74bb217bdb` | not reviewed |
| `src/ui/useListenTogether.ts` | `13e793a87890` | not reviewed |
| `tests/brand-assets.test.mjs` | `cfb97a2e0698` | not reviewed |
| `tests/browser/adaptive-shell.spec.mjs` | `3f22dfface7a` | not reviewed |
| `tests/browser/approved-addon.spec.mjs` | `c3afd667476d` | not reviewed |
| `tests/browser/artwork-delivery.spec.mjs` | `e321f96e071f` | not reviewed |
| `tests/browser/backend-diagnostics.spec.mjs` | `a13289379c9b` | not reviewed |
| `tests/browser/cloud-account.spec.mjs` | `a23661dba716` | not reviewed |
| `tests/browser/data-saver.spec.mjs` | `e9d80afd4cc5` | not reviewed |
| `tests/browser/equalizer.spec.mjs` | `a88c055a90ee` | not reviewed |
| `tests/browser/federated-catalog.spec.mjs` | `475b2d3959d4` | not reviewed |
| `tests/browser/iframe-playback-contract.spec.mjs` | `f6af3411c2e5` | not reviewed |
| `tests/browser/listen-together.spec.mjs` | `b97cb1cb9b89` | not reviewed |
| `tests/browser/long-playlist.spec.mjs` | `dae818825406` | not reviewed |
| `tests/browser/network-playback.spec.mjs` | `bedf675ced2d` | not reviewed |
| `tests/browser/network-progressive.spec.mjs` | `ae73fffd8c80` | not reviewed |
| `tests/browser/offline-local.spec.mjs` | `9beb1d012d6c` | not reviewed |
| `tests/browser/offline-video.spec.mjs` | `1999d0bf1a52` | not reviewed |
| `tests/browser/open-catalog.spec.mjs` | `e5488ae93452` | not reviewed |
| `tests/browser/performance-search.spec.mjs` | `a8ada9aeeeaa` | not reviewed |
| `tests/browser/playback-diagnostics.spec.mjs` | `504400fba2a9` | not reviewed |
| `tests/browser/playback-resume.spec.mjs` | `15830838eb79` | not reviewed |
| `tests/browser/playback-speed.spec.mjs` | `b5c079788fee` | not reviewed |
| `tests/browser/premium-controls.spec.mjs` | `c447a457868e` | not reviewed |
| `tests/browser/publisher-catalog.spec.mjs` | `461fcd4126e8` | not reviewed |
| `tests/browser/recap.spec.mjs` | `676abdfd0cce` | not reviewed |
| `tests/browser/rich-lyrics.spec.mjs` | `8a306c1c9ff0` | not reviewed |
| `tests/capacity_drill.py` | `2619a2d8beb0` | not reviewed |
| `tests/fixtures/moving-pattern.mp4` | `d8fb591c95e6` | not reviewed |
| `tests/fixtures/moving-pattern.webm` | `5c5d31dccac8` | not reviewed |
| `tests/network-media-range.test.mjs` | `e2f1d428ed2d` | not reviewed |
| `tests/test_account_quota.py` | `569ed6e0e64a` | not reviewed |
| `tests/test_addon_registry.py` | `060325f5a1f6` | not reviewed |
| `tests/test_approved_addon.py` | `306be9e26b3c` | not reviewed |
| `tests/test_auth_browser_setup.py` | `d73105b8d23b` | not reviewed |
| `tests/test_auth_config.py` | `2f0b2ad7b1ce` | not reviewed |
| `tests/test_auth_probe.py` | `21566981a26d` | not reviewed |
| `tests/test_catalog_audio.py` | `30a4811976fa` | not reviewed |
| `tests/test_catalog_pages.py` | `f3d7f398ec67` | not reviewed |
| `tests/test_catalog_status.py` | `49116aa755f2` | not reviewed |
| `tests/test_circuit_breaker.py` | `5dfb305b1680` | not reviewed |
| `tests/test_convx_webdav_fixture.py` | `e606908cf0d0` | not reviewed |
| `tests/test_discovery_jobs.py` | `1d7eb0945b30` | not reviewed |
| `tests/test_embed_restrictions.py` | `ef0abc4b4c38` | not reviewed |
| `tests/test_gateway_metrics.py` | `7e705178d37b` | not reviewed |
| `tests/test_gateway_operations.py` | `2dbc075487a3` | not reviewed |
| `tests/test_gateway_overload.py` | `01a4c128fa3c` | not reviewed |
| `tests/test_gateway_readiness.py` | `5dc5f4937d0f` | not reviewed |
| `tests/test_native_guest.py` | `21aab7f30cc0` | not reviewed |
| `tests/test_open_audio.py` | `57ec68e7b9b7` | not reviewed |
| `tests/test_open_catalog.py` | `cacf8ca4d53b` | not reviewed |
| `tests/test_protected_quota_smoke.py` | `b47cd80853fa` | not reviewed |
| `tests/test_provider_ops.py` | `bd7f5cb15596` | not reviewed |
| `tests/test_provider_outage_isolation.py` | `7e635bfcb68e` | not reviewed |
| `tests/test_provider_router.py` | `c2fbcc28d736` | not reviewed |
| `tests/test_public_cache.py` | `50ede7895e4b` | not reviewed |
| `tests/test_public_page_optimizer.py` | `138535b58b4b` | not reviewed |
| `tests/test_public_session_boundary.py` | `095fa6739092` | not reviewed |
| `tests/test_publisher_catalog.py` | `71b784324a64` | not reviewed |
| `tests/test_shared_calls.py` | `86a354f01a75` | not reviewed |
| `tests/test_shared_quota.py` | `e8b8a8eef40c` | not reviewed |
| `tests/test_source.py` | `907a780853bc` | not reviewed |
| `tests/test_source_expiry.py` | `bff3cf1451ab` | not reviewed |
| `tests/test_spine_runtime.py` | `556538896786` | not reviewed |
| `tests/test_ytmusic_song_discovery.py` | `7af5a5bb5832` | not reviewed |
| `tools/third_party/convx/README.md` | `e5a2e3fc554d` | not reviewed |
| `tsconfig.json` | `6174ca24d6d7` | not reviewed |
| `vite.config.ts` | `906ca92a09c3` | not reviewed |

## Upstream inventory

4196 files under `upstream/` are not yet individually reviewed in this batch. They remain in the pinned Git tree; no assumption is made that importing them activates their functionality. Every imported production dependency and adapted module needs a provenance and integration check.
