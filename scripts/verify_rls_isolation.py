#!/usr/bin/env python3
"""Verify owner-only RLS: User A must not see or mutate User B data.

Requires a live staging Supabase project with the metadata-only schema applied.
Credentials must come from the environment — never commit them.

Required env:
  BREEZZE_SUPABASE_URL
  BREEZZE_SUPABASE_ANON_KEY
  BREEZZE_TEST_USER_A_EMAIL
  BREEZZE_TEST_USER_A_PASSWORD
  BREEZZE_TEST_USER_B_EMAIL
  BREEZZE_TEST_USER_B_PASSWORD

Optional:
  BREEZZE_SUPABASE_SERVICE_ROLE_KEY  (only for cleanup; never ship to clients)

Exit codes:
  0 = isolation verified
  1 = isolation failed or misconfiguration
  2 = dependencies / network unavailable
"""
from __future__ import annotations

import os
import sys
import uuid


def require_env(*keys: str) -> dict[str, str]:
    missing = [k for k in keys if not os.getenv(k, "").strip()]
    if missing:
        print("Missing required env:", ", ".join(missing), file=sys.stderr)
        print("See scripts/verify_rls_isolation.py docstring.", file=sys.stderr)
        sys.exit(1)
    return {k: os.environ[k].strip() for k in keys}


def main() -> int:
    try:
        from supabase import create_client
    except ImportError:
        print("Install supabase-py: pip install supabase", file=sys.stderr)
        return 2

    env = require_env(
        "BREEZZE_SUPABASE_URL",
        "BREEZZE_SUPABASE_ANON_KEY",
        "BREEZZE_TEST_USER_A_EMAIL",
        "BREEZZE_TEST_USER_A_PASSWORD",
        "BREEZZE_TEST_USER_B_EMAIL",
        "BREEZZE_TEST_USER_B_PASSWORD",
    )

    url = env["BREEZZE_SUPABASE_URL"]
    anon = env["BREEZZE_SUPABASE_ANON_KEY"]

    def sign_in(email: str, password: str):
        client = create_client(url, anon)
        result = client.auth.sign_in_with_password({"email": email, "password": password})
        if result.user is None or result.session is None:
            raise RuntimeError(f"Sign-in failed for {email}")
        return client, result.user.id

    print("Signing in test users…")
    client_a, uid_a = sign_in(env["BREEZZE_TEST_USER_A_EMAIL"], env["BREEZZE_TEST_USER_A_PASSWORD"])
    client_b, uid_b = sign_in(env["BREEZZE_TEST_USER_B_EMAIL"], env["BREEZZE_TEST_USER_B_PASSWORD"])
    if uid_a == uid_b:
        print("User A and User B resolved to the same id — use two distinct accounts.", file=sys.stderr)
        return 1

    marker = f"rls-probe-{uuid.uuid4().hex[:12]}"
    item_id = "dQw4w9WgXcQ"  # valid 11-char provider id shape only

    # User A writes a favorite
    print("User A inserts owned favorite…")
    ins = client_a.table("breezze_favorites").upsert({
        "user_id": uid_a,
        "provider": "ytmusicapi",
        "provider_item_id": item_id,
        "title": marker,
        "artist": "RLS probe",
        "media_kind": "track",
    }).execute()
    if not ins.data:
        print("User A insert returned no data — check schema/policies.", file=sys.stderr)
        return 1

    # User A can read own row
    own = client_a.table("breezze_favorites").select("title").eq("title", marker).execute()
    if not own.data:
        print("User A cannot read own row.", file=sys.stderr)
        return 1

    # User B must NOT see User A's row
    leak = client_b.table("breezze_favorites").select("title,user_id").eq("title", marker).execute()
    if leak.data:
        print("ISOLATION FAILURE: User B can read User A favorite.", file=sys.stderr)
        print(leak.data, file=sys.stderr)
        return 1

    # User B must NOT update User A's row (attempt with wrong user_id should fail policy)
    try:
        upd = client_b.table("breezze_favorites").update({"artist": "hijack"}).eq("title", marker).execute()
        if upd.data:
            print("ISOLATION FAILURE: User B updated User A favorite.", file=sys.stderr)
            return 1
    except Exception:
        pass  # expected under strict RLS

    # Anon key must not read authenticated tables
    anon_client = create_client(url, anon)
    try:
        anon_client.auth.sign_out()
    except Exception:
        pass
    anon_read = anon_client.table("breezze_favorites").select("title").eq("title", marker).execute()
    if anon_read.data:
        print("ISOLATION FAILURE: anon key can read favorites.", file=sys.stderr)
        return 1

    # Cleanup as User A
    client_a.table("breezze_favorites").delete().eq("title", marker).execute()

    print("RLS isolation verified: User B cannot read/mutate User A data; anon denied.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except SystemExit:
        raise
    except Exception as exc:
        print(f"Verification error: {type(exc).__name__}", file=sys.stderr)
        raise SystemExit(2) from None
