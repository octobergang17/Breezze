"""Public provider adapter: metadata only on the server, official stream on client.

This is an opt-in integration candidate, not an assertion that every recording
is streamable or that API availability grants download or redistribution rights.
"""
from __future__ import annotations

import json
import re
from urllib.parse import urlencode
from urllib.request import Request, build_opener, HTTPRedirectHandler

from .catalog_pages import page_envelope

BASE = "https://api.audius.co/v1"
_ID = re.compile(r"[A-Za-z0-9]{1,32}")
_ISRC = re.compile(r"[A-Z]{2}[A-Z0-9]{3}[0-9]{7}")


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def _track_id(value):
    if not isinstance(value, str) or not _ID.fullmatch(value):
        raise ValueError("Invalid public provider recording ID")
    return value


def _eligible(row):
    # Fail closed on absent or malformed required access flags.
    return (isinstance(row, dict) and row.get("is_available") is True
            and all(row.get(flag) is False for flag in (
                "is_stream_gated", "is_unlisted", "is_delete", "is_scheduled_release"))
            and row.get("is_streamable") is True
            and isinstance(row.get("access"), dict) and row["access"].get("stream") is True
            and row.get("allowed_api_keys") is None
            and row.get("access_authorities") in (None, [])
            and row.get("stream_conditions") in (None, {}))


def _normalize(row):
    if not _eligible(row):
        return None
    raw_id = row.get("id")
    if not isinstance(raw_id, str) or not _ID.fullmatch(raw_id):
        return None
    user = row.get("user")
    title = row.get("title")
    artist = user.get("name") if isinstance(user, dict) else None
    if not all(isinstance(value, str) and value.strip() for value in (title, artist)):
        return None
    result = {"id": "audius:" + raw_id, "source": "audius", "title": title.strip()[:200],
              "artist": artist.strip()[:200], "artwork": None}
    duration = row.get("duration")
    if type(duration) is int and 0 < duration <= 86400:
        result["durationSeconds"] = duration
    isrc = row.get("isrc")
    if isinstance(isrc, str) and _ISRC.fullmatch(isrc.upper()):
        result["isrc"] = isrc.upper()
    return result


class PublicAudiusSource:
    def __init__(self, *, timeout=5.0, opener=None):
        if not 0 < timeout <= 10:
            raise ValueError("Invalid public provider timeout")
        self.timeout = timeout
        self.opener = opener or build_opener(_NoRedirect()).open

    def _json(self, path, params):
        url = BASE + path + "?" + urlencode({"app_name": "Breezze", **params})
        req = Request(url, headers={"Accept": "application/json", "User-Agent": "Breezze/1.0"})
        with self.opener(req, timeout=self.timeout) as response:
            raw = response.read(750001)
        if len(raw) > 750000:
            raise RuntimeError("Public provider response too large")
        result = json.loads(raw)
        if not isinstance(result, dict) or "data" not in result:
            raise RuntimeError("Invalid public provider response")
        return result["data"]

    def search_page(self, query, page, size):
        if not isinstance(query, str) or not 1 <= len(query.strip()) <= 120:
            raise ValueError("Invalid public provider query")
        if type(page) is not int or not 1 <= page <= 50 or type(size) is not int or not 1 <= size <= 24:
            raise ValueError("Invalid public provider page")
        rows = self._json("/tracks/search", {"query": query.strip(), "offset": (page-1)*size, "limit": size})
        if not isinstance(rows, list):
            raise RuntimeError("Invalid public provider results")
        normalized = {}
        for raw in rows[:size]:
            if (track := _normalize(raw)) is not None:
                normalized.setdefault(track["id"], track)
        return page_envelope(list(normalized.values()), page, size, len(rows) >= size)

    def playback(self, identifier):
        identifier = _track_id(identifier)
        row = self._json("/tracks/" + identifier, {})
        track = _normalize(row)
        if track is None or track["id"] != "audius:" + identifier:
            return None
        # Use only the documented public stream endpoint. The provider still
        # enforces access on every media request; never generate signatures.
        return {"provider": "audius", "videoId": track["id"], "mode": "public_provider_audio",
                "status": "PUBLIC_STREAM_ATTEMPT", "streamVerified": False,
                "audio": {"url": BASE + "/tracks/" + identifier + "/stream?app_name=Breezze",
                          "mimeType": "audio/mpeg", "bitrate": 0},
                "offlineAuthorized": False, "recording": track}
