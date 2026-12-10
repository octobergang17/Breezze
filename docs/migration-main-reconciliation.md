# Main reconciliation

Main changes through 1411cd2d65d9a6e8330819b7ae16863bfe7ee147 are accounted for on the Convx replacement branch.

- PR #131: retain Trivy filesystem/dependency/secret scanning and SARIF upload.
- PR #193: retain intentional deletion of retired React HomeSections. Unique playlist artwork, pagination and navigation still require replacement-client acceptance.
- PR #190: main now contains the legacy playlist portability implementation. Port its bounded metadata-only JSPF/CSV format and provider-qualified ID validation to the existing shared Kotlin library domain. The new codec has common tests for round trips, invalid IDs, duplicates, limits and spreadsheet formula protection. This is not a completed UI or database import: each client must wire file selection, catalog identity matching and atomic profile-scoped persistence before claiming feature parity.
- Recent legacy React dependency and workflow changes remain in main history. They are not copied into the replacement Gradle runtime; release/deployment checks must be replaced with equivalent verified platform gates.

This is a migration reconciliation, not a release sign-off. Do not merge into main until platform, feature and production acceptance requirements are satisfied.
