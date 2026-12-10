#!/usr/bin/env bash
set -o pipefail

log=$(mktemp "${TMPDIR:-/tmp}/breezze-gradle.XXXXXX") || exit 1
trap 'unlink "$log"' EXIT

if bash gradlew "$@" 2>&1 | tee "$log"; then
    exit 0
else
    status=$?
fi

# Some fresh runners fail to fetch this published plugin before running any tests.
if ! grep -Fq "could not resolve plugin artifact 'org.jetbrains.compose:compose-gradle-plugin:" "$log"; then
    exit "$status"
fi

echo "Retrying once after the Compose Gradle plugin could not be resolved."
sleep 5
exec_status=0
bash gradlew "$@" || exec_status=$?
exit "$exec_status"
