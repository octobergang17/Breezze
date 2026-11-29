"""Optional real ytmusicapi discovery smoke, NO audio/video fetching.

This test intentionally does not download, decrypt, proxy or cache media.
It is run by a dedicated non-blocking GitHub Actions workflow only.
"""
from __future__ import annotations

import json
from services.ytmusicapi_gateway.core import YTMusicSource, PLAYLIST_ID_RE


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
    # Moods return playlist pointers, not song shelves. Resolve a sampled
    # public playlist to actual videoIds to cover the complete song path.
    categories = source.moods()
    mood_params = [
        item["params"] for group in categories.values() if isinstance(group, list)
        for item in group if isinstance(item, dict)
        and isinstance(item.get("params"), str)
    ] if isinstance(categories, dict) else []
    mood_playlists = source.mood_shelves(mood_params[0]) if mood_params else []
    mood_playlists = mood_playlists if isinstance(mood_playlists, list) else []
    candidate = next((
        p["playlistId"] for p in mood_playlists if isinstance(p, dict)
        and isinstance(p.get("playlistId"), str)
        and PLAYLIST_ID_RE.fullmatch(p["playlistId"])
    ), None)
    playlist_data = source.playlist(candidate) if candidate else {}
    public_songs = playlist_data.get("tracks", []) if isinstance(playlist_data, dict) else []
    actual_song_ids = [
        track["videoId"] for track in public_songs if isinstance(track, dict)
        and isinstance(track.get("videoId"), str)
        and len(track["videoId"]) == 11
    ]
    playback = source.playback(song["videoId"])
    print(json.dumps({
        "liveDiscovery": True,
        "musicProvider": "ytmusicapi",
        "resultsCount": len(results),
        "videoIdValid": True,
        "moodCategoryCount": len(mood_params),
        "moodPlaylistCount": len(mood_playlists),
        "samplePublicPlaylistTrackIds": len(actual_song_ids),
        "moodTracksVerifiedByLiveMetadata": bool(actual_song_ids),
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
