"""Public metadata cache must never become a cross-account music session."""
import http.client
import threading
import unittest
from http.server import ThreadingHTTPServer
from unittest.mock import patch

from services.ytmusicapi_gateway.public_cache import (
    PublicMetadataCache, public_metadata_key,
)
from services.ytmusicapi_gateway.server import make_handler


class PublicCacheTests(unittest.TestCase):
    def test_only_allowlisted_public_routes_can_be_cached(self):
        for path in ("/v1/home?limit=10", "/v1/explore",
                     "/v1/charts?country=ZZ", "/v1/moods"):
            self.assertEqual(public_metadata_key(path), path)
        for path in ("/v1/search?q=private+query", "/v1/suggestions?q=personal",
                     "/v1/playback/dQw4w9WgXcQ", "/v1/playback/id?guest=1",
                     "/v1/queue/dQw4w9WgXcQ", "/v1/artist/UC1234",
                     "http://attacker.local/v1/home", "/v1/home#fragment"):
            with self.subTest(path=path):
                self.assertIsNone(public_metadata_key(path))

    def test_ttl_capacity_and_max_bytes(self):
        cache = PublicMetadataCache(ttl_seconds=5, max_entries=2,
                                    max_item_bytes=1024)
        with patch("services.ytmusicapi_gateway.public_cache.monotonic",
                   return_value=100):
            cache.put("/v1/home", {"rows": [1]})
            cache.put("/v1/moods", {"rows": [2]})
            self.assertEqual(cache.get("/v1/home"), {"rows": [1]})
            cache.put("/v1/charts", {"rows": [3]})
            self.assertIsNone(cache.get("/v1/moods"), "LRU entry evicted")
            cache.put("/v1/explore", {"huge": "a" * 2000})
            self.assertIsNone(cache.get("/v1/explore"), "oversized JSON omitted")
            self.assertEqual(len(cache.entries), 2)
        with patch("services.ytmusicapi_gateway.public_cache.monotonic",
                   return_value=106):
            self.assertIsNone(cache.get("/v1/home"), "expired entries omitted")
            self.assertIsNone(cache.get("/v1/charts"))

    def test_cache_never_stores_search_text_or_playback(self):
        cache = PublicMetadataCache()
        for path in ("/v1/search?q=someone", "/v1/playback/dQw4w9WgXcQ"):
            cache.put(path, {"signed_stream": "private"})
            self.assertIsNone(cache.get(path))
        self.assertEqual(len(cache.entries), 0)

    def test_real_http_server_only_reuses_public_home_results(self):
        class Source:
            home_calls = 0
            search_calls = 0
            def home(self, *args):
                self.home_calls += 1
                return [{"title": "Live public home", "contents": []}]
            def search(self, *args):
                self.search_calls += 1
                return [{"videoId": "dQw4w9WgXcQ", "title": "Track"}]
        source = Source()
        server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(source))
        serving = threading.Thread(target=server.serve_forever, daemon=True)
        serving.start()
        def get(path):
            conn = http.client.HTTPConnection("127.0.0.1", server.server_port,
                                              timeout=2)
            try:
                conn.request("GET", path)
                result = conn.getresponse()
                result.read()
                return result.status
            finally:
                conn.close()
        try:
            self.assertEqual(get("/v1/home?limit=10"), 200)
            self.assertEqual(get("/v1/home?limit=10"), 200)
            self.assertEqual(source.home_calls, 1)
            self.assertEqual(get("/v1/search?q=first"), 200)
            self.assertEqual(get("/v1/search?q=first"), 200)
            self.assertEqual(source.search_calls, 2)
        finally:
            server.shutdown()
            server.server_close()
            serving.join(timeout=2)


if __name__ == "__main__":
    unittest.main()
