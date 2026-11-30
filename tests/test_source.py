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
    def get_playlist(self, playlistId, limit):
        self.calls.append(("playlist", playlistId, limit))
        return {"title": "Provider chart", "tracks": [
            {"videoId": ID, "title": "Chart track", "artists": [{"name": "Artist"}]}]}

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
                     "/v1/playlist/PL4fGSI1pDJn61unMfmrUSz68RT8IFFnks",
                     "/v1/lyrics/MPLYt_AbCd", f"/v1/queue/{ID}"]:
            with self.subTest(path=path):
                status, _ = dispatch(g, path)
                self.assertEqual(status, 200)

    def test_guest_public_video_needs_no_login_or_get_song_request(self):
        class AuthBlocked(Client):
            def get_song(self, v):
                raise PermissionError("LOGIN_REQUIRED")

        client = AuthBlocked()
        source = YTMusicSource(client, direct_audio=True)
        status, result = dispatch(source, f"/v1/playback/{ID}?guest=1")
        self.assertEqual(status, 200)
        self.assertEqual(result["mode"], "embedded_video_attempt")
        self.assertEqual(result["status"], "GUEST_PUBLIC_UNVERIFIED")
        self.assertEqual(result["embedUrl"], f"https://www.youtube.com/embed/{ID}?enablejsapi=1")
        self.assertFalse(result["streamVerified"])
        self.assertTrue(result["requiresPlayerConfirmation"])
        self.assertFalse(result["directAudioAvailable"])
        self.assertNotIn("audio", result)
        self.assertEqual(client.calls, [])

    def test_guest_route_rejects_bad_video_ids(self):
        source = YTMusicSource(Client())
        self.assertEqual(dispatch(source, "/v1/playback/foo?guest=1")[0], 400)
        self.assertEqual(dispatch(source, "/v1/playback/..%2Fbad?guest=1")[0], 400)

    def test_normal_playback_does_not_require_google_login(self):
        class AuthBlocked(Client):
            def get_song(self, v):
                raise PermissionError("LOGIN_REQUIRED")
        client = AuthBlocked()
        status, data = dispatch(YTMusicSource(client), f"/v1/playback/{ID}")
        self.assertEqual(status, 200)
        self.assertEqual(data["status"], "GUEST_PUBLIC_UNVERIFIED")
        self.assertEqual(data["mode"], "embedded_video_attempt")
        self.assertFalse(data["streamVerified"])
        self.assertEqual(client.calls, [])

    def test_direct_experiment_login_failure_does_not_block_guest_embed(self):
        class AuthBlocked(Client):
            def get_song(self, v):
                raise PermissionError("LOGIN_REQUIRED")
        source = YTMusicSource(AuthBlocked(), direct_audio=True)
        code, result = dispatch(source, f"/v1/playback/{ID}")
        self.assertEqual(code, 200)
        self.assertEqual(result["mode"], "embedded_video_attempt")
        self.assertEqual(result["status"], "GUEST_PUBLIC_UNVERIFIED")
        self.assertTrue(result["requiresPlayerConfirmation"])
        self.assertFalse(result["streamVerified"])
        self.assertNotIn("audio", result)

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
        self.assertEqual(r["mode"], "ytmusicapi_direct")
        self.assertEqual(r["audio"]["bitrate"], 140000)
        self.assertEqual(r["expiresInSeconds"], 80)
        self.assertIsNone(r["video"])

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
        self.assertEqual(dispatch(g, "/v1/playlist/..%2Fsecret")[0], 400)
        self.assertEqual(dispatch(g, "/v1/playlist/invalid")[0], 400)
        self.assertEqual(dispatch(g, "/v1/search?q=")[0], 400)

    def test_upstream_error_no_secret_leak(self):
        class Broken(Client):
            def get_song(self, v):
                raise RuntimeError("token=should-not-expose")
        status, data = dispatch(YTMusicSource(Broken(), direct_audio=True), f"/v1/playback/{ID}")
        self.assertEqual(status, 502)
        self.assertNotIn("token", str(data))

    def test_unknown_route(self):
        self.assertEqual(dispatch(YTMusicSource(Client()), "/v1/provider/other")[0], 404)


    def test_ytmusicapi_direct_audio_selected_when_plain_https_available(self):
        r = normalize_playback(ID, {"playabilityStatus": {"status": "OK"},
            "streamingData": {"expiresInSeconds": "180", "adaptiveFormats": [
                {'mimeType': 'audio/mp4; codecs="mp4a.40.2"',
                 "url": URL, "bitrate": 150000}]}}, direct_audio=True)
        self.assertEqual(r["mode"], "ytmusicapi_direct")
        self.assertEqual(r["audio"]["bitrate"], 150000)
        self.assertIsNone(r["video"])
        self.assertEqual(r["expiresInSeconds"], 180)
        self.assertFalse(r["streamVerified"])

    def test_muxed_video_must_have_audio_metadata(self):
        r = normalize_playback(ID, {"playabilityStatus": {"status": "OK"},
            "streamingData": {"adaptiveFormats": [
                {"mimeType": "video/mp4", "url": URL, "bitrate": 3000000}],
                "formats": [
                    {"mimeType": "video/mp4", "url": URL, "bitrate": 240000,
                     "audioQuality": "AUDIO_QUALITY_MEDIUM"}]}}, direct_audio=True)
        self.assertEqual(r["mode"], "ytmusicapi_direct")
        self.assertIsNone(r["audio"])
        self.assertIsNotNone(r["video"])

    def test_video_only_adaptive_format_is_not_fake_full_video(self):
        r = normalize_playback(ID, {"playabilityStatus": {"status": "OK"},
            "streamingData": {"adaptiveFormats": [
                {"mimeType": "video/webm", "url": URL, "bitrate": 3000000}]}}, direct_audio=True)
        self.assertEqual(r["mode"], "embedded_video")
        self.assertFalse(r["directVideoAvailable"])

    def test_charts_moods_related_and_credits_routes_are_provider_only(self):
        class Discovery(Client):
            def get_charts(self, country):
                return {"country": country, "charts": {}}
            def get_mood_categories(self):
                return {"categories": {}}
            def get_song_related(self, browse):
                return [{"title": browse}]
            def get_song_credits(self, browse):
                return {"performed_by": {"data": []}}
        g = YTMusicSource(Discovery())
        for path in ("/v1/charts", "/v1/charts?country=TZ", "/v1/moods",
                     "/v1/related/MPLYt_test", "/v1/credits/MPTC_foo"):
            with self.subTest(path=path):
                self.assertEqual(dispatch(g, path)[0], 200)
        self.assertEqual(dispatch(g, "/v1/charts?country=US%3Bls")[0], 400)
        self.assertEqual(dispatch(g, "/v1/credits/INVALID")[0], 400)


    def test_signature_timestamp_used_when_upstream_supports_it(self):
        class TimestampClient(Client):
            def get_signatureTimestamp(self):
                self.calls.append(("timestamp",))
                return 19369
            def get_song(self, v, signatureTimestamp=None):
                self.calls.append(("song", v, signatureTimestamp))
                return self.song
        client = TimestampClient()
        provider = YTMusicSource(client, direct_audio=True)
        provider.playback(ID)
        provider.playback(ID)
        self.assertEqual(client.calls.count(("timestamp",)), 1)
        self.assertEqual(client.calls[-1], ("song", ID, 19369))

    def test_signature_timestamp_failure_falls_back_to_original_ytmusicapi_get_song(self):
        class UnavailableTimestamp(Client):
            def get_signatureTimestamp(self):
                raise RuntimeError("No basejs timestamp")
        provider = YTMusicSource(UnavailableTimestamp(), direct_audio=True)
        self.assertEqual(provider.playback(ID)["provider"], "ytmusicapi")

    def test_open_audio_is_used_only_when_primary_has_no_direct_audio(self):
        class Fallback:
            def __init__(self): self.calls = []
            def resolve(self, details):
                self.calls.append(details)
                return {"url":"https://archive.org/download/artist-song/song.mp3",
                        "mimeType":"audio/mpeg", "credit":"Artist · Internet Archive (open license)",
                        "sourceUrl":"https://archive.org/details/artist-song",
                        "licenseUrl":"https://creativecommons.org/licenses/by/4.0",
                        "sourceProvider":"internet_archive"}

        empty = Client({"playabilityStatus":{"status":"OK"},
                        "videoDetails":{"title":"Song","author":"Artist - Topic"}})
        fallback = Fallback()
        result = YTMusicSource(empty, direct_audio=True, audio_fallback=fallback).playback(ID)
        self.assertEqual(result["provider"], "ytmusicapi")
        self.assertEqual(result["mode"], "open_audio")
        self.assertEqual(result["publisherAudio"]["url"], "https://archive.org/download/artist-song/song.mp3")
        self.assertFalse(result["streamVerified"])
        self.assertEqual(len(fallback.calls), 1)

        primary = Client({"playabilityStatus":{"status":"OK"}, "streamingData":{"adaptiveFormats":[
            {"mimeType":"audio/mp4", "url":URL, "bitrate":128000}]},
            "videoDetails":{"title":"Song","author":"Artist - Topic"}})
        fallback = Fallback()
        result = YTMusicSource(primary, direct_audio=True, audio_fallback=fallback).playback(ID)
        self.assertEqual(result["mode"], "ytmusicapi_direct")
        self.assertEqual(fallback.calls, [])

    def test_lazy_open_audio_route_returns_only_its_audio_or_unavailable_state(self):
        class Fallback:
            def resolve(self, details):
                return {"url":"https://archive.org/download/artist-song/song.mp3",
                        "mimeType":"audio/mpeg", "credit":"Artist · Internet Archive (open license)",
                        "sourceUrl":"https://archive.org/details/artist-song",
                        "licenseUrl":"https://creativecommons.org/licenses/by/4.0",
                        "sourceProvider":"internet_archive"}
        client = Client({"videoDetails":{"title":"Song","author":"Artist"}})
        source = YTMusicSource(client, audio_fallback=Fallback())
        status, result = dispatch(source, f"/v1/playback/{ID}?open-audio=1")
        self.assertEqual(status, 200)
        self.assertEqual(result["mode"], "open_audio")
        self.assertNotIn("embedUrl", result)
        status, result = dispatch(YTMusicSource(Client()), f"/v1/playback/{ID}?open-audio=1")
        self.assertEqual(status, 200)
        self.assertEqual(result["status"], "AUDIO_UNAVAILABLE")

    def test_source_never_overstates_verification(self):
        r = YTMusicSource(Client()).playback(ID)
        self.assertFalse(r["streamVerified"])
        self.assertEqual(r["provider"], "ytmusicapi")


if __name__ == "__main__":
    unittest.main()
