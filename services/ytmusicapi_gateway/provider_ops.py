"""Operator-only provider checks. Never expose secrets or mount as HTTP routes."""
import argparse
import json
import os
import re
import sys
from uuid import uuid4
import requests

REQUIRED = {
    "resend": ("RESEND_API_KEY", "BREEZZE_EMAIL_FROM", "BREEZZE_TEST_EMAIL"),
    "clerk": ("CLERK_SECRET_KEY",),
    "posthog": ("POSTHOG_PROJECT_TOKEN", "POSTHOG_HOST"),
    "sentry": ("SENTRY_DSN",),
    "upstash": ("UPSTASH_REDIS_URL",),
    "pinecone": ("PINECONE_API_KEY", "PINECONE_INDEX"),
}

def request(method, url, *, headers=None, payload=None):
    with requests.request(method, url, headers=headers, json=payload,
                          timeout=(3, 8), allow_redirects=False, stream=True) as response:
        if not 200 <= response.status_code < 300:
            raise RuntimeError("provider_http_" + str(response.status_code))
        data = bytearray()
        for chunk in response.iter_content(8192):
            data.extend(chunk)
            if len(data) > 262144:
                raise RuntimeError("response_too_large")
        return json.loads(data) if data else {}

def probe(name, env, *, send=False, run_id=None):
    missing = [key for key in REQUIRED[name] if not env.get(key, "").strip()]
    if missing:
        return {"status": "missing_configuration", "missing": missing}
    if name in ("resend", "posthog", "sentry") and not send:
        return {"status": "configured_not_verified", "requires": "--send"}
    try:
        if name == "resend":
            result = request("POST", "https://api.resend.com/emails",
                headers={"Authorization": "Bearer " + env["RESEND_API_KEY"],
                         "Idempotency-Key": "breezze-smoke-" + run_id},
                payload={"from": env["BREEZZE_EMAIL_FROM"], "to": [env["BREEZZE_TEST_EMAIL"]],
                         "subject": "Breezze delivery verification",
                         "text": "Controlled Breezze operational email test."})
            if not result.get("id"):
                raise RuntimeError("missing_receipt")
            return {"status": "accepted_not_delivery_verified", "receipt": result["id"]}
        if name == "clerk":
            request("GET", "https://api.clerk.com/v1/instance",
                    headers={"Authorization": "Bearer " + env["CLERK_SECRET_KEY"]})
            return {"status": "api_reachable_not_auth_migrated"}
        if name == "posthog":
            host = env["POSTHOG_HOST"].rstrip("/")
            if host not in ("https://us.i.posthog.com", "https://eu.i.posthog.com"):
                raise ValueError("unsupported_host")
            request("POST", host + "/i/v0/e/", payload={"api_key": env["POSTHOG_PROJECT_TOKEN"],
                "event": "breezze_integration_smoke", "properties": {
                    "distinct_id": "breezze-synthetic", "$process_person_profile": False,
                    "run_id": run_id}})
            return {"status": "accepted_not_dashboard_verified"}
        if name == "sentry":
            from .sentry_optional import init_sentry, capture_gateway_error
            if not init_sentry():
                raise RuntimeError("sdk_not_initialized")
            import sentry_sdk
            event_id = capture_gateway_error(RuntimeError("Breezze controlled smoke"))
            if not isinstance(event_id, str) or not re.fullmatch(r"[0-9a-f]{32}", event_id):
                raise RuntimeError("missing_event_id")
            sentry_sdk.flush(timeout=5)
            return {"status": "submitted_not_receipt_verified", "event_id": event_id}
        if name == "upstash":
            from redis import Redis
            from urllib.parse import urlsplit
            parsed = urlsplit(env["UPSTASH_REDIS_URL"])
            if parsed.scheme != "rediss" or not parsed.hostname or not parsed.hostname.endswith(".upstash.io"):
                raise ValueError("invalid_tls_endpoint")
            client = Redis.from_url(env["UPSTASH_REDIS_URL"], socket_timeout=3,
                                    socket_connect_timeout=3, ssl_cert_reqs="required")
            try:
                if not client.ping():
                    raise RuntimeError("ping_failed")
            finally:
                client.close()
            return {"status": "reachable_not_quota_migrated"}
        if name == "pinecone":
            index = env["PINECONE_INDEX"]
            if not re.fullmatch(r"[a-z0-9-]{1,45}", index):
                raise ValueError("invalid_index")
            result = request("GET", "https://api.pinecone.io/indexes/" + index,
                headers={"Api-Key": env["PINECONE_API_KEY"], "X-Pinecone-Api-Version": "2025-10"})
            return {"status": "index_ready" if result.get("status", {}).get("ready") is True
                    else "index_not_ready"}
    except Exception:
        # SDK and HTTP exceptions may contain secrets, URLs and email addresses.
        return {"status": "probe_failed"}
    raise ValueError("unknown provider")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("provider", choices=sorted(REQUIRED))
    parser.add_argument("--send", action="store_true", help="Permit controlled outbound test event/email")
    parser.add_argument("--run-id", default=None)
    args = parser.parse_args()
    run_id = args.run_id or str(uuid4())
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", run_id):
        parser.error("invalid run identifier")
    result = probe(args.provider, os.environ, send=args.send, run_id=run_id)
    print(json.dumps({"provider": args.provider, **result}))
    return 1 if result["status"] in ("missing_configuration", "probe_failed", "index_not_ready",
                                      "configured_not_verified") else 0

if __name__ == "__main__":
    sys.exit(main())
