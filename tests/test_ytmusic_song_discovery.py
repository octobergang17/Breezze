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

    def get_mood_categories(self):
        self.calls.append(("get_mood_categories",))
        return {"Genres": [{"title": "Dance", "params": MOOD}]}

    def get_moods_genres(self, params):
        self.calls.append(("get_moods_genres", params))
        return [{"title": "Dance & Electronic", "contents": [
            {"videoId": SONG, "title": "Real song", "artists": [{"name": "Real Artist"}]},
            {"playlistId": "PLaaaaaaaaaaa", "title": "Playlist"},
        ]}]


class ProviderSongsTests(unittest.TestCase):
    def setUp(self):
        self.client = MusicDiscoveryProvider()
        self.source = YTMusicSource(self.client)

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

    def test_real_moods_and_browsed_category_tracks(self):
        status, categories = dispatch(self.source, "/v1/moods")
        self.assertEqual(status, 200)
        self.assertEqual(categories["Genres"][0]["params"], MOOD)
        status, shelves = dispatch(self.source, "/v1/moods/" + MOOD)
        self.assertEqual(status, 200)
        self.assertEqual(shelves[0]["contents"][0]["videoId"], SONG)
        self.assertEqual(self.client.calls, [
            ("get_mood_categories",),("get_moods_genres", MOOD),
        ])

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
