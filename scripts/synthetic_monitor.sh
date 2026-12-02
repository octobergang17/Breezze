#!/usr/bin/env bash
# Synthetic checks for the Breezze public metadata gateway.
# Intended for cron, GitHub scheduled workflows, or an external monitor runner.
#
# Usage:
#   BASE_URL=http://127.0.0.1:8765 ./scripts/synthetic_monitor.sh
#   BASE_URL=https://staging.example.com ./scripts/synthetic_monitor.sh
#
# Exit 0 = all checks passed; non-zero = failure (suitable for alerting).

set -euo pipefail

BASE_URL="${BASE_URL:-http://127.0.0.1:8765}"
TIMEOUT="${TIMEOUT:-5}"
FAIL=0

check() {
  local name="$1"
  local path="$2"
  local expect_code="$3"
  local expect_body_regex="${4:-}"

  local url="${BASE_URL}${path}"
  local tmp
  tmp="$(mktemp)"
  local code
  code="$(curl -sS -o "$tmp" -w "%{http_code}" --max-time "$TIMEOUT" "$url" || echo "000")"

  if [[ "$code" != "$expect_code" ]]; then
    echo "FAIL $name: expected HTTP $expect_code, got $code ($url)" >&2
    FAIL=1
  elif [[ -n "$expect_body_regex" ]] && ! grep -Eq "$expect_body_regex" "$tmp"; then
    echo "FAIL $name: body did not match /$expect_body_regex/ ($url)" >&2
    FAIL=1
  else
    echo "OK   $name ($code)"
  fi
  rm -f "$tmp"
}

echo "Synthetic monitor against ${BASE_URL}"
check "health"  "/health"  "200" '"ok"[[:space:]]*:[[:space:]]*true'
check "ready"   "/ready"   "200" '"ready"[[:space:]]*:[[:space:]]*true'
check "metrics" "/metrics" "200" 'requestsTotal'

# Non-GET must be rejected by application firewall
code="$(curl -sS -o /dev/null -w "%{http_code}" --max-time "$TIMEOUT" -X POST "${BASE_URL}/v1/home" || echo "000")"
if [[ "$code" == "405" ]]; then
  echo "OK   method firewall (POST -> 405)"
else
  echo "FAIL method firewall: expected 405, got $code" >&2
  FAIL=1
fi

if [[ "$FAIL" -ne 0 ]]; then
  echo "Synthetic monitor FAILED" >&2
  exit 1
fi
echo "Synthetic monitor PASSED"
exit 0
