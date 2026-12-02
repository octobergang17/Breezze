"""Observability contracts: /metrics is safe aggregates only; rate-limit headers are present."""
import http.client
import json
import threading
import unittest
from http.server import ThreadingHTTPServer

from services.ytmusicapi_gateway.server import make_handler


class PublicSource:
    def home(self, *args):
        return [{"title": "Public Home", "contents": []}]

    def search(self, *args):
        return [{"videoId": "dQw4w9WgXcQ", "title": "Track"}]


def request(port, path):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
    try:
        conn.request("GET", path)
        response = conn.getresponse()
        body = response.read().decode()
        return response.status, dict(response.getheaders()), body
    finally:
        conn.close()


class GatewayMetricsTests(unittest.TestCase):
    def setUp(self):
        self.source = PublicSource()
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(self.source))
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(3)

    def test_metrics_endpoint_returns_safe_aggregates(self):
        # Warm a couple of requests so counters are non-zero.
        request(self.server.server_port, "/v1/home")
        request(self.server.server_port, "/v1/home")
        status, headers, body = request(self.server.server_port, "/metrics")
        self.assertEqual(status, 200)
        data = json.loads(body)
        self.assertTrue(data.get("ok"))
        self.assertEqual(data.get("gateway"), "breezze-public-metadata")
        metrics = data["metrics"]
        self.assertGreaterEqual(metrics["requestsTotal"], 2)
        self.assertIn("byStatus", metrics)
        self.assertIn("cacheHits", metrics)
        self.assertIn("cacheMisses", metrics)
        cache = data["cache"]
        self.assertIn("hitRatio", cache)
        self.assertIn("ttlSeconds", cache)
        quota = data["quota"]
        self.assertIn("limit", quota)
        self.assertIn("remaining", quota)
        # Safety: no path, query, token or media leakage.
        lowered = body.lower()
        self.assertNotIn("search", lowered)
        self.assertNotIn("token", lowered)
        self.assertNotIn("signed", lowered)
        self.assertNotIn("dqw4w9wgxcq", lowered)

    def test_rate_limit_headers_are_present(self):
        status, headers, _ = request(self.server.server_port, "/v1/home")
        self.assertEqual(status, 200)
        # Headers are case-insensitive in http.client dict, but normalize.
        lower = {k.lower(): v for k, v in headers.items()}
        self.assertIn("x-ratelimit-limit", lower)
        self.assertIn("x-ratelimit-remaining", lower)
        self.assertTrue(lower["x-ratelimit-limit"].isdigit())
        self.assertTrue(lower["x-ratelimit-remaining"].isdigit())

    def test_catalog_status_exposes_cache_stats(self):
        request(self.server.server_port, "/v1/home")
        status, _, body = request(self.server.server_port, "/v1/catalog-status")
        self.assertEqual(status, 200)
        data = json.loads(body)
        self.assertIn("metadataCache", data)
        self.assertIn("hits", data["metadataCache"])
        self.assertIn("hitRatio", data["metadataCache"])


if __name__ == "__main__":
    unittest.main()
