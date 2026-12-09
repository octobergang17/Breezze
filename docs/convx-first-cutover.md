# Breezze Convx-first migration

This replaces the prior reference-only direction. Convx is the primary UI, layout, navigation, playback and catalog implementation; BitChord is the settings/backend and missing-feature fallback. Use the checked-in source trees, not another application's public service or identity. Retain the GPL notices and the Breezze brand assets. Do not use upstream credentials or bypass access controls.

## First implementation slice

- Convx Android build/test scripts now directly target the imported Gradle application. The default launcher label and application ID use Breezze; the adaptive icon uses the existing Breezze mark. Shared design tokens retain Convx sizing, glass and motion, but set a black base and neutral default accents. Android package namespaces stay intact for source compatibility.
- Existing Home artwork background logic remains untouched until its ambient tint is verified visually.
- Kotlin Multiplatform desktop tests, BitChord web settings typecheck and BitChord Go backend tests have explicit entry points. These are not proof that the two runtimes have been unified.

## Cutover gates

| Target | Required source path | Before deleting prior runtime |
| --- | --- | --- |
| Android | upstream/convx/app | Debug APK, full playback and video, settings parity, account isolation, storage migration |
| iOS | upstream/convx/clients/kmp/shared | Native host and AV playback/device tests |
| macOS, Windows, Linux | Convx shared desktop with BitChord web/desktop fallback where necessary | Host packaging and actual playback on supported systems |
| Web | Convx UI port with BitChord web settings and authorized provider adapters | Browser playback and video, UI parity, account and persistence tests |

Never delete the active legacy platform path until its replacement is proven, or change the production release pointer without review. Preserve user account/library data and infrastructure configs. A tracked snapshot or passing build alone does not prove full catalog access, licensing, playback or distribution support.
