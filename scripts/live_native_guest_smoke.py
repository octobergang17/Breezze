"""Optional live test for Breezze-owned anonymous catalog discovery.

No account login, provider get_song, copyrighted media download, or media proxy.
Never print URLs, tokens, request IDs or raw provider payloads.
"""
from __future__ import annotations

import json

from services.ytmusicapi_gateway.native_guest import NativeGuestDiscovery


def run() -> None:
    provider = NativeGuestDiscovery()
    songs = provider.search("music", filter="songs")
    if not songs:
        raise RuntimeError("Native anonymous song search returned no valid provider IDs")
    suggestions = provider.get_search_suggestions("music")
    if not suggestions:
        raise RuntimeError("Native anonymous search suggestions were empty")
    print(json.dumps({
        "engine": "breezze_native_guest",
        "loginRequested": False,
        "songIdsFound": len(songs),
        "suggestionsFound": len(suggestions),
        "mediaDownloaded": False,
        "playbackVerified": False,
    }, sort_keys=True))


if __name__ == "__main__":
    run()
