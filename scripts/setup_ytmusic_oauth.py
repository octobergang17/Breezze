"""One-time device authorization helper for the Breezze operator's LOCAL machine.

Requires separately created Google Cloud OAuth credentials of type
'TVs and Limited Input devices'. The user approves the code on Google's own
device authorization page. Do not run this on a public/shared server.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path


def main() -> int:
    client_id = os.environ.get("BREEZZE_YTMUSIC_CLIENT_ID", "").strip()
    client_secret = os.environ.get("BREEZZE_YTMUSIC_CLIENT_SECRET", "").strip()
    if not client_id or not client_secret:
        print("Missing private Breezze ytmusicapi client ID/secret environment variables.", file=sys.stderr)
        return 2

    default = Path.home() / ".config" / "breezze" / "ytmusic-oauth.json"
    path = Path(os.environ.get("BREEZZE_YTMUSIC_OAUTH_FILE", str(default))).expanduser()
    if not path.is_absolute():
        print("Choose an absolute private OAuth file path.", file=sys.stderr)
        return 2
    if path.is_symlink() or path.exists():
        print("OAuth token already exists or path is unsafe; refusing to overwrite.", file=sys.stderr)
        return 2
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    if os.name == "posix":
        path.parent.chmod(0o700)

    from ytmusicapi import setup_oauth

    # All token bytes stay on the operator's local machine, with owner-only
    # permissions. Only the user should visit and approve Google's prompt.
    old_umask = os.umask(0o077)
    try:
        setup_oauth(client_id=client_id, client_secret=client_secret, filepath=str(path))
    finally:
        os.umask(old_umask)
    if not path.is_file():
        print("Google did not provide an OAuth session; no token file exists.", file=sys.stderr)
        return 1
    if os.name == "posix":
        path.chmod(0o600)
    print("Private ytmusicapi OAuth session saved locally. Never upload it to GitHub.")
    print("Set BREEZZE_YTMUSIC_OAUTH_FILE to this absolute path for local gateway tests.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
