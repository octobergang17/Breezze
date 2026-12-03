"""Run one bounded account-quota smoke against Breezze's protected preview."""
import json
import os
import re
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

import requests


ORIGIN = "https://breezze-protected-preview-production.up.railway.app"
# The gateway applies both quotas before returning its local 404 for this
# unregistered route. This does not request music from a provider.
ROUTE = "/api/v1/quota-acceptance-fixture"
BURST = 16
WORKERS = 4


def probe(password, token=None):
    headers = {"X-Breezze-Session": token} if token else {}
    with requests.Session() as client:
        # Do not send preview credentials to an environment-configured proxy
        # or to a redirect. Do not load credentials from .netrc.
        client.trust_env = False
        with client.get(ORIGIN + ROUTE, headers=headers, auth=("breezze", password),
                        timeout=(3, 5), allow_redirects=False, stream=True) as response:
            request_id = response.headers.get("X-Request-ID", "")
            if not re.fullmatch(r"[0-9a-f]{32}", request_id):
                request_id = None
            if request_id and response.status_code in (401, 404, 429):
                data = bytearray()
                for chunk in response.iter_content(512):
                    data.extend(chunk)
                    if len(data) > 1024:
                        return ("unexpected", request_id)
                expected = {
                    (401, "Sign in to continue."): "account_required",
                    (404, "Not found"): "allowed",
                    (429, "Account request limit reached. Retry shortly."): "account_limited",
                    (429, "Gateway request limit reached. Retry shortly."): "gateway_limited",
                }
                try:
                    error = json.loads(data).get("error")
                except (ValueError, AttributeError):
                    return ("unexpected", request_id)
                if isinstance(error, str):
                    return (expected.get((response.status_code, error), "unexpected"), request_id)
            return ("unexpected", request_id)


def run(password, account_a_token, account_b_token, *, request=probe):
    if request(password)[0] != "account_required":
        return {"status": "blocked_at_account_gate"}
    # Check the second designated fixture before the burst, so unrelated
    # auth/preview problems don't consume the first fixture's quota.
    if request(password, account_b_token)[0] != "allowed":
        return {"status": "second_fixture_not_allowed"}
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        observations = list(pool.map(lambda _: request(password, account_a_token), range(BURST)))
    second, second_id = request(password, account_b_token)
    counts = Counter(state for state, _ in observations)
    quota_ok = (counts["allowed"] > 0 and counts["account_limited"] > 0
                and counts["allowed"] + counts["account_limited"] == BURST
                and second == "allowed")
    return {
        "status": "account_quota_observed_replica_correlation_required" if quota_ok else "inconclusive",
        "first_fixture": dict(counts),
        "second_fixture_after_burst": second,
        "request_ids": [{"outcome": state, "id": rid} for state, rid in observations if rid]
                       + ([{"outcome": "second_" + second, "id": second_id}] if second_id else []),
    }


def main():
    keys = ("BREEZZE_STAGING_PASSWORD", "BREEZZE_SMOKE_SESSION_A", "BREEZZE_SMOKE_SESSION_B")
    password, token_a, token_b = (os.getenv(key, "").strip() for key in keys)
    missing = [key for key, value in zip(keys, (password, token_a, token_b)) if not value]
    if missing or token_a == token_b:
        print(json.dumps({"status": "two_designated_test_accounts_required", "missing": missing}))
        return 1
    try:
        result = run(password, token_a, token_b)
    except (requests.RequestException, ValueError):
        # Never print an exception that might contain a URL or credential.
        result = {"status": "preview_request_failed"}
    print(json.dumps(result))
    return int(result["status"] != "account_quota_observed_replica_correlation_required")


if __name__ == "__main__":
    sys.exit(main())
