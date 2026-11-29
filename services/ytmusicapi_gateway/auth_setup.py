"""Interactive ytmusicapi OAuth setup for a developer-controlled computer.

Google's account sign-in and consent happen on Google's own website.
Run only in a PRIVATE terminal. Never output tokens or commit oauth.json.
"""
from __future__ import annotations

import os
import stat
from pathlib import Path

from .auth_config import CLIENT_ID_ENV, CLIENT_SECRET_ENV, FILE_ENV, default_token_path


def main() -> None:
    from ytmusicapi import setup_oauth

    client_id = os.environ.get(CLIENT_ID_ENV, "").strip()
    client_secret = os.environ.get(CLIENT_SECRET_ENV, "").strip()
    if not client_id or not client_secret:
        raise SystemExit("Create a Google OAuth TV-device client, then set both Breezze OAuth client environment variables privately.")
    path = Path(os.environ.get(FILE_ENV) or default_token_path()).expanduser()
    if path.is_symlink() or path.exists():
        raise SystemExit("An OAuth session file already exists. Refusing to overwrite it.")
    parent = path.parent
    parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    if os.name != "nt" and stat.S_IMODE(parent.stat().st_mode) & 0o077:
        raise SystemExit("OAuth session directory must be private (chmod 700).")
    old_umask = os.umask(0o077)
    try:
        # ytmusicapi's device-code prompt shows the URL/code in the private
        # terminal. Only the user enters that code on Google's consent page.
        setup_oauth(client_id=client_id, client_secret=client_secret,
                    filepath=str(path), open_browser=False)
        if os.name != "nt":
            path.chmod(0o600)
    finally:
        os.umask(old_umask)
    print("Breezze private ytmusicapi OAuth session initialized. Keep this file private.")


if __name__ == "__main__":
    main()
