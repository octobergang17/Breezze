"""Breezze single-source YouTube Music gateway.

ytmusicapi is an unofficial discovery and player-response client. This module
does not download, proxy, cache or decrypt audio/video. Direct audio format
descriptors are experimental and MUST be verified on actual devices.
"""
from __future__ import annotations

import re
from time import monotonic
from collections import OrderedDict
from collections.abc import Mapping
from threading import Lock
from typing import Any
from urllib.parse import urlsplit
from .catalog_pages import PublicCatalogSnapshot, YT_WINDOW, page_envelope
from .open_audio import recording_isrc

VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
BROWSE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{4,160}$")
FILTERS = frozenset({"songs", "videos", "albums", "artists", "playlists"})
PLAYLIST_ID_RE = re.compile(r"^(?:VL)?(?:PL|OLAK5uy_|RD)[A-Za-z0-9_-]{8,180}$")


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
            and ((host.endswith(".googlevideo.com") and host != ".googlevideo.com")
                 or (host.endswith(".c.youtube.com") and host != ".c.youtube.com"))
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

    # Supported formats are sourced ONLY from sigma67/ytmusicapi.get_song().
    # These are signed, short-lived URLs, never downloaded/proxied/cached here.
    audio_options: list[dict[str, Any]] = []
    video_options: list[dict[str, Any]] = []

    def media_descriptor(fmt: Mapping[str, Any]) -> dict[str, Any] | None:
        mime, url = fmt.get("mimeType"), fmt.get("url")
        if fmt.get("drmFamilies") or fmt.get("drmTrackType"):
            return None
        if not isinstance(mime, str) or not _trusted_media_url(url):
            return None
        if not (mime.startswith("audio/") or mime.startswith("video/")):
            return None
        bitrate = fmt.get("bitrate")
        bitrate = bitrate if type(bitrate) is int and 0 < bitrate <= 100_000_000 else 0
        return {"url": url, "mimeType": mime, "bitrate": bitrate}

    # Audio is generally in adaptiveFormats, video+audio muxed files are usually
    # in formats. Separate video-only adaptive formats cannot be played with an
    # HTML <video> element while also decoding separate audio without MSE.
    for fmt in formats[:128]:
        if isinstance(fmt, Mapping):
            desc = media_descriptor(fmt)
            if desc is not None and desc["mimeType"].startswith("audio/"):
                audio_options.append(desc)
    progressive = streaming.get("formats")
    if isinstance(progressive, list):
        for fmt in progressive[:64]:
            if not isinstance(fmt, Mapping):
                continue
            desc = media_descriptor(fmt)
            if desc is None:
                continue
            if desc["mimeType"].startswith("audio/"):
                audio_options.append(desc)
            elif fmt.get("audioQuality") or fmt.get("audioSampleRate") or fmt.get("audioChannels"):
                video_options.append(desc)
    audio_options.sort(key=lambda x: x["bitrate"], reverse=True)
    video_options.sort(key=lambda x: x["bitrate"], reverse=True)

    if embed_allowed:
        result = {**base, "mode": "embedded_video", "status": "OK",
                  "embedUrl": f"https://www.youtube.com/embed/{video}?enablejsapi=1",
                  "directAudioAvailable": bool(audio_options),
                  "directVideoAvailable": bool(video_options)}
    else:
        result = {**base, "mode": "unavailable", "status": "EMBED_RESTRICTED",
                  "directAudioAvailable": False,
                  "directVideoAvailable": False}
    if not embed_allowed:
        return result

    if direct_audio and (audio_options or video_options):
        result["mode"] = "ytmusicapi_direct"
        result["audio"] = audio_options[0] if audio_options else None
        result["video"] = video_options[0] if video_options else None
        # Provide a small set of codec alternatives. Browsers vary: Chromium
        # may support Opus/WebM while WebKit often prefers AAC/MP4. Returning
        # only the highest-bitrate format caused a false "no playback" failure.
        # URLs remain ephemeral and responses are explicitly no-store.
        result["audioOptions"] = audio_options[:8]
        result["videoOptions"] = video_options[:6]
        # Note: audio-only streams and muxed video are NOT guaranteed decodable.
        # Browser codec and CORS checks plus real playing events are mandatory.
        result["requiresPlayerConfirmation"] = True
        ttl = streaming.get("expiresInSeconds")
        if isinstance(ttl, str) and ttl.isdigit() and len(ttl) <= 8:
            result["expiresInSeconds"] = int(ttl)
    return result

class YTMusicSource:
    """Inject an instance of ytmusicapi.YTMusic for testability."""

    def __init__(self, client: Any, *, direct_audio: bool = False,
                 audio_fallback: Any | None = None):
        self.client = client
        self.direct_audio = direct_audio
        self.audio_fallback = audio_fallback
        self._signature_timestamp: int | None = None
        self._timestamp_fetched_at: float = 0.0
        self._public_catalog = PublicCatalogSnapshot()
        self._recording_lock = Lock()
        self._recording_details: OrderedDict[str, tuple[float, dict[str, Any]]] = OrderedDict()

    def _remember_recording_details(self, video: str, details: Mapping[str, Any]) -> None:
        """Bounded, public identity metadata only; never retain stream URLs."""
        if details.get("videoId", video) != video:
            return
        title, author = details.get("title"), details.get("author")
        if not all(isinstance(value, str) and 0 < len(value.strip()) <= 240
                   for value in (title, author)):
            return
        length = details.get("lengthSeconds")
        identity = {"title": title, "author": author}
        if details.get("isrc"):
            isrc = recording_isrc(details.get("isrc"))
            if isrc is None:
                return
            identity["isrc"] = isrc
        if isinstance(length, (str, int)) and not isinstance(length, bool):
            if re.fullmatch(r"[1-9][0-9]{0,5}", str(length)):
                identity["lengthSeconds"] = str(length)
        with self._recording_lock:
            self._recording_details[video] = (monotonic() + 900, identity)
            self._recording_details.move_to_end(video)
            while len(self._recording_details) > 512:
                self._recording_details.popitem(last=False)

    def cached_recording_details(self, video: str) -> dict[str, Any] | None:
        with self._recording_lock:
            row = self._recording_details.get(video)
            if row is None:
                return None
            if row[0] <= monotonic():
                del self._recording_details[video]
                return None
            return dict(row[1])

    def search(self, q: str, kind: str | None = None):
        q = search_text(q)
        if kind not in (None, "", *FILTERS):
            raise ProviderInputError("Unsupported search category")
        return self.client.search(q, **({"filter": kind} if kind else {}))

    def search_page(self, q: str, kind: str | None, page: int, size: int):
        q = search_text(q)
        if kind not in (None, "", *FILTERS):
            raise ProviderInputError("Unsupported search category")
        start = (page - 1) * size
        if start >= YT_WINDOW:
            return page_envelope([], page, size, False)

        def provider_window():
            data = self.search(q, kind)
            if not isinstance(data, list):
                raise RuntimeError("Invalid public catalog search response")
            return data[:YT_WINDOW]

        window = self._public_catalog.read(("search", kind or "", q), provider_window)
        return page_envelope(window[start:start + size], page, size, start + size < len(window))

    def suggestions(self, q: str):
        return self.client.get_search_suggestions(search_text(q))

    def home(self, limit: int = 5):
        if type(limit) is not int or not 1 <= limit <= 10:
            raise ProviderInputError("Home limit must be 1–10")
        return self.client.get_home(limit=limit)

    def explore(self):
        return self.client.get_explore()

    def charts(self, country: str = "ZZ"):
        if not isinstance(country, str) or not re.fullmatch(r"[A-Z]{2}", country):
            raise ProviderInputError("Country must be two capital letters")
        return self.client.get_charts(country=country)

    def moods(self):
        return self.client.get_mood_categories()

    def mood_shelves(self, params: str):
        """Real YouTube Music mood/genre sections, using provider category IDs.

        The category token must come from get_mood_categories, never from a
        free-form search prompt or user-supplied URL.
        """
        if not isinstance(params, str) or not re.fullmatch(r"[A-Za-z0-9_-]{6,300}", params):
            raise ProviderInputError("Invalid YouTube Music mood category")
        return self.client.get_mood_playlists(params)

    def related(self, browse: str):
        return self.client.get_song_related(browse_id(browse))

    def credits(self, browse: str):
        if not isinstance(browse, str) or not browse.startswith("MPTC"):
            raise ProviderInputError("Invalid credits browse ID")
        return self.client.get_song_credits(browse_id(browse))

    def artist(self, artist: str):
        artist = browse_id(artist)
        return self._public_catalog.read(("artist", artist), lambda: self.client.get_artist(artist))

    def artist_releases(self, artist: str, kind: str):
        """Get real, provider-linked expanded artist discography.

        get_artist returns only top songs/albums and the browseId/params
        pointers needed to fetch their actual full provider collections.
        """
        artist = browse_id(artist)
        if kind not in ("songs", "videos", "albums", "singles"):
            raise ProviderInputError("Unsupported artist release category")
        data = self.artist(artist)
        section = data.get(kind) if isinstance(data, Mapping) else None
        if not isinstance(section, Mapping):
            return {"kind": kind, "results": []}
        section_id = section.get("browseId")
        if not isinstance(section_id, str) or not BROWSE_ID_RE.fullmatch(section_id):
            return {"kind": kind, "results": []}
        if kind in ("songs", "videos"):
            if not PLAYLIST_ID_RE.fullmatch(section_id):
                return {"kind": kind, "results": []}
            details = self.client.get_playlist(playlistId=section_id, limit=100)
            tracks = details.get("tracks", []) if isinstance(details, Mapping) else []
            return {"kind": kind, "results": tracks if isinstance(tracks, list) else []}
        params = section.get("params")
        if not isinstance(params, str) or not re.fullmatch(r"[A-Za-z0-9_=-]{4,512}", params):
            return {"kind": kind, "results": []}
        releases = self._public_catalog.read(
            ("artist-releases", section_id, params),
            lambda: self.client.get_artist_albums(section_id, params, limit=100),
        )
        return {"kind": kind, "results": releases if isinstance(releases, list) else []}

    def album(self, album: str):
        return self.client.get_album(browse_id(album))

    def playlist(self, playlist: str):
        if not isinstance(playlist, str) or PLAYLIST_ID_RE.fullmatch(playlist) is None:
            raise ProviderInputError("Invalid playlist ID")
        # Playlist entries are provider metadata; no media bytes are stored.
        return self.client.get_playlist(playlistId=playlist, limit=40)

    def queue(self, video: str, limit: int = 25):
        video_id(video)
        if type(limit) is not int or not 1 <= limit <= 100:
            raise ProviderInputError("Queue limit must be 1–100")
        return self.client.get_watch_playlist(videoId=video, limit=limit)

    def song_radio(self, video: str, limit: int = 50):
        """Provider-generated music radio; only song/queue metadata returned.

        The player still resolves individual songs through the existing,
        unverified media transport, with no server-side audio retrieval.
        """
        video_id(video)
        if type(limit) is not int or not 1 <= limit <= 100:
            raise ProviderInputError("Radio limit must be 1–100")
        return self.client.get_watch_playlist(videoId=video, radio=True, limit=limit)

    def lyrics(self, browse: str):
        return self.client.get_lyrics(browse_id(browse), timestamps=True)

    def guest_playback(self, video: str):
        """Offer an unverified public-video iframe, without account credentials.

        Track IDs originate from ytmusicapi discovery. The browser's embedded
        player performs the only real playability check; this route never
        reads cookies, calls get_song, extracts bytes or claims sound.
        """
        video_id(video)
        return {
            "provider": "ytmusicapi",
            "videoId": video,
            "mode": "embedded_video_attempt",
            "status": "GUEST_PUBLIC_UNVERIFIED",
            "embedUrl": f"https://www.youtube.com/embed/{video}?enablejsapi=1",
            "requiresPlayerConfirmation": True,
            "streamVerified": False,
            "directAudioAvailable": False,
            "directVideoAvailable": False,
        }

    def playback(self, video: str):
        video_id(video)
        # sigma67/ytmusicapi documents that its default timestamp may create
        # invalid streaming URLs. Query the upstream timestamp once per 15 min
        # (memory only). This is NOT a cipher-decipher/DRM bypass.
        timestamp: int | None = self._signature_timestamp
        if self.direct_audio and (
            timestamp is None or monotonic() - self._timestamp_fetched_at > 900
        ):
            getter = getattr(self.client, "get_signatureTimestamp", None)
            if callable(getter):
                try:
                    result = getter()
                    if type(result) is int and 1 <= result <= 10_000_000:
                        timestamp = result
                        self._signature_timestamp = result
                        self._timestamp_fetched_at = monotonic()
                    else:
                        timestamp = None
                except Exception:
                    timestamp = None
        if timestamp is not None and self.direct_audio:
            response = self.client.get_song(video, signatureTimestamp=timestamp)
        else:
            response = self.client.get_song(video)
        if not isinstance(response, Mapping):
            raise RuntimeError("Invalid upstream player response")
        result = normalize_playback(video, response, direct_audio=self.direct_audio)
        details = response.get("videoDetails")
        if isinstance(details, Mapping):
            self._remember_recording_details(video, details)
        if (self.direct_audio and self.audio_fallback is not None
                and result.get("status") == "OK" and not result.get("audioOptions")
                and isinstance(details, Mapping)):
            result = self._attach_open_audio(result, details)
        return result

    def _attach_open_audio(self, result: dict[str, Any], details: Mapping[str, Any]) -> dict[str, Any]:
        try:
            audio = self.audio_fallback.resolve(details) if self.audio_fallback is not None else None
        except Exception:
            # Keep the primary catalog and video player working during a
            # fallback outage without exposing upstream response details.
            audio = None
        if audio:
            result.update({"mode":"open_audio", "status":"OPEN_LICENSED_AUDIO_MATCH",
                           "publisherAudio":audio, "directAudioAvailable":True})
        return result

    def open_audio_playback(self, video: str, *, cached_details: Mapping[str, Any] | None = None) -> dict[str, Any]:
        """Lazy public-domain/Creative-Commons lookup after primary URLs fail."""
        video_id(video)
        base = {"provider":"ytmusicapi", "videoId":video, "streamVerified":False,
                "mode":"unavailable", "status":"AUDIO_UNAVAILABLE",
                "directAudioAvailable":False}
        if self.audio_fallback is None:
            return base
        try:
            details = cached_details if cached_details is not None else self.cached_recording_details(video)
            if details is None:
                response = self.client.get_song(video)
                details = response.get("videoDetails") if isinstance(response, Mapping) else None
                if not isinstance(details, Mapping) or details.get("videoId", video) != video:
                    return base
                self._remember_recording_details(video, details)
            audio = self.audio_fallback.resolve(details)
        except Exception:
            return base
        if not audio:
            return base
        base.update({"mode":"open_audio", "status":"OPEN_LICENSED_AUDIO_MATCH",
                     "publisherAudio":audio, "directAudioAvailable":True})
        return base
