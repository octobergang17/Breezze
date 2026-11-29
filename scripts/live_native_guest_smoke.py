"""Optional external live contract checks for Breezze's anonymous catalog.

No account login, get_song, media downloads, cookies or raw provider output.
Partial failures report a capability as false instead of fabricating tracks.
"""
from __future__ import annotations

import json
from typing import Any, Callable

from services.ytmusicapi_gateway.native_guest import NativeGuestDiscovery, _walk


def _check(action: Callable[[], Any]) -> Any:
    try:
        return action()
    except (ValueError, RuntimeError, OSError):
        return None


def run() -> None:
    provider = NativeGuestDiscovery()
    songs = provider.search("music", filter="songs")
    if not songs or not any(isinstance(row.get("videoId"), str) for row in songs):
        raise RuntimeError("Native anonymous search returned no valid song IDs")
    suggestions = provider.get_search_suggestions("music")
    if not suggestions:
        raise RuntimeError("Native anonymous suggestions unavailable")

    # Live probes are intentionally optional capability diagnostics. Every ID
    # must originate from the provider, not a fabricated fixture or URL.
    searched: dict[str, list[dict[str, Any]]] = {}
    for kind in ("artists", "albums", "playlists", "videos"):
        found = _check(lambda kind=kind: provider.search("music", filter=kind))
        searched[kind] = found if isinstance(found, list) else []

    playlist = next((row.get("browseId") for row in searched["playlists"]
                     if isinstance(row.get("browseId"), str)), None)
    album = next((row.get("browseId") for row in searched["albums"]
                  if isinstance(row.get("browseId"), str)), None)
    artist = next((row.get("browseId") for row in searched["artists"]
                   if isinstance(row.get("browseId"), str)), None)
    video_id = next((row.get("videoId") for row in songs
                     if isinstance(row.get("videoId"), str)), None)
    playlist_data = _check(lambda: provider.get_playlist(playlist)) if playlist else None
    album_data = _check(lambda: provider.get_album(album)) if album else None
    artist_data = _check(lambda: provider.get_artist(artist)) if artist else None
    home_data = _check(lambda: provider.get_home(limit=3))
    explore_data = _check(provider.get_explore)
    charts_data = _check(lambda: provider.get_charts("TZ"))
    moods_data = _check(provider.get_mood_categories)
    mood_tokens = [item.get("params") for items in moods_data.values()
                   if isinstance(items, list) for item in items
                   if isinstance(item, dict) and isinstance(item.get("params"), str)
                   ] if isinstance(moods_data, dict) else []
    mood_playlists = (_check(lambda: provider.get_mood_playlists(mood_tokens[0]))
                      if mood_tokens else None)
    queue_data = _check(lambda: provider.get_watch_playlist(video_id)) if video_id else None
    # Shape-only diagnostics: renderer counts, never provider payloads,
    # user queries, video IDs, browsing tokens or private session data.
    mood_structure = {}
    mood_read_status = "ok" if mood_playlists else "not_decoded"
    if mood_tokens and not mood_playlists:
        try:
            page = provider._request("browse", {
                "browseId": "FEmusic_moods_and_genres_category",
                "params": mood_tokens[0],
            })
        except RuntimeError as exc:
            # The exception strings are locally-authored fixed generic error
            # categories; never emit raw provider HTTP bodies or parameters.
            mood_read_status = str(exc)[:90]
            page = None
        if isinstance(page, dict):
            kinds = ("musicTwoRowItemRenderer", "musicResponsiveListItemRenderer",
                     "musicCarouselShelfRenderer", "musicGridRenderer", "gridRenderer",
                     "musicNavigationButtonRenderer", "musicShelfRenderer",
                     "musicPlaylistShelfRenderer")
            mood_structure = {
                kind: sum(kind in node for node in _walk(page))
                for kind in kinds
            }

    print(json.dumps({
        "engine": "breezze_native_guest",
        "loginRequested": False,
        "songIdsFound": len(songs),
        "suggestionsFound": len(suggestions),
        "categoryIdsFound": {kind: len(found) for kind, found in searched.items()},
        "nativePlaylistTracks": len(playlist_data.get("tracks", [])) if isinstance(playlist_data, dict) else 0,
        "nativeAlbumTracks": len(album_data.get("tracks", [])) if isinstance(album_data, dict) else 0,
        "nativeArtistSections": bool(artist_data) if isinstance(artist_data, dict) else False,
        "nativeHomeShelves": len(home_data) if isinstance(home_data, list) else 0,
        "nativeChartPlaylistIds": (sum(len(items) for items in charts_data.values()
                                       if isinstance(items, list))
                                   if isinstance(charts_data, dict) else 0),
        "nativeExploreCategories": sum(bool(explore_data.get(name)) for name in
                                       ("new_releases", "new_videos", "top_songs", "trending"))
                                   if isinstance(explore_data, dict) else 0,
        "nativeMoodCategoryTokens": len(mood_tokens),
        "nativeMoodPlaylists": len(mood_playlists) if isinstance(mood_playlists, list) else 0,
        "nativeMoodRendererCounts": mood_structure,
        "nativeMoodReadStatus": mood_read_status,
        "nativeQueueTracks": len(queue_data.get("tracks", [])) if isinstance(queue_data, dict) else 0,
        "mediaDownloaded": False,
        "playbackVerified": False,
    }, sort_keys=True))


if __name__ == "__main__":
    run()
