"""Optional, private ytmusicapi OAuth session for operator-only playback tests.

No Google password is accepted. No OAuth tokens or client secrets are emitted
to HTTP clients. This gateway is loopback-only; do not share one personal OAuth
session with all app users.
"""
from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


@dataclass(frozen=True)
class OAuthConfig:
    token_file: Path
    client_id: str
    client_secret: str = field(repr=False)


def oauth_config(env: Mapping[str, str] | None = None) -> OAuthConfig | None:
    variables = os.environ if env is None else env
    token_file = variables.get("BREEZZE_YTMUSIC_OAUTH_FILE", "").strip()
    client_id = variables.get("BREEZZE_YTMUSIC_CLIENT_ID", "").strip()
    secret = variables.get("BREEZZE_YTMUSIC_CLIENT_SECRET", "").strip()
    if not any((token_file, client_id, secret)):
        return None
    if not client_id or not secret:
        raise RuntimeError("Incomplete Breezze OAuth configuration (client ID and secret).")
    # The one-time helper and gateway agree on an owner-only default path.
    if not token_file:
        token_file = str(Path.home() / ".config" / "breezze" / "ytmusic-oauth.json")
    path = Path(token_file).expanduser()
    if not path.is_absolute():
        raise RuntimeError("Breezze OAuth token file must use an absolute path.")
    if path.is_symlink() or not path.is_file():
        raise RuntimeError("Breezze OAuth token file is missing or is a symlink.")
    if os.name == "posix" and path.stat().st_mode & 0o077:
        raise RuntimeError("Breezze OAuth token file must only be accessible to its owner (chmod 600).")
    return OAuthConfig(path, client_id, secret)


def load_ytmusic_client(
    env: Mapping[str, str] | None = None,
    *,
    ytmusic_factory: Any = None,
    credentials_factory: Any = None,
) -> Any:
    """Instantiate YTMusic() for guest access or YTMusic(auth, credentials).

    Inject factories for isolated tests, so CI never talks to Google.
    A missing/partial private config fails closed rather than switching
    silently to a different user's session.
    """
    config = oauth_config(env)
    if ytmusic_factory is None or (config and credentials_factory is None):
        from ytmusicapi import OAuthCredentials, YTMusic

        if ytmusic_factory is None:
            ytmusic_factory = YTMusic
        if credentials_factory is None:
            credentials_factory = OAuthCredentials
    if config is None:
        return ytmusic_factory()
    credentials = credentials_factory(
        client_id=config.client_id, client_secret=config.client_secret,
    )
    return ytmusic_factory(str(config.token_file), oauth_credentials=credentials)
