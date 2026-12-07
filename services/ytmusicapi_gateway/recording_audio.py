"""Operator-approved full recordings for exact catalog IDs. No media I/O."""
from __future__ import annotations

import json
import re
import unicodedata
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

from .core import VIDEO_ID_RE


def public_https(value: object) -> str:
    if not isinstance(value, str) or len(value) > 2048 or re.search(r"[\s\\\x00-\x1f]", value):
        raise ValueError("Expected a public HTTPS URL")
    url = urlsplit(value)
    host = (url.hostname or "").lower()
    if (url.scheme != "https" or url.username is not None or url.password is not None
            or url.port not in (None, 443) or url.fragment
            or not re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z]{2,63}", host)
            or host.endswith((".localhost", ".local", ".internal", ".test", ".invalid"))):
        raise ValueError("Expected a public HTTPS URL")
    return value


@dataclass(frozen=True)
class RecordingGrant:
    audio_url: str
    mime_type: str
    credit: str
    source_url: str
    license_url: str
    expires_at: datetime | None
    alternates: tuple[RecordingGrant, ...] = ()
    title: str | None = None
    artist: str | None = None

    def descriptor(self) -> dict | None:
        if self.expires_at and datetime.now(timezone.utc) >= self.expires_at:
            return None
        return {"url": self.audio_url, "mimeType": self.mime_type, "credit": self.credit,
                "sourceUrl": self.source_url, "licenseUrl": self.license_url,
                **({"expiresAt": int(self.expires_at.timestamp() * 1000)} if self.expires_at else {})}


def _source_grant(row: dict, alternates: tuple[RecordingGrant, ...] = ()) -> RecordingGrant:
    mime = row.get("mimeType")
    if (row.get("scope") != "worldwide-full-stream"
            or mime not in ("audio/mpeg", "audio/mp4", "audio/ogg", "audio/webm", "audio/flac", "audio/wav")):
        raise ValueError("Invalid stream scope or audio format")
    url = public_https(row.get("url"))
    host = urlsplit(url).hostname or ""
    if any(host == domain or host.endswith("." + domain) for domain in
           ("youtube.com", "youtube-nocookie.com", "youtu.be", "googlevideo.com")):
        raise ValueError("Use the publisher's independently licensed master")
    credit = row.get("credit")
    if not isinstance(credit, str) or not 1 <= len(credit.strip()) <= 240:
        raise ValueError("A recording credit is required")
    expires = row.get("expiresAt")
    end = None
    if expires is not None:
        if not isinstance(expires, str):
            raise ValueError("Expected an expiry with a time zone")
        end = datetime.fromisoformat(expires.replace("Z", "+00:00"))
        if end.tzinfo is None:
            raise ValueError("Expected an expiry with a time zone")
    title, artist = row.get("title"), row.get("artist")
    if title is not None or artist is not None:
        if not all(isinstance(value, str) and 1 <= len(value.strip()) <= 240 for value in (title, artist)):
            raise ValueError("Invalid recording discovery metadata")
        title, artist = title.strip(), artist.strip()
    return RecordingGrant(url, mime, credit.strip(),
                           public_https(row.get("sourceUrl")),
                           public_https(row.get("licenseUrl")), end, alternates, title, artist)


def load_recording_grants(path: str | None) -> dict[str, RecordingGrant]:
    """Trust only publisher grants installed by the operator, never request input."""
    if not path:
        return {}
    with Path(path).open("rb") as source:
        raw = source.read(2_000_001)
    if len(raw) > 2_000_000:
        raise ValueError("The recording grant file is too large")
    rows = json.loads(raw)
    if not isinstance(rows, list):
        raise ValueError("The recording grant file must contain an array")
    grants: dict[str, RecordingGrant] = {}
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("Expected a recording grant")
        videos = row.get("videoIds")
        if (not isinstance(videos, list) or not 1 <= len(videos) <= 100
                or any(not isinstance(v, str) or not VIDEO_ID_RE.fullmatch(v) for v in videos)
                or len(set(videos)) != len(videos) or any(v in grants for v in videos)):
            raise ValueError("Invalid or duplicate recording identity")
        # Alternates are explicitly vetted as the same full recording, not title
        # matches. Every source carries its own rights and expiry.
        options = row.get("alternates", [])
        if not isinstance(options, list) or len(options) > 3 or any(
            not isinstance(option, dict) or "alternates" in option or "videoIds" in option
            for option in options
        ):
            raise ValueError("Invalid recording alternates")
        grant = _source_grant(row, tuple(_source_grant(option) for option in options))
        urls = {source.audio_url for source in (grant, *grant.alternates)}
        if len(urls) != 1 + len(grant.alternates):
            raise ValueError("Duplicate recording source")
        grants.update(dict.fromkeys(videos, grant))
    return grants


def search_publisher_recordings(grants: dict[str, RecordingGrant] | None, query: str) -> list[dict]:
    """Discover only explicitly described, currently authorized masters.

    Uses operator metadata, never filenames, arbitrary URLs or fuzzy song substitution.
    Multiple catalog aliases for one approved master yield one recording.
    """
    from .core import search_text

    def words(value):
        return re.findall(r"[^\\W_]+", unicodedata.normalize("NFKC", value).casefold())

    terms = words(search_text(query))
    if not terms:
        return []
    matches = []
    seen = set()
    now = datetime.now(timezone.utc)
    for video, grant in (grants or {}).items():
        if not grant.title or not grant.artist or id(grant) in seen:
            continue
        seen.add(id(grant))
        if not any(source.expires_at is None or source.expires_at > now for source in (grant, *grant.alternates)):
            continue
        haystack = set(words(grant.title + " " + grant.artist))
        if all(term in haystack for term in terms):
            matches.append({"videoId": video, "title": grant.title, "artists": [{"name": grant.artist}],
                            "resultType": "song"})
        if len(matches) >= 24:
            break
    return matches
