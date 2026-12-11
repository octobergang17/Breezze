#!/usr/bin/env bash
set -o pipefail

log=$(mktemp "${TMPDIR:-/tmp}/breezze-gradle.XXXXXX") || exit 1
trap 'unlink "$log"' EXIT

if bash gradlew "$@" 2>&1 | tee "$log"; then
    exit 0
else
    status=$?
fi

# Fresh runners can fail to fetch these published plugins before running any tests.
if ! grep -Fq \
    -e "could not resolve plugin artifact 'org.jetbrains.compose:compose-gradle-plugin:" \
    -e "could not resolve plugin artifact 'org.gradle.toolchains.foojay-resolver-convention:" \
    "$log"; then
    exit "$status"
fi

echo "Retrying once after Gradle could not resolve a known plugin."
sleep 5
bash gradlew "$@"
