"""Breezze-owned, anonymous YouTube Music catalog discovery.

Public metadata only. No account credentials, sessions, media extraction,
player decoding, cookies, proxying, media bytes, or download support.

This intentionally reimplements a small read-only public discovery surface,
rather than copying ytmusicapi's parser or requiring Google sign-in.
The upstream web protocol is unofficial and may change.
"""
from __future__ import annotations

from collections import deque
from datetime import datetime, timezone
import json
import re
from threading import Lock
from time import monotonic
from typing import Any, Callable
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from .public_page_optimizer import PublicPageOptimizer, PublicPageUnavailable

BASE_URL = "https://music.youtube.com"
# Public web-client protocol identifier, NOT a user credential or secret.
PUBLIC_CLIENT_KEY = "AIzaSyC9XL3ZjWddXya6X74dJoCTL-WEYFDNX30"
WEB_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:88.0) Gecko/20100101 Firefox/88.0"
VIDEO = re.compile(r"^[A-Za-z0-9_-]{11}$")
BROWSE = re.compile(r"^[A-Za-z0-9_-]{4,180}$")
KEY = re.compile(r'"INNERTUBE_API_KEY"\s*:\s*"([A-Za-z0-9_-]{20,90})"')
VERSION = re.compile(r'"INNERTUBE_CLIENT_VERSION"\s*:\s*"([0-9.]{6,40})"')
FILTERS = frozenset({"songs", "videos", "artists", "albums", "playlists"})
# Explicit public search category selectors, not Google account/session tokens.
# Return precise music categories instead of searching globally then filtering.
_SEARCH_PREFIX = "EgWKAQ"
_SEARCH_SUFFIX = "AWoMEA4QChADEAQQCRAF"
PUBLIC_SEARCH_PARAMS = {
    "songs": _SEARCH_PREFIX + "II" + _SEARCH_SUFFIX,
    "videos": _SEARCH_PREFIX + "IQ" + _SEARCH_SUFFIX,
    "albums": _SEARCH_PREFIX + "IY" + _SEARCH_SUFFIX,
    "artists": _SEARCH_PREFIX + "Ig" + _SEARCH_SUFFIX,
    "playlists": "Eg-KAQwIABAAGAAgACgBMABqChAEEAMQCRAFEAo%3D",
}
MAX_BYTES = 2_000_000
# Large public mood categories can contain hundreds of music cards.
# Only this specific anonymous browse endpoint gets the larger bounded limit.
MAX_MOOD_BYTES = 8_000_000


class GuestDiscoveryUnavailable(RuntimeError):
    """Anonymous public discovery failed; never imply credentials are needed."""


def _path(value: Any, *keys: Any) -> Any:
    for key in keys:
        if isinstance(value, dict) and isinstance(key, str):
            value = value.get(key)
        elif isinstance(value, list) and isinstance(key, int) and 0 <= key < len(value):
            value = value[key]
        else:
            return None
    return value


def _walk(value: Any, limit: int = 2500):
    """Iterative and bounded: hostile/unexpected upstream nesting cannot recurse forever."""
    nodes = deque([(value, 0)])
    count = 0
    while nodes and count < limit:
        node, depth = nodes.popleft()
        count += 1
        if isinstance(node, dict):
            yield node
            if depth < 22:
                for child in node.values():
                    if isinstance(child, (dict, list)):
                        nodes.append((child, depth + 1))
        elif isinstance(node, list) and depth < 22:
            for child in node[:160]:
                if isinstance(child, (dict, list)):
                    nodes.append((child, depth + 1))


def _text(runs: Any) -> str:
    if not isinstance(runs, list):
        return ""
    return "".join(str(run.get("text", "")) for run in runs[:20]
                   if isinstance(run, dict))[:250].strip()


def _endpoint(node: Any, name: str) -> dict[str, Any] | None:
    for obj in _walk(node, limit=100):
        value = obj.get(name)
        if isinstance(value, dict):
            return value
    return None


def _thumbnail(node: Any) -> list[dict[str, str]]:
    for obj in _walk(node, limit=100):
        options = obj.get("thumbnails")
        if not isinstance(options, list):
            continue
        found = []
        for item in options[-4:]:
            url = item.get("url") if isinstance(item, dict) else None
            if isinstance(url, str) and url.startswith("https://") and len(url) < 2048:
                found.append({"url": url})
        if found:
            return found
    return []


def _parse_result(item: dict[str, Any]) -> dict[str, Any] | None:
    columns = item.get("flexColumns")
    main = _path(columns, 0, "musicResponsiveListItemFlexColumnRenderer", "text", "runs")
    subtitle = _path(columns, 1, "musicResponsiveListItemFlexColumnRenderer", "text", "runs")
    main = main if isinstance(main, list) else _path(item, "title", "runs")
    subtitle = subtitle if isinstance(subtitle, list) else (_path(item, "subtitle", "runs") or
                                                              _path(item, "longBylineText", "runs"))
    title = _text(main)
    if not title:
        return None
    # A browse endpoint on the TITLE, not the subtitle's artist link.
    nav = _path(main, 0, "navigationEndpoint")
    if not isinstance(nav, dict):
        nav = item.get("navigationEndpoint") or {}
    watch = _path(nav, "watchEndpoint") or _endpoint(item, "watchEndpoint")
    if not isinstance(watch, dict) and isinstance(item.get("videoId"), str):
        watch = {"videoId": item["videoId"]}
    if not isinstance(watch, dict) and isinstance(item.get("playlistItemData"), dict):
        watch = {"videoId": item["playlistItemData"].get("videoId")}

    browse = _path(nav, "browseEndpoint")
    if not isinstance(browse, dict):
        browse = _endpoint(item, "browseEndpoint")
    video_id = watch.get("videoId") if isinstance(watch, dict) else None
    browse_id = browse.get("browseId") if isinstance(browse, dict) else None
    video_id = video_id if isinstance(video_id, str) and VIDEO.fullmatch(video_id) else None
    browse_id = browse_id if isinstance(browse_id, str) and BROWSE.fullmatch(browse_id) else None
    if not video_id and not browse_id:
        return None
    page_type = _path(browse, "browseEndpointContextSupportedConfigs",
                      "browseEndpointContextMusicConfig", "pageType") or ""
    if video_id:
        music_type = _path(watch, "watchEndpointMusicSupportedConfigs",
                           "watchEndpointMusicConfig", "musicVideoType") or ""
        result_type = "video" if music_type == "MUSIC_VIDEO_TYPE_OMV" else "song"
    elif page_type == "MUSIC_PAGE_TYPE_ARTIST" or browse_id.startswith("UC"):
        result_type = "artist"
    elif page_type == "MUSIC_PAGE_TYPE_ALBUM" or browse_id.startswith("MPRE"):
        result_type = "album"
    else:
        result_type = "playlist"
    # Use provider-linked artist names only, not duration/album names.
    artists = []
    if isinstance(subtitle, list):
        for run in subtitle[:24]:
            if not isinstance(run, dict):
                continue
            artist = _text([run])
            endpoint = _path(run, "navigationEndpoint", "browseEndpoint")
            artist_id = endpoint.get("browseId") if isinstance(endpoint, dict) else None
            if artist and isinstance(artist_id, str) and artist_id.startswith("UC"):
                if artist not in artists:
                    artists.append(artist)
    result: dict[str, Any] = {
        "title": title, "resultType": result_type, "thumbnails": _thumbnail(item),
    }
    if artists:
        result["artists"] = [{"name": name} for name in artists[:6]]
    if video_id:
        result["videoId"] = video_id
    if browse_id and not video_id:
        result["browseId"] = browse_id
    return result


def parse_search(response: Any, category: str | None = None) -> list[dict[str, Any]]:
    """Emit the existing Breezze catalog contract from genuine provider IDs."""
    if not isinstance(response, dict) or isinstance(response.get("error"), dict):
        raise GuestDiscoveryUnavailable("Public catalog response unavailable")
    target = category.rstrip("s") if category else None
    if category == "playlists":
        target = "playlist"
    results, seen = [], set()
    for node in _walk(response):
        renderer = (node.get("musicResponsiveListItemRenderer")
                    or node.get("musicTwoRowItemRenderer")
                    or node.get("playlistPanelVideoRenderer"))
        if not isinstance(renderer, dict):
            continue
        parsed = _parse_result(renderer)
        if parsed is None or (target and parsed["resultType"] != target):
            continue
        key = parsed.get("videoId") or parsed.get("browseId")
        if key in seen:
            continue
        seen.add(key)
        results.append(parsed)
        if len(results) >= 60:
            break
    return results


def parse_suggestions(response: Any) -> list[str]:
    if not isinstance(response, dict) or isinstance(response.get("error"), dict):
        raise GuestDiscoveryUnavailable("Public suggestions unavailable")
    found, seen = [], set()
    for node in _walk(response):
        suggestion = node.get("searchSuggestionRenderer")
        if not isinstance(suggestion, dict):
            continue
        value = _text(_path(suggestion, "suggestion", "runs"))
        if 0 < len(value) <= 160 and value.casefold() not in seen:
            found.append(value)
            seen.add(value.casefold())
        if len(found) >= 12:
            break
    return found


def _page_metadata(response: Any, generic: str) -> tuple[str, list[dict[str, str]]]:
    """Read visible provider page headers, not a guessed playlist or album title."""
    for obj in _walk(response):
        for kind in ("musicDetailHeaderRenderer",
                     "musicEditablePlaylistDetailHeaderRenderer",
                     "musicResponsiveHeaderRenderer",
                     "musicImmersiveHeaderRenderer"):
            header = obj.get(kind)
            if isinstance(header, dict):
                title = _text(_path(header, "title", "runs"))
                if title:
                    return title, _thumbnail(header)
    return generic, []


def parse_home(response: Any, *, limit: int = 10) -> list[dict[str, Any]]:
    """Keep provider shelf titles and real browse/watch IDs; never invent tracks."""
    if not isinstance(response, dict) or isinstance(response.get("error"), dict):
        raise GuestDiscoveryUnavailable("Public Home unavailable")
    shelves: list[dict[str, Any]] = []
    for node in _walk(response):
        for key in ("musicCarouselShelfRenderer", "musicShelfRenderer"):
            renderer = node.get(key)
            if not isinstance(renderer, dict):
                continue
            contents = renderer.get("contents")
            if not isinstance(contents, list):
                continue
            tracks = parse_search({"contents": contents})
            if not tracks:
                continue
            title = (_text(_path(renderer, "header", "musicCarouselShelfBasicHeaderRenderer",
                                 "title", "runs")) or _text(_path(renderer, "title", "runs")))
            if not title:
                continue
            shelves.append({"title": title[:120], "contents": tracks})
            if len(shelves) >= limit:
                return shelves
    if not shelves:
        raise GuestDiscoveryUnavailable("Home renderer structure unavailable")
    return shelves


def parse_artist(response: Any, browse: str) -> dict[str, Any]:
    """Minimum authenticated-free artist detail contract from public browse."""
    if not isinstance(response, dict) or isinstance(response.get("error"), dict):
        raise GuestDiscoveryUnavailable("Public artist unavailable")
    title, artwork = _page_metadata(response, "")
    if not title:
        raise GuestDiscoveryUnavailable("Public artist header unavailable")
    results: dict[str, list[dict[str, Any]]] = {
        "songs": [], "videos": [], "albums": [], "singles": [], "related": [],
    }
    pointers: dict[str, dict[str, str]] = {}
    for node in _walk(response):
        for kind in ("musicCarouselShelfRenderer", "musicShelfRenderer"):
            shelf = node.get(kind)
            if not isinstance(shelf, dict):
                continue
            heading = (_text(_path(shelf, "header",
                                   "musicCarouselShelfBasicHeaderRenderer", "title", "runs"))
                       or _text(_path(shelf, "title", "runs"))).casefold()
            if not heading:
                continue
            entries = parse_search({"contents": shelf.get("contents", [])})
            if not entries:
                continue
            if "singles" in heading:
                key = "singles"
            elif "albums" in heading or "releases" in heading:
                key = "albums"
            elif "video" in heading:
                key = "videos"
            elif "artists" in heading or "similar" in heading:
                key = "related"
            elif "song" in heading or "popular" in heading:
                key = "songs"
            else:
                continue
            results[key].extend(entries)
            # Exact "See all" browse pointers come from this shelf's header.
            # Never derive an artist/album pointer from a random result card.
            heading_runs = (_path(shelf, "header", "musicCarouselShelfBasicHeaderRenderer",
                                  "title", "runs") or _path(shelf, "title", "runs"))
            pointer = _path(heading_runs, 0, "navigationEndpoint", "browseEndpoint")
            if not isinstance(pointer, dict):
                pointer = _path(shelf, "header", "musicCarouselShelfBasicHeaderRenderer",
                                "moreContentButton", "buttonRenderer",
                                "navigationEndpoint", "browseEndpoint")
            if isinstance(pointer, dict):
                pid, params = pointer.get("browseId"), pointer.get("params")
                if isinstance(pid, str) and BROWSE.fullmatch(pid):
                    hints = {"browseId": pid}
                    if isinstance(params, str) and re.fullmatch(r"[A-Za-z0-9_=-]{4,512}", params):
                        hints["params"] = params
                    pointers[key] = hints
    if not any(results.values()):
        raise GuestDiscoveryUnavailable("Public artist sections unavailable")
    return {
        "name": title, "thumbnails": artwork, "browseId": browse,
        "songs": {"results": results["songs"][:60], **pointers.get("songs", {})},
        "videos": {"results": results["videos"][:60], **pointers.get("videos", {})},
        "albums": {"results": results["albums"][:60], **pointers.get("albums", {})},
        "singles": {"results": results["singles"][:60], **pointers.get("singles", {})},
        "related": {"results": results["related"][:60]},
    }


def parse_watch_queue(response: Any, video_id: str, *, limit: int = 25) -> dict[str, Any]:
    if not isinstance(response, dict) or isinstance(response.get("error"), dict):
        raise GuestDiscoveryUnavailable("Public watch queue unavailable")
    tracks = parse_search(response)
    tracks = [track for track in tracks if isinstance(track.get("videoId"), str)]
    if len({track["videoId"] for track in tracks}) < 2 or not any(
            track["videoId"] != video_id for track in tracks):
        # A solitary item is only the current song, NOT a functioning
        # radio or Up Next queue. Let the existing public provider try.
        raise GuestDiscoveryUnavailable("Public watch queue is incomplete")
    linked = {}
    for obj in _walk(response):
        endpoint = obj.get("browseEndpoint")
        if not isinstance(endpoint, dict):
            continue
        browse_id = endpoint.get("browseId")
        page_type = _path(endpoint, "browseEndpointContextSupportedConfigs",
                          "browseEndpointContextMusicConfig", "pageType")
        if not isinstance(browse_id, str) or not BROWSE.fullmatch(browse_id):
            continue
        if page_type == "MUSIC_PAGE_TYPE_TRACK_LYRICS":
            linked["lyrics"] = browse_id
        elif page_type == "MUSIC_PAGE_TYPE_TRACK_RELATED":
            linked["related"] = browse_id
    return {"tracks": tracks[:limit], "videoId": video_id, **linked}


def parse_explore(response: Any) -> dict[str, Any]:
    """Only call sections 'trending', 'top', etc. when provider titles agree."""
    shelves = parse_home(response, limit=20)
    release_cards: list[dict[str, Any]] = []
    videos: list[dict[str, Any]] = []
    top_songs: list[dict[str, Any]] = []
    trending: list[dict[str, Any]] = []
    for shelf in shelves:
        label = shelf["title"].casefold()
        items = shelf["contents"]
        if any(term in label for term in ("release", "new album", "latest album")):
            release_cards.extend([x for x in items if x.get("resultType") == "album"])
        if "video" in label:
            videos.extend([x for x in items if x.get("resultType") == "video"])
        if "top" in label or "popular" in label or "hit" in label:
            top_songs.extend([x for x in items if x.get("resultType") == "song"])
        if "trending" in label:
            trending.extend([x for x in items if x.get("resultType") == "song"])
    if not (release_cards or videos or top_songs or trending):
        raise GuestDiscoveryUnavailable("Explore section categories unavailable")
    return {
        "new_releases": release_cards[:40],
        "new_videos": videos[:40],
        "top_songs": {"items": top_songs[:40]},
        "trending": {"items": trending[:40]},
    }


def parse_mood_categories(response: Any) -> dict[str, list[dict[str, str]]]:
    if not isinstance(response, dict) or isinstance(response.get("error"), dict):
        raise GuestDiscoveryUnavailable("Public mood directory unavailable")
    groups: dict[str, list[dict[str, str]]] = {}
    seen: set[str] = set()
    for node in _walk(response):
        for key in ("musicCarouselShelfRenderer", "musicGridRenderer",
                    "gridRenderer", "musicShelfRenderer"):
            shelf = node.get(key)
            if not isinstance(shelf, dict):
                continue
            heading = (_text(_path(shelf, "header", "musicCarouselShelfBasicHeaderRenderer",
                                   "title", "runs")) or _text(_path(shelf, "title", "runs"))
                       or "Moods & genres")
            entries = []
            for child in _walk(shelf):
                button = child.get("musicNavigationButtonRenderer")
                if not isinstance(button, dict):
                    continue
                title = (_text(_path(button, "buttonText", "runs"))
                         or _text(_path(button, "text", "runs")))
                endpoint = (_path(button, "clickCommand", "browseEndpoint")
                            or _endpoint(button, "browseEndpoint"))
                params = endpoint.get("params") if isinstance(endpoint, dict) else None
                if (title and isinstance(params, str) and
                        re.fullmatch(r"[A-Za-z0-9_-]{6,300}", params) and
                        params not in seen):
                    seen.add(params)
                    entries.append({"title": title, "params": params})
            if entries:
                groups.setdefault(heading[:90], []).extend(entries[:60])
            if len(seen) >= 100:
                break
    if not groups:
        raise GuestDiscoveryUnavailable("Public mood category renderer unavailable")
    return groups


def parse_mood_playlists(response: Any) -> list[dict[str, Any]]:
    tracks = parse_search(response, "playlists")
    playlists: list[dict[str, Any]] = []
    for row in tracks:
        browse = row.get("browseId")
        if isinstance(browse, str) and browse.startswith("VL"):
            browse = browse[2:]
        if (isinstance(browse, str) and
                re.fullmatch(r"(?:PL|OLAK5uy_|RD)[A-Za-z0-9_-]{8,180}", browse)):
            playlists.append({
                "playlistId": browse, "title": row["title"],
                "thumbnails": row.get("thumbnails", []),
            })
    if not playlists:
        raise GuestDiscoveryUnavailable("No public mood playlists could be decoded")
    return playlists[:60]


def _public_playlist_card(row: dict[str, Any]) -> dict[str, Any] | None:
    if row.get("resultType") != "playlist":
        return None
    browse = row.get("browseId")
    if isinstance(browse, str) and browse.startswith("VL"):
        browse = browse[2:]
    if not isinstance(browse, str) or not re.fullmatch(
            r"(?:PL|OLAK5uy_|RD)[A-Za-z0-9_-]{8,180}", browse):
        return None
    return {"playlistId": browse, "title": row["title"],
            "thumbnails": row.get("thumbnails", [])}


def parse_charts(response: Any) -> dict[str, list[dict[str, Any]]]:
    """Group only explicit upstream chart headings, never fabricated rankings."""
    if not isinstance(response, dict) or isinstance(response.get("error"), dict):
        raise GuestDiscoveryUnavailable("Public charts unavailable")
    groups: dict[str, list[dict[str, Any]]] = {
        "daily": [], "weekly": [], "videos": [], "genres": [], "languages": [],
    }
    for node in _walk(response):
        shelf = node.get("musicCarouselShelfRenderer") or node.get("musicShelfRenderer")
        if not isinstance(shelf, dict):
            continue
        heading = (_text(_path(shelf, "header", "musicCarouselShelfBasicHeaderRenderer",
                               "title", "runs")) or _text(_path(shelf, "title", "runs"))).casefold()
        if "daily" in heading or "today" in heading:
            key = "daily"
        elif "week" in heading:
            key = "weekly"
        elif "video" in heading:
            key = "videos"
        elif "genre" in heading:
            key = "genres"
        elif "language" in heading:
            key = "languages"
        else:
            continue
        for row in parse_search({"contents": shelf.get("contents", [])}):
            item = _public_playlist_card(row)
            if item and not any(x["playlistId"] == item["playlistId"] for x in groups[key]):
                groups[key].append(item)
        groups[key] = groups[key][:30]
    if not any(groups.values()):
        raise GuestDiscoveryUnavailable("Public chart shelves unavailable")
    return groups


class NativeGuestDiscovery:
    """Small independent InnerTube client with no per-user Google login.

    Transports can be injected for deterministic, offline contract testing.
    Only a hardcoded upstream hostname is reachable; inputs cannot form URLs.
    """

    def __init__(self, *, fetch_home: Callable[[], str] | None = None,
                 send_json: Callable[[str, dict[str, Any], str, str], Any] | None = None):
        self._fetch_home = fetch_home
        self._send_json = send_json or self._post_json
        self._lock = Lock()
        self._config: tuple[str, str] | None = None
        self._expires = 0.0
        self._public_pages = PublicPageOptimizer()

    @staticmethod
    def _download_home() -> str:
        request = Request(BASE_URL + "/", headers={
            "User-Agent": WEB_USER_AGENT,
            "Accept": "text/html",
        })
        try:
            with urlopen(request, timeout=8) as response:
                data = response.read(500_001)
            if len(data) > 500_000:
                raise GuestDiscoveryUnavailable("Catalog bootstrap exceeded size limit")
            return data.decode("utf-8", errors="replace")
        except (OSError, HTTPError, URLError, TimeoutError) as exc:
            raise GuestDiscoveryUnavailable("Public catalog bootstrap unavailable") from None

    @staticmethod
    def _post_json(endpoint: str, payload: dict[str, Any], key: str, version: str) -> Any:
        # The URL is never influenced by a user query, token, or track metadata.
        assert endpoint in ("search", "music/get_search_suggestions", "browse", "next")
        url = BASE_URL + "/youtubei/v1/" + endpoint + "?" + urlencode({
            "key": key, "prettyPrint": "false",
        })
        request = Request(url, data=json.dumps(payload).encode("utf-8"), headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Origin": BASE_URL,
            "Referer": BASE_URL + "/",
            "X-YouTube-Client-Name": "67",
            "X-YouTube-Client-Version": version,
            "User-Agent": WEB_USER_AGENT,
        }, method="POST")
        limit = (MAX_MOOD_BYTES if endpoint == "browse" and
                 payload.get("browseId") == "FEmusic_moods_and_genres_category"
                 else MAX_BYTES)
        try:
            with urlopen(request, timeout=8) as response:
                data = response.read(limit + 1)
            if len(data) > limit:
                raise GuestDiscoveryUnavailable("Catalog response exceeded size limit")
            return json.loads(data)
        except HTTPError as error:
            # Expose only coarse HTTP categories; never echo upstream bodies,
            # signed URLs, account headers or any provider error message.
            if error.code in (401, 403):
                raise GuestDiscoveryUnavailable("Public catalog upstream access restricted") from None
            if error.code == 400:
                raise GuestDiscoveryUnavailable("Public catalog upstream rejected request") from None
            if error.code == 429:
                raise GuestDiscoveryUnavailable("Public catalog upstream rate limited") from None
            raise GuestDiscoveryUnavailable("Public catalog temporarily unavailable") from None
        except (OSError, URLError, TimeoutError, ValueError):
            raise GuestDiscoveryUnavailable("Public catalog temporarily unavailable") from None

    def _client_config(self) -> tuple[str, str]:
        # Avoid a brittle and unnecessary homepage/bootstrap network roundtrip
        # on every startup. The public WEB_REMIX protocol uses this public
        # client identifier and a date-based version; no account tokens.
        if self._fetch_home is None:
            return (PUBLIC_CLIENT_KEY,
                    "1." + datetime.now(timezone.utc).strftime("%Y%m%d") + ".01.00")
        with self._lock:
            if self._config and monotonic() < self._expires:
                return self._config
            html = self._fetch_home()
            if not isinstance(html, str):
                raise GuestDiscoveryUnavailable("Unexpected catalog bootstrap response")
            key, version = KEY.search(html), VERSION.search(html)
            if key is None or version is None:
                raise GuestDiscoveryUnavailable("Public catalog configuration changed")
            self._config = (key.group(1), version.group(1))
            self._expires = monotonic() + 1800
            return self._config

    def _request(self, endpoint: str, fields: dict[str, Any], *,
                 region: str = "US") -> Any:
        if not isinstance(region, str) or not re.fullmatch(r"[A-Z]{2}", region):
            raise ValueError("Invalid public catalog region")
        key, version = self._client_config()
        payload = {"context": {"client": {
            "clientName": "WEB_REMIX",
            "clientVersion": version,
            "hl": "en", "gl": region,
        }}, **fields}
        # Cache ONLY fixed public directory pages. Never cache searches,
        # playlist/artist IDs (which may be unlisted), mood params, private
        # sessions, audio descriptors, next queues or any request payload.
        stable_public = (
            endpoint == "browse"
            and fields.get("browseId") in {
                "FEmusic_home", "FEmusic_explore", "FEmusic_charts",
                "FEmusic_moods_and_genres",
            }
            and set(fields) == {"browseId"}
        )
        if stable_public:
            page_key = "public:" + region + ":" + fields["browseId"]
            try:
                return self._public_pages.run(
                    page_key, lambda: self._send_json(endpoint, payload, key, version))
            except PublicPageUnavailable as exc:
                raise GuestDiscoveryUnavailable("Public music page temporarily unavailable") from None
        return self._send_json(endpoint, payload, key, version)

    def public_page_stats(self) -> dict[str, int]:
        return self._public_pages.snapshot()

    def search(self, query: str, *, filter: str | None = None) -> list[dict[str, Any]]:
        if not isinstance(query, str) or not 1 <= len(query.strip()) <= 160 or filter not in (None, *FILTERS):
            raise ValueError("Invalid public music search request")
        fields = {"query": query.strip()}
        if filter:
            fields["params"] = PUBLIC_SEARCH_PARAMS[filter]
        return parse_search(self._request("search", fields), filter)

    def get_search_suggestions(self, query: str) -> list[str]:
        if not isinstance(query, str) or not 1 <= len(query.strip()) <= 160:
            raise ValueError("Invalid public music suggestion query")
        return parse_suggestions(self._request("music/get_search_suggestions", {
            "input": query.strip(),
        }))

    def get_playlist(self, playlistId: str, limit: int = 40) -> dict[str, Any]:
        """A PUBLIC playlist only; a private playlist may legitimately fail."""
        if (not isinstance(playlistId, str) or not
                re.fullmatch(r"^(?:VL)?(?:PL|OLAK5uy_|RD)[A-Za-z0-9_-]{8,180}$", playlistId) or
                type(limit) is not int or not 1 <= limit <= 100):
            raise ValueError("Invalid public playlist request")
        browse_id = playlistId if playlistId.startswith("VL") else "VL" + playlistId
        page = self._request("browse", {"browseId": browse_id})
        tracks = [entry for entry in parse_search(page) if "videoId" in entry]
        if not tracks:
            raise GuestDiscoveryUnavailable("Public playlist has no readable track renderers")
        title, thumbnails = _page_metadata(page, "Playlist")
        return {"title": title, "thumbnails": thumbnails, "tracks": tracks[:limit]}

    def get_album(self, browseId: str) -> dict[str, Any]:
        if not isinstance(browseId, str) or not BROWSE.fullmatch(browseId):
            raise ValueError("Invalid public album request")
        page = self._request("browse", {"browseId": browseId})
        tracks = [entry for entry in parse_search(page) if "videoId" in entry]
        if not tracks:
            raise GuestDiscoveryUnavailable("Public album has no readable track renderers")
        title, thumbnails = _page_metadata(page, "Album")
        return {"title": title, "thumbnails": thumbnails, "tracks": tracks}


    def get_charts(self, country: str = "ZZ"):
        if not isinstance(country, str) or not re.fullmatch(r"[A-Z]{2}", country):
            raise ValueError("Invalid charts country")
        return parse_charts(
            self._request("browse", {"browseId": "FEmusic_charts"},
                          region=country if country != "ZZ" else "US"))

    def get_song_related(self, browseId: str):
        if not isinstance(browseId, str) or not BROWSE.fullmatch(browseId):
            raise ValueError("Invalid related browse ID")
        return parse_home(self._request("browse", {"browseId": browseId}), limit=10)

    def get_artist_albums(self, channelId: str, params: str, limit: int = 100):
        if not isinstance(channelId, str) or not BROWSE.fullmatch(channelId):
            raise ValueError("Invalid artist release browse ID")
        if not isinstance(params, str) or not re.fullmatch(r"[A-Za-z0-9_=-]{4,512}", params):
            raise ValueError("Invalid artist release params")
        if type(limit) is not int or not 1 <= limit <= 100:
            raise ValueError("Invalid artist release limit")
        results = parse_search(self._request("browse", {
            "browseId": channelId, "params": params,
        }))
        albums = [x for x in results if x.get("resultType") == "album"]
        if not albums:
            raise GuestDiscoveryUnavailable("No public artist release cards decoded")
        return albums[:limit]

    def get_explore(self):
        return parse_explore(self._request("browse", {"browseId": "FEmusic_explore"}))

    def get_mood_categories(self):
        return parse_mood_categories(
            self._request("browse", {"browseId": "FEmusic_moods_and_genres"})
        )

    def get_mood_playlists(self, params: str):
        if not isinstance(params, str) or not re.fullmatch(r"[A-Za-z0-9_-]{6,300}", params):
            raise ValueError("Invalid public mood category params")
        return parse_mood_playlists(self._request("browse", {
            "browseId": "FEmusic_moods_and_genres_category", "params": params,
        }))

    def get_home(self, limit: int = 5):
        if type(limit) is not int or not 1 <= limit <= 10:
            raise ValueError("Invalid Home limit")
        return parse_home(self._request("browse", {"browseId": "FEmusic_home"}), limit=limit)

    def get_artist(self, browseId: str):
        if not isinstance(browseId, str) or not BROWSE.fullmatch(browseId):
            raise ValueError("Invalid public artist ID")
        return parse_artist(self._request("browse", {"browseId": browseId}), browseId)

    def get_watch_playlist(self, videoId: str, limit: int = 25, radio: bool = False):
        if not isinstance(videoId, str) or not VIDEO.fullmatch(videoId):
            raise ValueError("Invalid watch video ID")
        if type(limit) is not int or not 1 <= limit <= 100 or type(radio) is not bool:
            raise ValueError("Invalid watch queue options")
        fields: dict[str, Any] = {
            "videoId": videoId,
            "playlistId": "RDAMVM" + videoId,
            "enablePersistentPlaylistPanel": True,
            "isAudioOnly": True,
            "tunerSettingValue": "AUTOMIX_SETTING_NORMAL",
        }
        if radio:
            fields["params"] = "wAEB"
        else:
            fields["watchEndpointMusicSupportedConfigs"] = {
                "watchEndpointMusicConfig": {
                    "hasPersistentPlaylistPanel": True,
                    "musicVideoType": "MUSIC_VIDEO_TYPE_ATV",
                }
            }
        return parse_watch_queue(self._request("next", fields), videoId, limit=limit)


class NativeFirstPublicClient:
    """Native anonymous search first; existing public client covers unported routes.

    No authenticated OAuth/browser client may be passed as the legacy backend.
    The server constructor makes its legacy instance with YTMusic() only.
    """

    def __init__(self, native: NativeGuestDiscovery, public_legacy: Any):
        self.native, self.legacy = native, public_legacy

    def search(self, query: str, **options):
        try:
            results = self.native.search(query, filter=options.get("filter"))
            if results:
                return results
        except GuestDiscoveryUnavailable:
            pass
        # A legitimate empty search must stay empty; public legacy can confirm
        # it and supports filtered categories not present on the first page.
        return self.legacy.search(query, **options)

    def get_search_suggestions(self, query: str):
        try:
            return self.native.get_search_suggestions(query)
        except GuestDiscoveryUnavailable:
            return self.legacy.get_search_suggestions(query)

    def get_playlist(self, playlistId: str, limit: int = 40):
        try:
            return self.native.get_playlist(playlistId, limit=limit)
        except GuestDiscoveryUnavailable:
            return self.legacy.get_playlist(playlistId=playlistId, limit=limit)

    def get_album(self, browseId: str):
        try:
            return self.native.get_album(browseId)
        except GuestDiscoveryUnavailable:
            return self.legacy.get_album(browseId)

    def get_charts(self, country: str = "ZZ"):
        try:
            return self.native.get_charts(country)
        except GuestDiscoveryUnavailable:
            return self.legacy.get_charts(country=country)

    def get_song_related(self, browseId: str):
        try:
            return self.native.get_song_related(browseId)
        except GuestDiscoveryUnavailable:
            return self.legacy.get_song_related(browseId)

    def get_artist_albums(self, channelId: str, params: str, limit: int = 100):
        try:
            return self.native.get_artist_albums(channelId, params, limit=limit)
        except GuestDiscoveryUnavailable:
            return self.legacy.get_artist_albums(channelId, params, limit=limit)

    def get_explore(self):
        try:
            return self.native.get_explore()
        except GuestDiscoveryUnavailable:
            return self.legacy.get_explore()

    def get_mood_categories(self):
        try:
            return self.native.get_mood_categories()
        except GuestDiscoveryUnavailable:
            return self.legacy.get_mood_categories()

    def get_mood_playlists(self, params: str):
        try:
            return self.native.get_mood_playlists(params)
        except GuestDiscoveryUnavailable:
            return self.legacy.get_mood_playlists(params)

    def get_home(self, limit: int = 5):
        try:
            shelves = self.native.get_home(limit=limit)
        except GuestDiscoveryUnavailable:
            return self.legacy.get_home(limit=limit)
        # The app asks for ten Home sections. Serving just one or two decoded
        # rows would be a user-visible regression. Add only genuine public
        # shelves from the existing guest catalog when native parsing is thin.
        if limit < 8 or len(shelves) >= min(limit, 5):
            return shelves
        try:
            old = self.legacy.get_home(limit=limit)
        except Exception:
            return shelves
        seen = {str(x.get("title", "")).casefold() for x in shelves
                if isinstance(x, dict)}
        for entry in (old if isinstance(old, list) else []):
            if not isinstance(entry, dict):
                continue
            title = str(entry.get("title", "")).casefold()
            if not title or title in seen:
                continue
            shelves.append(entry)
            seen.add(title)
            if len(shelves) >= limit:
                break
        return shelves

    def get_artist(self, browseId: str):
        try:
            return self.native.get_artist(browseId)
        except GuestDiscoveryUnavailable:
            return self.legacy.get_artist(browseId)

    def get_watch_playlist(self, videoId: str, limit: int = 25, radio: bool = False):
        try:
            return self.native.get_watch_playlist(videoId, limit=limit, radio=radio)
        except GuestDiscoveryUnavailable:
            if radio:
                return self.legacy.get_watch_playlist(videoId=videoId, limit=limit, radio=True)
            return self.legacy.get_watch_playlist(videoId=videoId, limit=limit)

    def __getattr__(self, method: str) -> Any:
        return getattr(self.legacy, method)
