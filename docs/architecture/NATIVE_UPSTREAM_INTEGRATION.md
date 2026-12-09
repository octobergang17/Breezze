# Native upstream integration — implementation boundary

The requested primary native implementation is Convx, rather than a recreation
of Convx in Breezze's React app. BitChord is the source for the settings hierarchy,
account/integration functionality and additional playback/provider modules.
Both complete GPL source snapshots remain preserved at their pinned revisions.

## First executable build candidate

Run `python3 scripts/prepare-convx-native.py /tmp/breezze-native` (choose a new
directory outside the checkout), then run the original Convx Gradle wrapper
from that directory. The Breezze upstream-native integration CI workflow runs
the original Android application assembly and unit tests with no release
credentials or deployment. It is a compile candidate, not the production app.

- Convx's original Android project, Compose screens, shared design system,
  resources, catalog, playback, provider and integration modules are the
  candidate's source tree. No attempt is made to reproduce their layouts in
  TypeScript.
- Breezze overlay: original mark path data, app ID/name, dark and OLED defaults,
  white accent, accent text contrast, launcher foreground and splash mark.
  The existing appearance settings remain operable. Additional brand
  references and contrast cases still require a screen-by-screen review.
- Original BitChord shared TrackAnalysisState.kt is transferred byte-for-byte,
  including SmartAnalysis and its other declarations. Convx's existing analysis
  state call sites resolve the two corresponding names through typealiases.
  The enum order differs: obvious ordinal use is rejected at preparation;
  native compile and behavior tests are still mandatory.
- No upstream credentials, signing material or service identity may be reused.
  Do not install or launch the candidate against third-party services until
  provider admission, app identity and outbound endpoint audits are complete.
  A software license is not a recording license.

## Remaining source integration gates

BitChord full SettingsSheet / web settings, account transitions, encrypted
persistence, integrations, provider registry, desktop and platform engines are
not yet wired to the Convx application. The primary Convx Android candidate is
not a verified desktop, web or iOS port. Convx's KMP modules and BitChord's
cross-platform source are retained, but each target needs an actual shared
build entry and cross-platform acceptance. No source may be marked complete
merely because it appears under upstream/. Keep the existing web deployment
until the replacement passes compatibility, migration and security gates.

No publishing or commercial playback is asserted by this change.
