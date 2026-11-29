"""Breezze single-source YouTube Music gateway.

ytmusicapi is an unofficial discovery and player-response client. This module
does not download, proxy, cache or decrypt audio/video. Direct audio format
descriptors are experimental and MUST be verified on actual devices.
"""
from __future__ import annotations

import re
from collections.abc import Mapping
from typing import Any
from urllib.parse import urlsplit

VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
BROWSE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{4,160}$")
FILTERS = frozenset({"songs", "videos", "albums", "artists", "playlists"})


class ProviderInputError(ValueError):
    """The client's request does not match the allowed API contract."""


def video_id(value: str) -> str:
    if not isinstance(value, str) or VIDEO_ID_RE.fullmatch(value) is None:
        raise ProviderInputError("Invalid YouTube video ID")
    return value


def browse_id(value: str) -> str:
    if not isinstance(value, str) or BROWSE_ID_RE.fullmatch(value) is None:
        raise ProviderInputError("Invalid YouTube Music browse ID")
    return value


def search_text(value: str) -> str:
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= 160:
        raise ProviderInputError("Search text must contain 1–160 characters")
    return value.strip()


def _trusted_media_url(value: object) -> bool:
    """Allow only plain HTTPS Google video delivery URLs, no arbitrary URLs."""
    if not isinstance(value, str) or not 1 <= len(value) <= 8192:
        return False
    try:
        u = urlsplit(value)
        host = (u.hostname or "").lower()
        return (
            u.scheme == "https"
            and u.username is None and u.password is None
            and u.port in (None, 443)
            and host.endswith(".googlevideo.com")
            and host != ".googlevideo.com"
            and not u.fragment
        )
    except ValueError:
        return False


def normalize_playback(video: str, response: Mapping[str, Any], *,
                       direct_audio: bool = False) -> dict[str, Any]:
    """Distinguish metadata, embeddable video, and experimental direct audio.

    'streamVerified' is always false until actual HTTP/media decoding testing.
    Never attempt to decode signatureCipher, decrypt DRM, or bypass restrictions.
    """
    video = video_id(video)
    status_info = response.get("playabilityStatus")
    if not isinstance(status_info, Mapping):
        status_info = {}
    status = str(status_info.get("status", "UNKNOWN"))
    base = {"provider": "ytmusicapi", "videoId": video, "streamVerified": False}
    # Some unauthenticated unofficial player calls report LOGIN_REQUIRED even
    # for public videos. The OFFICIAL iframe may still play a public video.
    # Never bypass authentication: let the real YouTube player enforce its
    # restrictions and report PLAYING or ERROR. No media URLs are extracted.
    if status == "LOGIN_REQUIRED" and status_info.get("playableInEmbed") is not False:
        return {
            **base, "mode": "embedded_video_attempt", "status": status,
            "embedUrl": f"https://www.youtube.com/embed/{video}?enablejsapi=1",
            "requiresPlayerConfirmation": True,
            "directAudioAvailable": False,
        }
    if status != "OK":
        return {**base, "mode": "unavailable", "status": status}

    embed_allowed = status_info.get("playableInEmbed") is not False
    streaming = response.get("streamingData")
    if not isinstance(streaming, Mapping):
        streaming = {}
    formats = streaming.get("adaptiveFormats")
    if not isinstance(formats, list):
        formats = []

    audio_options: list[dict[str, Any]] = []
    for fmt in formats[:128]:
        if not isinstance(fmt, Mapping):
            continue
        mime, url = fmt.get("mimeType"), fmt.get("url")
        if not isinstance(mime, str) or not mime.startswith("audio/"):
            continue
        # Never inspect cipher fields or try to make protected URLs work.
        if not _trusted_media_url(url):
            continue
        rate = fmt.get("bitrate")
        rate = rate if type(rate) is int and rate > 0 else 0
        audio_options.append({"url": url, "mimeType": mime, "bitrate": rate})
    audio_options.sort(key=lambda x: x["bitrate"], reverse=True)

    if embed_allowed:
        result = {**base, "mode": "embedded_video", "status": "OK",
                  "embedUrl": f"https://www.youtube.com/embed/{video}?enablejsapi=1",
                  "directAudioAvailable": bool(audio_options)}
    else:
        result = {**base, "mode": "unavailable", "status": "EMBED_RESTRICTED",
                  "directAudioAvailable": False}

    if not embed_allowed:
        return result

    if direct_audio and audio_options:
        result["mode"] = "experimental_direct_audio"
        result["audio"] = audio_options[0]
        result["alternates"] = [
            {"mimeType": x["mimeType"], "bitrate": x["bitrate"]}
            for x in audio_options[1:]
        ]
        ttl = streaming.get("expiresInSeconds")
        if isinstance(ttl, str) and ttl.isdigit() and len(ttl) <= 8:
            result["expiresInSeconds"] = int(ttl)
    return result


class YTMusicSource:
    """Inject an instance of ytmusicapi.YTMusic for testability."""

    def __init__(self, client: Any, *, direct_audio: bool = False):
        self.client = client
        self.direct_audio = direct_audio

    def search(self, q: str, kind: str | None = None):
        q = search_text(q)
        if kind not in (None, "", *FILTERS):
            raise ProviderInputError("Unsupported search category")
        return self.client.search(q, **({"filter": kind} if kind else {}))

    def suggestions(self, q: str):
        return self.client.get_search_suggestions(search_text(q))

    def home(self, limit: int = 5):
        if type(limit) is not int or not 1 <= limit <= 10:
            raise ProviderInputError("Home limit must be 1–10")
        return self.client.get_home(limit=limit)

    def explore(self):
        return self.client.get_explore()

    def artist(self, artist: str):
        return self.client.get_artist(browse_id(artist))

    def album(self, album: str):
        return self.client.get_album(browse_id(album))

    def queue(self, video: str, limit: int = 25):
        video_id(video)
        if type(limit) is not int or not 1 <= limit <= 100:
            raise ProviderInputError("Queue limit must be 1–100")
        return self.client.get_watch_playlist(videoId=video, limit=limit)

    def lyrics(self, browse: str):
        return self.client.get_lyrics(browse_id(browse), timestamps=True)

    def playback(self, video: str):
        video_id(video)
        response = self.client.get_song(video)
        if not isinstance(response, Mapping):
            raise RuntimeError("Invalid upstream player response")
        return normalize_playback(video, response, direct_audio=self.direct_audio)
