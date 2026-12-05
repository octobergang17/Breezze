"""A failing catalog must not disable the other catalog's HTTP routes."""
import http.client
import json
import threading
import unittest
from http.server import ThreadingHTTPServer
from types import SimpleNamespace

from services.ytmusicapi_gateway.server import make_handler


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


if __name__ == "__main__":
    unittest.main()
