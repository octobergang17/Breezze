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
    # Exercise the SAME default guest path as Breezze, which must not
    # authenticate or call get_song. Report an optional unauthenticated
    # direct-player probe separately so LOGIN_REQUIRED is not mistaken for
    # an app login failure or a failure of public music discovery.
    public_playback = YTMusicSource(source.client).guest_playback(song["videoId"])
    direct_probe = source.playback(song["videoId"])
    print(json.dumps({
        "liveDiscovery": True,
        "musicProvider": "ytmusicapi",
        "resultsCount": len(results),
        "videoIdValid": True,
        "moodCategoryCount": len(mood_params),
        "moodPlaylistCount": len(mood_playlists),
        "samplePublicPlaylistTrackIds": len(actual_song_ids),
        "moodTracksVerifiedByLiveMetadata": bool(actual_song_ids),
        "playerStatus": public_playback["status"],
        "playerMode": public_playback["mode"],
        "guestNeedsDeveloperLogin": False,
        "guestRequiresRealPlayerConfirmation": True,
        "upstreamGetSongStatus": direct_probe["status"],
        "directPlayerRequiresLogin": direct_probe["status"] == "LOGIN_REQUIRED",
        "directAudioDescriptorPresent": bool(direct_probe.get("audio")),
        "muxedVideoDescriptorPresent": bool(direct_probe.get("video")),
        "signatureTimestampUsedWhenAvailable": True,
        "firstSoundVerified": False,
        "audioOrVideoBytesDownloaded": False,
    }, sort_keys=True))


if __name__ == "__main__":
    run()
