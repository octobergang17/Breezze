"""Credential-free Internet Archive audio fallback for openly licensed music.

The primary catalog remains sigma67/ytmusicapi. This adapter uses Internet
Archive's public read APIs without a user login, API key, or client secret. It
only returns direct full-length files whose item metadata declares a known
commercially reusable Creative Commons or public-domain license. It never
downloads, proxies, caches, or transforms the audio.
"""
from __future__ import annotations

import json
import re
import unicodedata
from collections.abc import Mapping
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, urlopen

SEARCH_URL = "https://archive.org/advancedsearch.php"
METADATA_URL = "https://archive.org/metadata/{}"
ARCHIVE_DOWNLOAD = "https://archive.org/download/{}/{}"
SEARCH_PAGE = "https://archive.org/details/{}"
_ALLOWED_LICENSES = frozenset({
    "creativecommons.org/publicdomain/zero/1.0",
    "creativecommons.org/publicdomain/mark/1.0",
    "creativecommons.org/licenses/by/3.0",
    "creativecommons.org/licenses/by/4.0",
    "creativecommons.org/licenses/by-sa/3.0",
    "creativecommons.org/licenses/by-sa/4.0",
})
_AUDIO_TYPES = {
    ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".oga": "audio/ogg",
    ".flac": "audio/flac", ".wav": "audio/wav", ".m4a": "audio/mp4",
}
_EXTENSION = re.compile(r"\.(?:mp3|ogg|oga|flac|wav|m4a)$", re.I)
_TAG = re.compile(r"\s*[\[(]\s*(?:official\s+)?(?:audio|lyrics?)\s*[\])]\s*$", re.I)


def _text(value: object) -> str:
    if isinstance(value, list):
        value = value[0] if value else ""
    return value.strip() if isinstance(value, str) else ""


def _norm(value: str) -> str:
    value = unicodedata.normalize("NFKD", value).casefold()
    return " ".join(re.findall(r"[a-z0-9]+", value))


def _title(value: str) -> str:
    while True:
        cleaned = _TAG.sub("", value).strip()
        if cleaned == value:
            return _norm(value)
        value = cleaned


def _duration(value: object) -> int | None:
    if isinstance(value, (int, float)) and not isinstance(value, bool) and value > 0:
        return int(value)
    if isinstance(value, str):
        try:
            if re.fullmatch(r"\d+(?:\.\d+)?", value.strip()):
                return int(float(value))
            if re.fullmatch(r"\d{1,3}:\d{2}(?::\d{2})?", value.strip()):
                total = 0
                for part in value.split(":"):
                    total = total * 60 + int(part)
                return total
        except ValueError:
            return None
    return None


def _safe_identifier(value: object) -> str | None:
    value = _text(value)
    return value if re.fullmatch(r"[A-Za-z0-9._-]{1,100}", value) else None


def _license_url(value: object) -> str | None:
    value = _text(value).strip().lower().rstrip("/")
    if value.startswith("http://"):
        value = "https://" + value[7:]
    value = value.removeprefix("https://")
    return "https://" + value if value in _ALLOWED_LICENSES else None


class InternetArchiveAudioSource:
    """Search public Archive records and return exact, openly licensed masters."""

    def __init__(self, *, timeout: float = 4.0, opener=urlopen):
        if not 1 <= timeout <= 15:
            raise ValueError("Archive timeout is outside the safe range")
        self.timeout = timeout
        self.opener = opener

    def _json(self, url: str) -> object:
        request = Request(url, headers={
            "Accept": "application/json",
            "User-Agent": "Breezze/1.0 (+https://github.com/octobergang17/Breezze)",
        })
        try:
            with self.opener(request, timeout=self.timeout) as response:
                raw = response.read(750_001)
                if len(raw) > 750_000:
                    return None
                return json.loads(raw.decode("utf-8"))
        except (HTTPError, URLError, TimeoutError, OSError, UnicodeError, json.JSONDecodeError):
            return None

    @staticmethod
    def _query(title: str, artist: str) -> str:
        # Quote values as Lucene phrases and escape all special characters.
        def phrase(value: str) -> str:
            value = re.sub(r"([+\-&|!(){}\[\]^\"~*?:\\/])", r"\\\1", value)
            return '"' + value[:120] + '"'
        return f"mediatype:audio AND title:{phrase(title)} AND creator:{phrase(artist)}"

    def resolve(self, track: Mapping[str, object]) -> dict[str, object] | None:
        title, artist = _text(track.get("title")), _text(track.get("author"))
        if not title or not artist:
            return None
        artist = re.sub(r"\s+-\s+Topic\s*$", "", artist, flags=re.I).strip()
        params = urlencode([
            ("q", self._query(title, artist)), ("fl[]", "identifier"),
            ("fl[]", "title"), ("fl[]", "creator"), ("rows", "6"),
            ("page", "1"), ("output", "json"),
        ])
        data = self._json(SEARCH_URL + "?" + params)
        response = data.get("response") if isinstance(data, Mapping) else None
        docs = response.get("docs") if isinstance(response, Mapping) else None
        if not isinstance(docs, list):
            return None

        wanted_title, wanted_artist = _title(title), _norm(artist)
        wanted_duration = _duration(track.get("lengthSeconds"))
        for hit in docs[:6]:
            if not isinstance(hit, Mapping):
                continue
            identifier = _safe_identifier(hit.get("identifier"))
            if not identifier or _title(_text(hit.get("title"))) != wanted_title:
                continue
            if _norm(_text(hit.get("creator"))) != wanted_artist:
                continue
            metadata = self._json(METADATA_URL.format(quote(identifier, safe="")))
            if not isinstance(metadata, Mapping):
                continue
            item = metadata.get("metadata")
            files = metadata.get("files")
            if not isinstance(item, Mapping) or not isinstance(files, list):
                continue
            if _license_url(item.get("licenseurl")) is None:
                continue
            if _title(_text(item.get("title"))) != wanted_title:
                continue
            creators = item.get("creator")
            creator_values = creators if isinstance(creators, list) else [creators]
            if not any(_norm(_text(creator)) == wanted_artist for creator in creator_values):
                continue
            item_duration = _duration(item.get("length"))
            if wanted_duration and item_duration and abs(wanted_duration - item_duration) > 12:
                continue
            candidates = []
            for file in files:
                if not isinstance(file, Mapping):
                    continue
                name = _text(file.get("name"))
                extension = "." + name.rsplit(".", 1)[-1].lower() if "." in name else ""
                if (not name or not _EXTENSION.search(name) or extension not in _AUDIO_TYPES
                        or file.get("private") is True or _text(file.get("private")).lower() == "true"
                        or file.get("source") == "metadata"):
                    continue
                size = _duration(file.get("size"))
                if size is not None and size < 64_000:
                    continue
                candidates.append((name, extension))
            if not candidates:
                continue
            name, extension = candidates[0]
            media_url = ARCHIVE_DOWNLOAD.format(quote(identifier, safe=""), quote(name, safe=""))
            if not _valid_archive_url(media_url):
                continue
            license_url = _license_url(item.get("licenseurl"))
            return {
                "url": media_url,
                "mimeType": _AUDIO_TYPES[extension],
                "credit": f"{artist} · Internet Archive (open license)",
                "sourceUrl": SEARCH_PAGE.format(quote(identifier, safe="")),
                "licenseUrl": license_url,
                "sourceProvider": "internet_archive",
            }
        return None


def _valid_archive_url(value: str) -> bool:
    try:
        parsed = urlsplit(value)
        return (parsed.scheme == "https" and parsed.hostname == "archive.org"
                and parsed.path.startswith("/download/") and not parsed.username
                and not parsed.password and parsed.port in (None, 443) and not parsed.fragment)
    except ValueError:
        return False
