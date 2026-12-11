# Breezze source ownership and replacement acceptance

Convx provides the application foundation. BitChord provides complementary settings and persistence code, engines, authorized provider integrations, and features missing in Convx. Keep Breezze's neutral OLED defaults and Home artwork ambience. Use the [official Breezze kit](../../public/brand) for product logos, wordmarks, launcher icons, and banners. Preserve upstream licenses, notices and attribution. Do not enable upstream release, signing or notification automation.

Pinned baseline: 1411cd2d65d9a6e8330819b7ae16863bfe7ee147. Audit at dcaab859899d6f07fb97db2187a4349b997467bc: all 2,523 Convx snapshot files are represented (2,435 identical, 88 adapted); all 1,672 BitChord files are represented (1,659 identical, 13 adapted). Convx .github files are archived under upstream/convx-original-github. Counts measure Git blobs, not working product functionality. The CI audit reports modified paths and fails on missing paths, mismatched active BitChord model copies or return of legacy root application entrypoints.

Runtime completion requires explicit linkage and tests for:
- Convx Android UI, navigation, settings surfaces, artwork, account, catalog, playback, lyrics, library, offline and network media.
- BitChord settings persistence, complete settings hierarchy, playback-aware analysis scheduling, audio processing, provider adapters, integration/account settings and corresponding native consumers. The three linked models are not complete settings parity.
- Convx KMP iOS and macOS/Windows/Linux hosts, native playback and video, browser fallback where Convx has no equivalent. Compile and runtime/device proof are separate.
- One authoritative implementation per active capability, with source snapshots retained for provenance and necessary fallback code; remove legacy runtime only after replacement acceptance. No unapproved provider access or distribution rights are implied by source availability.
- User-authorized audio/video and offline media with actual free device/browser storage, not a fixed application quota.
- Production migration, monitoring, deployment and capacity acceptance remain independent release gates.

PR #199 merged the verified BitChord web subtree and browser acceptance workflow into main at 1333bfa4eb511de3eaed2d8a3588dfd63252fc62. All 19 changed files matched the replacement branch at dcaab859899d6f07fb97db2187a4349b997467bc byte-for-byte. Reconciliation preserves these files and main history without restoring the retired root implementation.

The active shared playback domain now also contains BitChord's byte-identical `PlayerEnums.kt` (blob e34473e5c82d4e5d40a1509519890b7752f1c7b3). The original AudioQuality enum drives a persisted catalog bitrate ceiling and desktop selection; the lowest rung enforces 64 kbps. This is an incremental settings integration, not complete quality parity: separate metered/unmetered and download settings, upstream provider permission rules, player theme and last-player-screen consumers still require integration. No additional service is enabled solely because it appears in upstream metadata. Tests cover persistence on database reopen and catalog bitrate ceiling; these must pass on the actual replacement head.

The active Android, shared native and web clients bundle DM Sans with the SIL
Open Font License. Web typography uses same-origin assets cached for offline
use. The source inventory records the retired SF Pro, Chillax, and proprietary
Google Sans Flex assets. Android maps the saved `google_sans` preference to
its licensed Sans Flex setting. Artist titles shown as text can use DM Sans
through the existing display font preference. BitChord's donor Android and
Wear OS projects contain their original fonts and require a separate
license review before any distribution of their builds.
