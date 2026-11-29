"""Create a PRIVATE ytmusicapi browser session on a developer computer.

Headers copied from a logged-in music.youtube.com browser are sensitive.
Never paste them into chat, issues, app logs or the Breezze frontend.
"""
from __future__ import annotations

import os
import stat
from pathlib import Path

from .auth_config import BROWSER_FILE_ENV, default_browser_path


def describe_setup_failure(error: BaseException) -> str:
    """Return safe instructions without leaking provider tokens or raw headers."""
    if isinstance(error, KeyboardInterrupt):
        return "Setup cancelled. Re-run, paste complete headers, then press Ctrl+D on Linux."
    if type(error).__name__ == "YTMusicUserError":
        message = str(error).lower()
        if "missing" in message and "headers" in message:
            required = [
                key for key in ("cookie", "x-goog-authuser")
                if key in message
            ]
            if required:
                return (
                    "Missing required header name(s): " + ", ".join(required)
                    + ". In Chromium, copy all request headers of a successful POST /browse."
                )
        return "Request headers were rejected. Select a signed-in POST /browse (Status 200)."
    return (
        "Browser session setup failed. Copy the full Chromium POST /browse "
        "Request Headers and finish input with Ctrl+D on Linux."
    )


def main() -> None:
    from ytmusicapi import setup

    path = Path(os.environ.get(BROWSER_FILE_ENV) or default_browser_path()).expanduser()
    if path.is_symlink() or path.exists():
        raise SystemExit("Browser authentication file already exists; refusing to overwrite it.")
    parent = path.parent
    parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    if os.name != "nt" and stat.S_IMODE(parent.stat().st_mode) & 0o077:
        raise SystemExit("Browser session directory must be private (chmod 700).")
    print("When prompted, paste private POST /browse Request Headers.")
    print("On Linux/macOS press Enter once after pasting, then Ctrl+D (NOT Enter twice).")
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
        except (Exception, KeyboardInterrupt) as error:
            # A partial session must never be used after failed setup.
            if path.is_file() and not path.is_symlink():
                path.unlink()
            raise SystemExit(describe_setup_failure(error)) from None
    finally:
        os.umask(old_umask)
    print("Private ytmusicapi browser authentication saved. No credentials were printed.")


if __name__ == "__main__":
    main()
