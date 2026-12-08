"""Credential-free Internet Archive audio fallback for openly licensed music.

The primary catalog remains sigma67/ytmusicapi. This adapter uses Internet
Archive's public read APIs without a user login, API key, or client secret. It
only returns direct full-length files whose item metadata declares a known
commercially reusable Creative Commons or public-domain license. It never
downloads, proxies, caches, or transforms the audio.
"""
from __future__ import annotations
from .catalog_pages import page_envelope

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
    value = "".join(ch for ch in value if not unicodedata.combining(ch))
    return " ".join(re.findall(r"[^\W_]+", value, flags=re.UNICODE))


def recording_isrc(value: object) -> str | None:
    """Normalize a supplied ISRC; never manufacture one from track metadata."""
    if not isinstance(value, str):
        return None
    compact = re.sub(r"[- ]", "", value.strip().upper())
    return compact if re.fullmatch(r"[A-Z]{2}[A-Z0-9]{3}[0-9]{7}", compact) else None


def _title(value: str) -> str:
    while True:
        cleaned = _TAG.sub("", value).strip()
        if cleaned == value:
            return _norm(value)
        value = cleaned


def _duration(value: object) -> int | None:
    # Also used for byte counts; reject non-finite, fractional-zero and
    # impractically large values without raising on malformed provider JSON.
    limit = 9007199254740991
    if type(value) in (int, float):
        return int(value) if 1 <= value <= limit else None
    if isinstance(value, str):
        text = value.strip()
        if len(text) > 32:
            return None
        if re.fullmatch(r"\d+(?:\.\d+)?", text):
            number = float(text)
            return int(number) if 1 <= number <= limit else None
        if re.fullmatch(r"\d{1,3}:[0-5]\d(?::[0-5]\d)?", text):
            total = 0
            for part in text.split(":"):
                total = total * 60 + int(part)
            return total or None
    return None


def _safe_identifier(value: object) -> str | None:
    value = _text(value)
    return value if re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,99}", value) and ".." not in value else None


def _license_url(value: object) -> str | None:
    value = _text(value).strip().lower().rstrip("/")
    if value.startswith("http://"):
        value = "https://" + value[7:]
    value = value.removeprefix("https://")
    return "https://" + value if value in _ALLOWED_LICENSES else None


class InternetArchiveAudioSource:
    """Search public Archive records and return exact, openly licensed masters."""

    def __init__(self, *, timeout: float = 8.0, opener=urlopen):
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
        wanted_isrc = recording_isrc(track.get("isrc"))
        if track.get("isrc") and wanted_isrc is None:
            return None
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
            # If a recording code is known, require the other catalog to
            # explicitly identify the same recording. A title match is not enough.
            codes = item.get("isrc", [])
            codes = codes if isinstance(codes, list) else [codes]
            valid_codes = {code for raw in codes if (code := recording_isrc(raw))}
            if wanted_isrc and valid_codes != {wanted_isrc}:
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
                "recordingMatch": "isrc" if wanted_isrc else "metadata",
            }
        return None


    @staticmethod
    def _public_phrase(query: str) -> str:
        """A bounded Lucene literal, never user-supplied query operators."""
        if not isinstance(query, str) or not 1 <= len(query.strip()) <= 120:
            raise ValueError("Invalid open music search")
        cleaned = re.sub(r'([+\-&|!(){}\[\]^"~*?:\\/])', r'\\\1', query.strip())
        return '"' + cleaned + '"'

    def search_public(self, query: str, *, public_domain_only: bool = False) -> list[dict[str, str | None]]:
        """Independent, explicitly licensed Archive item discovery.

        Search metadata is not proof that any item has a compatible file:
        playback_public validates the complete item again at play time.
        """
        tracks, _total, _raw_count = self._public_search(query, public_domain_only=public_domain_only, page=1, rows=50)
        return tracks[:15]

    def search_public_page(self, query: str, *, page: int, size: int, public_domain_only: bool = False) -> dict:
        tracks, total, count = self._public_search(query, public_domain_only=public_domain_only, page=page, rows=size)
        # Rights validation can remove results; advance over provider rows, not
        # displayed entries. Archive's total is only used to decide continuation.
        return page_envelope(tracks, page, size, count > 0 and page * size < total)

    def _public_search(self, query: str, *, public_domain_only: bool, page: int, rows: int):
        phrase = self._public_phrase(query)
        search = "mediatype:audio AND (title:" + phrase + " OR creator:" + phrase + ")"
        rights = sorted(value for value in _ALLOWED_LICENSES
                        if not public_domain_only or "/publicdomain/" in value)
        # Search eligible records before pagination, then validate the returned metadata.
        terms = [f'licenseurl:"{scheme}://{value}{suffix}"' for value in rights
                 for scheme in ("http", "https") for suffix in ("", "/")]
        search += " AND (" + " OR ".join(terms) + ")"
        params = urlencode([
            ("q", search), ("fl[]", "identifier"), ("fl[]", "title"),
            ("fl[]", "creator"), ("fl[]", "licenseurl"),
            ("rows", str(rows)), ("page", str(page)), ("output", "json"),
        ])
        data = self._json(SEARCH_URL + "?" + params)
        result = data.get("response") if isinstance(data, Mapping) else None
        docs = result.get("docs") if isinstance(result, Mapping) else None
        if not isinstance(docs, list):
            raise RuntimeError("Archive search is temporarily unavailable")
        tracks: list[dict[str, str | None]] = []
        seen: set[str] = set()
        for item in docs[:rows]:
            if not isinstance(item, Mapping) or (_license_url(item.get("licenseurl")) or "").removeprefix("https://") not in rights:
                continue
            identifier = _safe_identifier(item.get("identifier"))
            title = _text(item.get("title"))
            if (not identifier or identifier.startswith(".") or ".." in identifier
                    or identifier in seen or not title):
                continue
            seen.add(identifier)
            tracks.append({
                "id": "archive:" + identifier,
                "title": title[:200],
                "artist": (_text(item.get("creator")) or "Unknown artist")[:200],
                "source": "internet_archive",
                "recordingKind": "song",
                "artwork": "https://archive.org/services/img/" + quote(identifier, safe=""),
            })
        total = result.get("numFound")
        return tracks, total if type(total) is int and total >= 0 else 0, min(len(docs), rows)

    def playback_public(self, identifier: str) -> dict[str, object] | None:
        """Resolve by Archive's *own* ID; never require a YouTube match/login."""
        if (not isinstance(identifier, str) or
                not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,99}", identifier) or
                ".." in identifier):
            raise ValueError("Invalid Archive recording ID")
        data = self._json(METADATA_URL.format(quote(identifier, safe="")))
        meta = data.get("metadata") if isinstance(data, Mapping) else None
        files = data.get("files") if isinstance(data, Mapping) else None
        if not isinstance(meta, Mapping) or not isinstance(files, list):
            return None
        license_url = _license_url(meta.get("licenseurl"))
        if license_url is None or _text(meta.get("mediatype")) != "audio":
            return None
        title = _text(meta.get("title"))
        if not title:
            return None
        artist = _text(meta.get("creator")) or "Unknown artist"
        choices: list[tuple[int, str, str]] = []
        preferred = {".mp3": 0, ".m4a": 1, ".ogg": 2, ".oga": 3,
                     ".wav": 4, ".flac": 5}
        for file in files[:200]:
            if not isinstance(file, Mapping):
                continue
            name = _text(file.get("name"))
            if not name or len(name) > 300 or not _EXTENSION.search(name):
                continue
            if (name.startswith("/") or "\\" in name or
                    any(part in (".", "..", "") for part in name.split("/"))):
                continue
            suffix = "." + name.rsplit(".", 1)[-1].lower()
            if (suffix not in _AUDIO_TYPES or file.get("private") is True or
                    _text(file.get("private")).lower() == "true"):
                continue
            length = _duration(file.get("size"))
            if length is not None and length < 64_000:
                continue
            choices.append((preferred[suffix], name, suffix))
        if not choices:
            return None
        _, name, suffix = min(choices)
        media_url = ARCHIVE_DOWNLOAD.format(
            quote(identifier, safe=""), quote(name, safe="/"))
        if not _valid_archive_url(media_url):
            return None
        return {
            "provider": "internet_archive",
            "videoId": "archive:" + identifier,
            "mode": "publisher_audio",
            "status": "OPEN_LICENSED",
            "streamVerified": False,
            "publisherAudio": {
                "url": media_url, "mimeType": _AUDIO_TYPES[suffix],
                "credit": (artist + " · Internet Archive")[:240],
                "sourceUrl": SEARCH_PAGE.format(quote(identifier, safe="")),
                "licenseUrl": license_url,
                "sourceProvider": "internet_archive",
            },
        }


def _valid_archive_url(value: str) -> bool:
    try:
        parsed = urlsplit(value)
        return (parsed.scheme == "https" and parsed.hostname == "archive.org"
                and parsed.path.startswith("/download/") and not parsed.username
                and not parsed.password and parsed.port in (None, 443) and not parsed.fragment)
    except ValueError:
        return False
