# Main reconciliation

Main changes through dd2cf5929e2157fd967bb904a660e54c6c857ddb are reconciled into the Convx replacement.

- PR #131: retain the Trivy filesystem/dependency/secret scan and CodeQL SARIF v4 upload verbatim. New source must pass this gate.
- PR #193: retain the intentional deletion of the retired React HomeSections and its old browser test suite. Do not reintroduce the old shell. The native replacement must separately demonstrate unique playlist artwork when distinct artwork is available and correct pagination/navigation; these regressions are not automatically carried forward by the merge.
- PR #190: separate legacy playlist portability repair remains pending fresh CI; new clients need their own portability acceptance.

This reconciliation is not a release sign-off.
