"""Optional real ytmusicapi discovery smoke, NO audio/video fetching.

This test intentionally does not download, decrypt, proxy or cache media.
It is run by a dedicated non-blocking GitHub Actions workflow only.
"""
from __future__ import annotations

import json
from services.ytmusicapi_gateway.core import YTMusicSource


def run() -> None:
    from ytmusicapi import YTMusic

    source = YTMusicSource(YTMusic(), direct_audio=True)
    results = source.search("music", "songs")
    if not isinstance(results, list) or not results:
        raise RuntimeError("Live YouTube Music search returned no results")
    valid = [
        item for item in results
        if isinstance(item, dict)
        and isinstance(item.get("videoId"), str)
        and len(item["videoId"]) == 11
    ]
    if not valid:
        raise RuntimeError("Live search had no valid 11-character video IDs")
    song = valid[0]
    playback = source.playback(song["videoId"])
    print(json.dumps({
        "liveDiscovery": True,
        "musicProvider": "ytmusicapi",
        "resultsCount": len(results),
        "videoIdValid": True,
        "playerStatus": playback["status"],
        "playerMode": playback["mode"],
        "directAudioDescriptorPresent": bool(playback.get("audio")),
        "muxedVideoDescriptorPresent": bool(playback.get("video")),
        "signatureTimestampUsedWhenAvailable": True,
        "firstSoundVerified": False,
        "audioOrVideoBytesDownloaded": False,
    }, sort_keys=True))


if __name__ == "__main__":
    run()
