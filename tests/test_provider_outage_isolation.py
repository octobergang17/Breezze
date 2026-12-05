"""A failing catalog must not disable the other catalog's HTTP routes."""
import http.client
import json
import threading
import unittest
from http.server import ThreadingHTTPServer
from types import SimpleNamespace

from services.ytmusicapi_gateway.server import make_handler
from services.ytmusicapi_gateway.core import YTMusicSource


class ProviderOutageTests(unittest.TestCase):
    def setUp(self):
        self.yt_fails = False
        self.archive_fails = False
        def yt_search(*args):
            if self.yt_fails:
                raise TimeoutError()
            return []
        def archive_search(*args, **kwargs):
            if self.archive_fails:
                raise TimeoutError()
            return [{"id": "archive:recording", "source": "internet_archive"}]
        def archive_playback(identifier):
            return {"videoId": "archive:" + identifier, "streamVerified": False}
        source = SimpleNamespace(search=yt_search, audio_fallback=SimpleNamespace(
            search_public=archive_search, playback_public=archive_playback))
        handler = make_handler(source)
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.cleanup_server)

    def cleanup_server(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(3)
        self.server.RequestHandlerClass.close_discovery_jobs()

    def get(self, path):
        conn = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=3)
        try:
            conn.request("GET", path)
            response = conn.getresponse()
            return response.status, json.loads(response.read())
        finally:
            conn.close()

    def test_youtube_outage_keeps_archive_search_and_playback_available(self):
        self.yt_fails = True
        for i in range(5):
            self.assertEqual(self.get("/v1/search?q=yt" + str(i))[0], 504)
        self.assertEqual(self.get("/v1/search?q=blocked")[0], 503)
        status, rows = self.get("/v1/open-tracks/search?q=music")
        self.assertEqual(status, 200)
        self.assertEqual(rows[0]["id"], "archive:recording")
        self.assertEqual(self.get("/v1/open-tracks/recording")[0], 200)
        circuits = self.get("/metrics")[1]["providerCircuits"]
        self.assertEqual(circuits["ytmusicapi"]["state"], "open")
        self.assertEqual(circuits["internet_archive"]["state"], "closed")

    def test_archive_outage_keeps_youtube_search_available(self):
        self.archive_fails = True
        for i in range(5):
            self.assertEqual(self.get("/v1/open-tracks/search?q=archive" + str(i))[0], 504)
        self.assertEqual(self.get("/v1/open-tracks/search?q=blocked")[0], 503)
        self.assertEqual(self.get("/v1/search?q=music")[0], 200)
        circuits = self.get("/metrics")[1]["providerCircuits"]
        self.assertEqual(circuits["ytmusicapi"]["state"], "closed")
        self.assertEqual(circuits["internet_archive"]["state"], "open")


class RecordingRecoveryTests(unittest.TestCase):
    def test_cached_identity_resolves_without_primary_call(self):
        calls = []
        def get_song(video):
            calls.append(video)
            if len(calls) > 1:
                raise TimeoutError()
            return {"videoDetails": {"videoId": video, "title": "Song",
                    "author": "Artist", "lengthSeconds": "180"},
                    "playabilityStatus": {"status": "OK"}}
        def resolve(details):
            self.assertEqual(details, {"title": "Song", "author": "Artist", "lengthSeconds": "180"})
            return {"url": "https://archive.org/download/example/song.mp3"}
        source = YTMusicSource(SimpleNamespace(get_song=get_song),
                               audio_fallback=SimpleNamespace(resolve=resolve))
        video = "abcdefghijk"
        source.playback(video)
        self.assertEqual(source.open_audio_playback(video)["mode"], "open_audio")
        self.assertEqual(calls, [video])
        self.assertEqual(source.open_audio_playback("ABCDEFGHIJK")["status"], "AUDIO_UNAVAILABLE")
        self.assertEqual(len(calls), 2)
        source._recording_details[video] = (0, {"title": "stale"})
        self.assertIsNone(source.cached_recording_details(video))

    def test_cached_recovery_works_over_http_with_open_primary_circuit(self):
        video = "abcdefghijk"
        calls = []
        def get_song(value):
            calls.append(value)
            return {"videoDetails": {"videoId": value, "title": "Song", "author": "Artist"},
                    "playabilityStatus": {"status": "OK"}}
        def fail_search(*args, **kwargs):
            raise TimeoutError()
        source = YTMusicSource(SimpleNamespace(get_song=get_song, search=fail_search),
            audio_fallback=SimpleNamespace(resolve=lambda details: {"url": "https://archive.org/download/example/song.mp3"}))
        source.playback(video)
        handler = make_handler(source)
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        def get(path):
            conn = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=3)
            try:
                conn.request("GET", path)
                response = conn.getresponse()
                return response.status, json.loads(response.read())
            finally:
                conn.close()
        try:
            for i in range(5):
                self.assertEqual(get("/v1/search?q=failed" + str(i))[0], 504)
            self.assertEqual(get("/v1/search?q=blocked")[0], 503)
            status, result = get("/v1/playback/" + video + "?open-audio=1")
            self.assertEqual(status, 200)
            self.assertEqual(result["mode"], "open_audio")
            self.assertEqual(calls, [video])
            self.assertEqual(get("/metrics")[1]["providerCircuits"]["ytmusicapi"]["state"], "open")
        finally:
            server.shutdown()
            server.server_close()
            thread.join(3)
            handler.close_discovery_jobs()


if __name__ == "__main__":
    unittest.main()
