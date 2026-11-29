import unittest
from services.ytmusicapi_gateway.core import (
    YTMusicSource, ProviderInputError, normalize_playback, video_id,
)
from services.ytmusicapi_gateway.server import dispatch
ID = "dQw4w9WgXcQ"
URL = "https://rr1---sn-test.googlevideo.com/videoplayback?id=example"


class Client:
    def __init__(self, song=None):
        self.song = song if song is not None else {"playabilityStatus": {"status": "OK"}}
        self.calls = []
    def get_song(self, v):
        self.calls.append(("song", v))
        return self.song
    def search(self, q, **kw):
        self.calls.append(("search", q, kw))
        return [{"videoId": ID, "title": "Live result"}]
    def get_search_suggestions(self, q):
        return [q]
    def get_home(self, limit):
        return [{"title": "Live", "contents": []}]
    def get_explore(self):
        return {"new_releases": []}
    def get_artist(self, i):
        return {"name": "Artist", "id": i}
    def get_album(self, i):
        return {"title": "Album", "id": i}
    def get_watch_playlist(self, videoId, limit):
        return {"tracks": [{"videoId": videoId}], "limit": limit}
    def get_lyrics(self, i, timestamps):
        return {"lyrics": [], "source": None, "hasTimestamps": timestamps}


class SourceContract(unittest.TestCase):
    def test_id_validation(self):
        for val in ["", "../bad", "foo", "a" * 12, ID + "&x"]:
            with self.subTest(val=val), self.assertRaises(ProviderInputError):
                video_id(val)

    def test_provider_search(self):
        c = Client()
        g = YTMusicSource(c)
        self.assertEqual(g.search(" music ", "songs")[0]["videoId"], ID)
        self.assertEqual(c.calls[-1], ("search", "music", {"filter": "songs"}))

    def test_reject_old_provider_filter(self):
        with self.assertRaises(ProviderInputError):
            YTMusicSource(Client()).search("music", "spotify")

    def test_discovery_routes(self):
        g = YTMusicSource(Client())
        for path in ["/health", "/v1/home", "/v1/search?q=Oasis",
                     "/v1/suggestions?q=Oasis", "/v1/explore",
                     "/v1/artist/UC12345", "/v1/album/MPREb_ABC",
                     "/v1/lyrics/MPLYt_AbCd", f"/v1/queue/{ID}"]:
            with self.subTest(path=path):
                status, _ = dispatch(g, path)
                self.assertEqual(status, 200)

    def test_login_required_uses_official_player_only_as_unverified_attempt(self):
        r = normalize_playback(ID, {"playabilityStatus": {"status": "LOGIN_REQUIRED"}})
        self.assertEqual(r["mode"], "embedded_video_attempt")
        self.assertTrue(r["requiresPlayerConfirmation"])
        self.assertEqual(r["embedUrl"], f"https://www.youtube.com/embed/{ID}?enablejsapi=1")
        self.assertFalse(r["streamVerified"])
        self.assertNotIn("audio", r)

    def test_explicit_embed_restriction_still_blocks_fallback(self):
        r = normalize_playback(ID, {"playabilityStatus": {
            "status": "LOGIN_REQUIRED", "playableInEmbed": False}})
        self.assertEqual(r["mode"], "unavailable")

    def test_unplayable_status_never_gets_embed_fallback(self):
        r = normalize_playback(ID, {"playabilityStatus": {"status": "UNPLAYABLE"}})
        self.assertEqual(r["mode"], "unavailable")
        self.assertFalse(r["streamVerified"])

    def test_embedded_default(self):
        r = normalize_playback(ID, {"playabilityStatus": {"status": "OK"},
                "streamingData": {"adaptiveFormats": [
                    {"mimeType": "audio/mp4", "url": URL, "bitrate": 128000}]}})
        self.assertEqual(r["mode"], "embedded_video")
        self.assertTrue(r["directAudioAvailable"])
        self.assertNotIn("audio", r)

    def test_direct_audio_explicitly_opt_in(self):
        r = normalize_playback(ID, {"playabilityStatus": {"status": "OK"},
                "streamingData": {"expiresInSeconds": "80", "adaptiveFormats": [
                    {"mimeType": "video/mp4", "url": URL, "bitrate": 999000},
                    {"mimeType": "audio/webm", "url": URL, "bitrate": 140000},
                    {"mimeType": "audio/mp4", "url": URL, "bitrate": 90000}]}},
                    direct_audio=True)
        self.assertEqual(r["mode"], "experimental_direct_audio")
        self.assertEqual(r["audio"]["bitrate"], 140000)
        self.assertEqual(r["expiresInSeconds"], 80)
        self.assertEqual(len(r["alternates"]), 1)

    def test_no_cipher_unwrap(self):
        r = normalize_playback(ID, {"playabilityStatus": {"status": "OK"},
            "streamingData": {"adaptiveFormats": [
                {"mimeType": "audio/mp4", "signatureCipher": "s=secret"}]}}, direct_audio=True)
        self.assertEqual(r["mode"], "embedded_video")
        self.assertFalse(r["directAudioAvailable"])

    def test_url_restrictions(self):
        bad = ["http://rr1.googlevideo.com/file",
               "https://googlevideo.com.attacker.tld/stream",
               "https://user@rr1.googlevideo.com/file",
               "https://rr1.googlevideo.com:8080/file",
               "file:///etc/passwd"]
        for u in bad:
            r = normalize_playback(ID, {"playabilityStatus": {"status": "OK"},
                "streamingData": {"adaptiveFormats": [
                    {"mimeType": "audio/mp4", "url": u}]}}, direct_audio=True)
            self.assertNotIn("audio", r)

    def test_embed_restriction(self):
        r = normalize_playback(ID, {"playabilityStatus": {
            "status": "OK", "playableInEmbed": False}},
            direct_audio=True)
        self.assertEqual(r["mode"], "unavailable")

    def test_bad_inputs_return_400(self):
        g = YTMusicSource(Client())
        self.assertEqual(dispatch(g, "/v1/playback/foo")[0], 400)
        self.assertEqual(dispatch(g, "/v1/home?limit=oops")[0], 400)
        self.assertEqual(dispatch(g, "/v1/search?q=")[0], 400)

    def test_upstream_error_no_secret_leak(self):
        class Broken(Client):
            def get_song(self, v):
                raise RuntimeError("token=should-not-expose")
        status, data = dispatch(YTMusicSource(Broken()), f"/v1/playback/{ID}")
        self.assertEqual(status, 502)
        self.assertNotIn("token", str(data))

    def test_unknown_route(self):
        self.assertEqual(dispatch(YTMusicSource(Client()), "/v1/provider/other")[0], 404)

    def test_source_never_overstates_verification(self):
        r = YTMusicSource(Client()).playback(ID)
        self.assertFalse(r["streamVerified"])
        self.assertEqual(r["provider"], "ytmusicapi")


if __name__ == "__main__":
    unittest.main()
