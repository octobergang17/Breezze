"""Create a PRIVATE ytmusicapi browser session on a developer computer.

Headers copied from a logged-in music.youtube.com browser are sensitive.
Never paste them into chat, issues, app logs or the Breezze frontend.
"""
from __future__ import annotations

import os
import stat
from pathlib import Path

from .auth_config import BROWSER_FILE_ENV, default_browser_path


def main() -> None:
    from ytmusicapi import setup

    path = Path(os.environ.get(BROWSER_FILE_ENV) or default_browser_path()).expanduser()
    if path.is_symlink() or path.exists():
        raise SystemExit("Browser authentication file already exists; refusing to overwrite it.")
    parent = path.parent
    parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    if os.name != "nt" and stat.S_IMODE(parent.stat().st_mode) & 0o077:
        raise SystemExit("Browser session directory must be private (chmod 700).")
    old_umask = os.umask(0o077)
    try:
        # The library prompts privately for headers from music.youtube.com.
        # Do NOT send those headers to ChatGPT or a public service.
        try:
            setup(filepath=str(path))
            if not path.is_file():
                raise RuntimeError("No browser authentication file was produced")
            if os.name != "nt":
                path.chmod(0o600)
        except Exception:
            # A partial session must never be used after failed setup.
            if path.is_file() and not path.is_symlink():
                path.unlink()
            raise SystemExit("Browser session setup failed; check the private terminal instructions.") from None
    finally:
        os.umask(old_umask)
    print("Private ytmusicapi browser authentication saved. No credentials were printed.")


if __name__ == "__main__":
    main()
