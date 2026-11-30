"""Optional, official Audiomack full-track audio fallback.

The Breezze catalog remains sigma67/ytmusicapi. Audiomack is queried only when
that primary source supplies no direct audio URL. Its API issues short-lived
stream URLs; this module never downloads, proxies, caches, or logs audio.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
import unicodedata
from collections.abc import Mapping, Sequence
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qsl, quote, urlencode, urlsplit
from urllib.request import Request, urlopen

API_BASE = "https://api.audiomack.com/v1"
TERMS_URL = "https://audiomack.com/about/terms-of-service"
_SAFE_SLUG = re.compile(r"^[A-Za-z0-9_-]{1,180}$")
_FEATURE = re.compile(r"\s*[\[(]\s*(?:feat(?:uring)?|ft\.?)\b[^)\]]*[\])]\s*$", re.I)
_BRANDING = re.compile(r"\s*[\[(]\s*(?:official\s+)?(?:audio|lyrics?)\s*[\])]\s*$", re.I)


class AudiomackError(RuntimeError):
    """A safe provider error without upstream response details."""


def _normalized(value: str) -> str:
    value = unicodedata.normalize("NFKD", value).casefold()
    return " ".join(re.findall(r"[a-z0-9]+", value))


def _title_key(value: str, artist: str) -> str:
    value = value.strip()
    # Remove common upload labels only. Preserve live/remix/acoustic/version tags.
    while True:
        cleaned = _BRANDING.sub("", value)
        cleaned = _FEATURE.sub("", cleaned)
        if cleaned == value:
            break
        value = cleaned.strip()
    for separator in (" - ", " – ", " — "):
        prefix, sep, suffix = value.partition(separator)
        if sep and _normalized(prefix.removesuffix(" - Topic")) == _normalized(artist):
            value = suffix
            break
    return _normalized(value)


def _artist_matches(primary: str, candidate: Mapping[str, object]) -> bool:
    target = _normalized(primary.removesuffix(" - Topic"))
    if not target:
        return False
    raw_artist = candidate.get("artist")
    if isinstance(raw_artist, str) and raw_artist.strip():
        values = [raw_artist]
    else:
        uploader = candidate.get("uploader")
        values = [uploader] if isinstance(uploader, str) else (
            [uploader["name"]] if isinstance(uploader, Mapping) and isinstance(uploader.get("name"), str) else []
        )
    for value in values:
        # Audiomack may return multiple credited artists in a single field.
        credited = re.split(r"\s+(?:feat\.?|ft\.?)\s+|\s*&\s*|\s*,\s*", value, maxsplit=1, flags=re.I)[0]
        if _normalized(credited) == target:
            return True
    return False


def _duration_seconds(value: object) -> int | None:
    if isinstance(value, int) and not isinstance(value, bool) and value >= 0:
        return value
    if isinstance(value, str):
        if value.isdigit():
            return int(value)
        if re.fullmatch(r"\d{1,3}:\d{2}(?::\d{2})?", value):
            pieces = [int(piece) for piece in value.split(":")]
            total = 0
            for piece in pieces:
                total = total * 60 + piece
            return total
    return None


class AudiomackSource:
    """Server-side OAuth 1.0a client restricted to search and play endpoints."""

    def __init__(self, consumer_key: str, consumer_secret: str, *, timeout: float = 3.5,
                 opener=urlopen):
        if not consumer_key.strip() or not consumer_secret.strip():
            raise ValueError("Audiomack OAuth credentials are required")
        if not 1 <= timeout <= 30:
            raise ValueError("Audiomack timeout is outside the safe range")
        self.consumer_key = consumer_key.strip()
        self.consumer_secret = consumer_secret.strip()
        self.timeout = timeout
        self.opener = opener

    @classmethod
    def from_environment(cls, environment=None) -> "AudiomackSource | None":
        env = os.environ if environment is None else environment
        key = env.get("BREEZZE_AUDIOMACK_CONSUMER_KEY", "").strip()
        secret = env.get("BREEZZE_AUDIOMACK_CONSUMER_SECRET", "").strip()
        if not key and not secret:
            return None
        if not key or not secret:
            raise ValueError("Both Audiomack OAuth credentials must be configured")
        return cls(key, secret)

    @staticmethod
    def _encoded(value: object) -> str:
        return quote(str(value), safe="~")

    def _request(self, method: str, path: str, parameters: Sequence[tuple[str, str]] = ()):
        url = API_BASE + path
        parsed = urlsplit(url)
        oauth = [
            ("oauth_consumer_key", self.consumer_key),
            ("oauth_nonce", secrets.token_hex(16)),
            ("oauth_signature_method", "HMAC-SHA1"),
            ("oauth_timestamp", str(int(time.time()))),
            ("oauth_version", "1.0"),
        ]
        all_params = list(parse_qsl(parsed.query, keep_blank_values=True)) + list(parameters) + oauth
        normalized = "&".join(
            f"{self._encoded(k)}={self._encoded(v)}"
            for k, v in sorted(all_params, key=lambda item: (self._encoded(item[0]), self._encoded(item[1])))
        )
        base_url = f"{parsed.scheme}://{parsed.netloc}{parsed.path}"
        base = "&".join(self._encoded(part) for part in (method.upper(), base_url, normalized))
        signing_key = f"{self._encoded(self.consumer_secret)}&".encode()
        signature = base64.b64encode(hmac.new(signing_key, base.encode(), hashlib.sha1).digest()).decode()
        authorization = oauth + [("oauth_signature", signature)]
        headers = {
            "Authorization": "OAuth " + ", ".join(
                f'{self._encoded(k)}="{self._encoded(v)}"' for k, v in authorization
            ),
            "Accept": "application/json",
            "User-Agent": "Breezze/1.0 (+https://github.com/octobergang17/Breezze)",
        }
        body = None
        if method.upper() == "POST":
            body = urlencode(parameters).encode()
            headers["Content-Type"] = "application/x-www-form-urlencoded"
        request = Request(url, data=body, headers=headers, method=method.upper())
        try:
            with self.opener(request, timeout=self.timeout) as response:
                raw = response.read(1_000_001)
                if len(raw) > 1_000_000:
                    raise AudiomackError("Audiomack response is too large")
                return json.loads(raw.decode("utf-8"))
        except AudiomackError:
            raise
        except (HTTPError, URLError, TimeoutError, OSError, UnicodeError, json.JSONDecodeError):
            raise AudiomackError("Audiomack could not provide this track") from None

    @staticmethod
    def _results(data: object) -> list[Mapping[str, object]]:
        if isinstance(data, Mapping):
            rows = data.get("results")
            if isinstance(rows, list):
                return [row for row in rows if isinstance(row, Mapping)]
        return []

    @staticmethod
    def _source_url(track: Mapping[str, object]) -> str | None:
        artist = track.get("uploader")
        artist_slug = artist.get("url_slug") if isinstance(artist, Mapping) else None
        song_slug = track.get("url_slug")
        if not isinstance(artist_slug, str) or not isinstance(song_slug, str):
            return None
        if not _SAFE_SLUG.fullmatch(artist_slug) or not _SAFE_SLUG.fullmatch(song_slug):
            return None
        return f"https://audiomack.com/{artist_slug}/song/{song_slug}"

    @staticmethod
    def _stream_url(value: object) -> str | None:
        if not isinstance(value, str) or len(value) > 8192:
            return None
        try:
            parsed = urlsplit(value)
            host = (parsed.hostname or "").lower()
            if (parsed.scheme != "https" or parsed.username or parsed.password or parsed.port not in (None, 443)
                    or not (host == "audiomack.com" or host.endswith(".audiomack.com"))
                    or not parsed.path.startswith("/streaming/") or not parsed.query or parsed.fragment):
                return None
        except ValueError:
            return None
        return value

    def resolve(self, video_details: Mapping[str, object]) -> dict[str, object] | None:
        title, artist = video_details.get("title"), video_details.get("author")
        if not isinstance(title, str) or not isinstance(artist, str) or not title.strip() or not artist.strip():
            return None
        artist = re.sub(r"\s+-\s+Topic\s*$", "", artist, flags=re.I).strip()
        query = f"{title} {artist}"[:180]
        found = self._results(self._request("GET", "/search", (("q", query), ("show", "songs"), ("limit", "10"))))
        title_key = _title_key(title, artist)
        matches = []
        duration = video_details.get("lengthSeconds")
        duration_seconds = _duration_seconds(duration)
        for item in found:
            if item.get("type") != "song" or not isinstance(item.get("title"), str):
                continue
            if _title_key(item["title"], artist) != title_key or not _artist_matches(artist, item):
                continue
            item_duration = item.get("duration")
            item_seconds = _duration_seconds(item_duration)
            if duration_seconds and item_seconds and abs(duration_seconds - item_seconds) > 12:
                continue
            item_id = item.get("id")
            if not isinstance(item_id, (str, int)) or not re.fullmatch(r"[0-9]{1,20}", str(item_id)):
                continue
            source_url = self._source_url(item)
            if source_url:
                matches.append((str(item_id), item, source_url))
        if not matches:
            return None

        # Audiomack's first ranked exact-title/artist result is its relevance
        # winner; issue the ephemeral play URL only after this user selected it.
        track_id, item, source_url = matches[0]
        data = self._request("POST", f"/music/{track_id}/play", (("hq", "true"), ("session", secrets.token_hex(16))))
        stream_url = data if isinstance(data, str) else (
            data.get("streaming_url") if isinstance(data, Mapping) else None
        )
        stream_url = self._stream_url(stream_url)
        if not stream_url:
            return None
        return {
            "url": stream_url,
            "mimeType": "audio/mpeg",
            "credit": "Audiomack · " + artist,
            "sourceUrl": source_url,
            "licenseUrl": TERMS_URL,
            "sourceProvider": "audiomack",
        }
