"""Optional, private ytmusicapi OAuth session for local Breezze development.

The public guest client remains the default. Never put OAuth credentials in
GitHub, a public Railway service, a shared backend, or frontend source.
"""
from __future__ import annotations

import json
import os
import stat
from collections.abc import Mapping
from pathlib import Path
from typing import Any

FILE_ENV = "BREEZZE_YTMUSIC_OAUTH_FILE"
CLIENT_ID_ENV = "BREEZZE_YTMUSIC_OAUTH_CLIENT_ID"
CLIENT_SECRET_ENV = "BREEZZE_YTMUSIC_OAUTH_CLIENT_SECRET"
BROWSER_FILE_ENV = "BREEZZE_YTMUSIC_BROWSER_FILE"


def default_token_path() -> Path:
    """Location outside source control, by default."""
    return Path.home() / ".config" / "breezze" / "ytmusic-oauth.json"


def default_browser_path() -> Path:
    """Private ytmusicapi browser session outside source control."""
    return Path.home() / ".config" / "breezze" / "ytmusic-browser.json"


def _private_session_file(raw_path: str) -> Path:
    if not raw_path.strip():
        raise ValueError("Authentication file path is empty")
    path = Path(raw_path).expanduser()
    if path.is_symlink():
        raise ValueError("Authentication session must not be a symlink")
    if not path.is_file():
        raise ValueError("Authentication session file is unavailable")
    if os.name != "nt" and stat.S_IMODE(path.stat().st_mode) & 0o077:
        raise ValueError("Authentication session file must be private (chmod 600)")
    return path.resolve()


def _private_oauth_file(raw_path: str) -> Path:
    return _private_session_file(raw_path)


def browser_configuration(environment: Mapping[str, str] | None = None) -> Path | None:
    """Use one private, cookie-backed ytmusicapi browser session when configured."""
    env = os.environ if environment is None else environment
    raw_path = env.get(BROWSER_FILE_ENV, "").strip()
    if not raw_path:
        return None
    path = _private_session_file(raw_path)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, ValueError):
        raise ValueError("Invalid browser authentication JSON") from None
    if not isinstance(data, dict) or not any(
        key.lower() == "cookie" and isinstance(value, str) and value.strip()
        for key, value in data.items() if isinstance(key, str)
    ):
        raise ValueError("Browser authentication JSON must contain a cookie header")
    return path


def oauth_configuration(environment: Mapping[str, str] | None = None) -> tuple[Path, str, str] | None:
    env = os.environ if environment is None else environment
    file_path = env.get(FILE_ENV, "").strip()
    client_id = env.get(CLIENT_ID_ENV, "").strip()
    client_secret = env.get(CLIENT_SECRET_ENV, "").strip()
    if not any((file_path, client_id, client_secret)):
        return None
    if not all((file_path, client_id, client_secret)):
        raise ValueError("Incomplete Breezze ytmusicapi OAuth settings; provide file, client ID and client secret")
    return _private_oauth_file(file_path), client_id, client_secret


def make_ytmusic_client(
    environment: Mapping[str, str] | None = None,
    *,
    yt_factory: Any = None,
    oauth_factory: Any = None,
) -> Any:
    """Construct ytmusicapi client. Fail closed on malformed auth config."""
    # Lazy imports: tests can run without installing or exposing credentials.
    if yt_factory is None:
        from ytmusicapi import YTMusic
        yt_factory = YTMusic
    env = os.environ if environment is None else environment
    browser_requested = bool(env.get(BROWSER_FILE_ENV, "").strip())
    oauth_requested = any(env.get(key, "").strip() for key in (
        FILE_ENV, CLIENT_ID_ENV, CLIENT_SECRET_ENV
    ))
    if browser_requested and oauth_requested:
        raise ValueError("Configure either private browser authentication or OAuth, not both")
    browser_path = browser_configuration(env)
    if browser_path is not None:
        return yt_factory(str(browser_path))
    config = oauth_configuration(env)
    if config is None:
        return yt_factory()
    file_path, client_id, client_secret = config
    if oauth_factory is None:
        from ytmusicapi.auth.oauth import OAuthCredentials
        oauth_factory = OAuthCredentials
    return yt_factory(str(file_path), oauth_credentials=oauth_factory(client_id=client_id, client_secret=client_secret))
