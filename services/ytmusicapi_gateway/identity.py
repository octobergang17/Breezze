"""Verify Breezze accounts with the configured Supabase Auth service, never a client ID."""
import re
import requests
from uuid import UUID
from urllib.parse import urlsplit


class AuthUnavailable(RuntimeError):
    pass


class SupabaseIdentity:
    def __init__(self, url, publishable_key):
        parts = urlsplit(url)
        if (parts.scheme != "https" or not parts.hostname or parts.username or parts.password
                or parts.path not in ("", "/") or parts.query or parts.fragment
                or parts.port not in (None, 443)):
            raise ValueError("Invalid Supabase Auth origin")
        if not publishable_key.startswith("sb_publishable_"):
            raise ValueError("Only a Supabase publishable key is supported")
        self.url = url.rstrip("/") + "/auth/v1/user"
        self.key = publishable_key

    def verify(self, token):
        # JWT syntax is only an input bound; Auth verifies the actual token.
        if not re.fullmatch(r"[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+", token) or len(token) > 4096:
            return None
        try:
            with requests.get(self.url, headers={"apikey": self.key,
                              "Authorization": "Bearer " + token}, timeout=(2, 3),
                              allow_redirects=False, stream=True) as response:
                if response.status_code in (400, 401, 403):
                    return None
                if response.status_code != 200:
                    raise AuthUnavailable("Identity verification unavailable")
                body = bytearray()
                for chunk in response.iter_content(8192):
                    body.extend(chunk)
                    if len(body) > 65536:
                        raise AuthUnavailable("Identity response exceeds limit")
            import json
            user = json.loads(body)
            if not isinstance(user, dict) or user.get("role") != "authenticated" or user.get("is_anonymous") is True:
                return None
            if not user.get("email_confirmed_at"):
                return None
            return str(UUID(user["id"]))
        except (requests.RequestException, ValueError, KeyError, TypeError):
            raise AuthUnavailable("Identity verification unavailable") from None
