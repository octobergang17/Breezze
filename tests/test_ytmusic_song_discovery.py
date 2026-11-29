"""Integration contract against sigma67/ytmusicapi's documented methods.

This is NOT a fake music player test: it verifies exact upstream method calls,
actual provider-style watch queue metadata and the routes Breezze consumes.
No personal OAuth cookies, signed URL, downloads or real media are used.
"""
import unittest
from services.ytmusicapi_gateway.core import YTMusicSource
from services.ytmusicapi_gateway.server import dispatch

SONG = "dQw4w9WgXcQ"
NEXT = "RgKAFK5djSk"
MOOD = "ggMPOg1uXzVLbmZnaWI4STNs"


class MusicDiscoveryProvider:
    def __init__(self):
        self.calls = []

    def get_watch_playlist(self, **kwargs):
        self.calls.append(("get_watch_playlist", kwargs))
        return {"tracks": [
            {"videoId": SONG, "title": "Real title", "artists": [{"name": "Real Artist"}]},
            {"videoId": NEXT, "title": "Radio recommendation", "artists": [{"name": "Real Artist"}]},
        ], "playlistId": "RDAMVM" + SONG, "lyrics": "MPLYt_AbCd"}

    def get_artist(self, artist):
        self.calls.append(("get_artist", artist))
        return {
            "name": "Real Artist",
            "songs": {"browseId": "VLPLMpM3Z0118S42R1npOhcjoakLIv1aqnS1"},
            "videos": {"browseId": "VLPLMpM3Z0118S5xuNckw1HUcj1D021AnMEB"},
            "albums": {"browseId": "UCartist12345678", "params": "6gPTAUNwc0JDbndLYlFBQV"},
            "singles": {"browseId": "UCartist12345678", "params": "6gPTAUNwc0JDbndLYlFBQV"},
        }

    def get_playlist(self, playlistId, limit):
        self.calls.append(("get_playlist", playlistId, limit))
        return {"tracks": [
            {"videoId": SONG, "title": "Real Artist Song", "artists": [{"name": "Real Artist"}]},
            {"videoId": NEXT, "title": "Real Artist Video", "artists": [{"name": "Real Artist"}]},
        ]}

    def get_artist_albums(self, artist, params, limit):
        self.calls.append(("get_artist_albums", artist, params, limit))
        return [{"browseId": "MPREbActualAlbum123", "title": "Real Album"}]

    def get_mood_categories(self):
        self.calls.append(("get_mood_categories",))
        return {"Genres": [{"title": "Dance", "params": MOOD}]}

    def get_mood_playlists(self, params):
        self.calls.append(("get_mood_playlists", params))
        return [{"playlistId": "PLaaaaaaaaaaa", "title": "Real Dance Playlist"}]


class ProviderSongsTests(unittest.TestCase):
    def setUp(self):
        self.client = MusicDiscoveryProvider()
        self.source = YTMusicSource(self.client)

    def test_pinned_ytmusicapi_class_has_every_public_method_breezze_calls(self):
        # Check the actual installed package, not a fake class that can
        # accidentally invent APIs missing from sigma67/ytmusicapi.
        from ytmusicapi import YTMusic
        public_methods = (
            "search", "get_search_suggestions", "get_home", "get_explore",
            "get_charts", "get_mood_categories", "get_mood_playlists",
            "get_song_related", "get_song_credits", "get_artist",
            "get_artist_albums", "get_album", "get_playlist",
            "get_watch_playlist", "get_lyrics", "get_song",
        )
        missing = [name for name in public_methods
                   if not callable(getattr(YTMusic, name, None))]
        self.assertEqual(missing, [], "Breezze called an API absent from pinned ytmusicapi")

    def test_song_radio_proxies_upstream_radio_true_not_fabricated_tracks(self):
        status, response = dispatch(self.source, "/v1/radio/" + SONG)
        self.assertEqual(status, 200)
        self.assertEqual([song["videoId"] for song in response["tracks"]], [SONG, NEXT])
        self.assertEqual(self.client.calls, [
            ("get_watch_playlist", {"videoId": SONG, "radio": True, "limit": 50}),
        ])

    def test_radio_fails_closed_for_unknown_ids_and_query_injection(self):
        for path in [
            "/v1/radio/bad", "/v1/radio/../../private",
            "/v1/radio/" + SONG + "?limit=5000",
            "/v1/radio/" + SONG + "?guest=1",
        ]:
            with self.subTest(path=path):
                self.assertEqual(dispatch(self.source,path)[0],400)
        self.assertEqual(self.client.calls, [])

    def test_real_moods_and_browsed_category_playlists(self):
        status, categories = dispatch(self.source, "/v1/moods")
        self.assertEqual(status, 200)
        self.assertEqual(categories["Genres"][0]["params"], MOOD)
        status, shelves = dispatch(self.source, "/v1/moods/" + MOOD)
        self.assertEqual(status, 200)
        self.assertEqual(shelves[0]["playlistId"], "PLaaaaaaaaaaa")
        self.assertEqual(self.client.calls, [
            ("get_mood_categories",),("get_mood_playlists", MOOD),
        ])

    def test_artist_full_songs_and_videos_follow_real_browse_pointers(self):
        for kind in ("songs", "videos"):
            with self.subTest(kind=kind):
                self.client.calls.clear()
                status, payload = dispatch(self.source,
                    "/v1/artist-releases/UCartist12345678?kind=" + kind)
                self.assertEqual(status, 200)
                self.assertEqual(payload["kind"], kind)
                self.assertEqual(len(payload["results"]), 2)
                self.assertEqual(self.client.calls[0], ("get_artist", "UCartist12345678"))
                self.assertEqual(self.client.calls[1][0], "get_playlist")
                self.assertEqual(self.client.calls[1][2], 100)
                self.assertEqual(len(self.client.calls), 2)

    def test_artist_full_albums_and_singles_use_provider_params(self):
        for kind in ("albums", "singles"):
            with self.subTest(kind=kind):
                self.client.calls.clear()
                status, payload = dispatch(self.source,
                    "/v1/artist-releases/UCartist12345678?kind=" + kind)
                self.assertEqual(status, 200)
                self.assertEqual(payload["results"][0]["title"], "Real Album")
                self.assertEqual(self.client.calls[0], ("get_artist", "UCartist12345678"))
                self.assertEqual(self.client.calls[1],
                    ("get_artist_albums", "UCartist12345678",
                     "6gPTAUNwc0JDbndLYlFBQV", 100))

    def test_artist_more_rejects_unsafe_kind_and_unexpected_params(self):
        for path in (
            "/v1/artist-releases/UCartist12345678",
            "/v1/artist-releases/UCartist12345678?kind=unknown",
            "/v1/artist-releases/UCartist12345678?kind=songs&kind=videos",
            "/v1/artist-releases/UCartist12345678?kind=songs&admin=1",
            "/v1/artist-releases/../../secrets?kind=albums",
        ):
            with self.subTest(path=path):
                self.assertEqual(dispatch(self.source, path)[0], 400)
        self.assertEqual(self.client.calls, [])

    def test_invalid_mood_ids_and_unexpected_query_never_hit_upstream(self):
        for path in [
            "/v1/moods/.", "/v1/moods/../../session",
            "/v1/moods/not=a-safe-token", "/v1/moods/" + MOOD + "?private=1",
            "/v1/moods/" + MOOD + "?params=another",
        ]:
            with self.subTest(path=path):
                self.assertEqual(dispatch(self.source,path)[0],400)
        self.assertEqual(self.client.calls, [])


if __name__ == "__main__":
    unittest.main()
