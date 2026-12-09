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

## Second implementation slice

The first source acceptance run passed BitChord Go backend tests. Android and shared desktop jobs stopped at SDK installation (API 37 was absent from the stable channel); BitChord web stopped at Corepack's version mismatch. CI now explicitly requests SDK channel 3 and pnpm 12.11.2, prepares a local debug keystore, and runs BitChord web tests and a compilation-only build with a loopback party URL. No real party service is implied. The fallback web HTML, favicon and dark theme are rebranded and its hard-coded upstream site redirect is removed. This is not the final Convx web layout or a unified settings engine. All source acceptance remains required before replacing legacy production paths.

## Third implementation slice

BitChord web typecheck, tests and build plus Go backend tests passed in run 48307917506. Both Convx jobs still failed to install API 37 even using channel 3. A disposable CI checkout now prefers API 37 but can exercise API 36 compatibility; release Gradle files retain API 37 and a fallback pass is not release acceptance. Breezze's original mark now renders in the imported web navigation using React SVG without raw HTML, with Breezze names on both responsive navigation shells and a Breezze release link. The upstream extension and provider integration are not rebranded or release-approved by this change.

## Fourth implementation slice

The imported web fallback's aggregate listener-count telemetry is now opt-in and has a real persisted settings control. Cleanup invalidates in-flight heartbeats so an unmounted or hidden session cannot restart its timer. Regression tests cover no network access without consent and late heartbeat cancellation. Existing compatibility-only SDK fallback is retained; native acceptance remains separate.

## Fifth implementation slice

Run 48308892588 passed BitChord web/backend jobs and shared desktop compilation, but `:shared:desktopTest` reported NO-SOURCE. The Android build reached AAR metadata checking and failed because 15 dependencies require API 37. Do not disable dependency metadata validation or claim API 36 is a release build. Added real domain/design desktop tests with an executed-test report gate, Breezze palette regressions, iOS simulator framework linkage and desktop fallback source checks across Windows/macOS/Linux. These checks are not installers, physical device acceptance, or proof of unified playback.

## Sixth implementation slice

Run 48309999148 passed BitChord desktop source checks on all three OSes, as well as BitChord web/backend. Real design-system tests exposed the old default-red assertion; it now explicitly checks both Breezze monochrome accents and their contrasting foregrounds, retaining all platform metric and contrast checks. The Electron fallback's window, tray and installer identity are rebranded without changing internal IPC protocol identifiers or upstream copyright. CI generates Breezze desktop icons from the original SVG and bundles main/preload/renderer on all three systems. This does not package or distribute the app, migrate previous desktop data, or approve upstream provider credentials. Existing legacy release paths are unchanged.

## Seventh implementation slice

BitChord desktop bundles passed across Windows/macOS/Linux in run 48310847962; these are not installers. Ported the BitChord Android sleep timer's five-minute duration selection and twelve-hour maximum into Convx common playback code, using it in the existing Convx dialog. Added exhaustive duration round-trip and invalid-input tests. The BitChord web fallback now uses the same twelve-hour cap and handles nonfinite durations and unavailable local storage. This is a real shared playback-policy integration, not a claim of complete settings or engine unification. Android runtime acceptance still requires its platform build and device checks.

## Eighth implementation slice

Ported BitChord's unmetered download preference to Convx's existing Downloads settings group and Media3 DownloadManager. The default protects metered connections, including metered Wi-Fi; enabling cellular downloads remains the user's choice. Initial requirements are set before the persisted preference loads, and live changes are delivered on the manager's application looper. This affects manager-controlled media downloads, not all artwork/cache/background traffic. Added native unit tests for both requirement masks. Android build/device acceptance and network-transition verification are still required.

## Ninth implementation slice

Imported BitChord's original shared JVM TrackMatcher source with a minimal metadata DTO and namespace adaptation into Convx's Android/desktop playback module. A conservative automatic-substitution facade checks shared artist, parsed title/version identity and a five-second duration tolerance, and is wired into both existing Convx Tidal and JioSaavn match checks instead of loose substring matching. Missing duration or uncorroborated identity is a source miss, not authorization to play a different recording. Regression tests cover accents, packaging, alternate versions, wrong artist and missing or divergent duration. This is a matcher integration, not provider authorization, live commercial playback proof, or the iOS matching implementation; Android acceptance remains SDK-blocked.
