"""The loopback gateway must not flood upstream on simultaneous requests."""
import http.client
import threading
import unittest
from http.server import ThreadingHTTPServer

from services.ytmusicapi_gateway.server import make_handler
from services.ytmusicapi_gateway.recording_audio import RecordingGrant
class BlockingSource:
    def __init__(self):
        self.entered = threading.Event()
        self.release = threading.Event()
        self.calls = 0

    def search(self, *args):
        self.calls += 1
        self.entered.set()
        self.release.wait(3)
        return [{"id": "bounded-public-search"}]


def request(port, path):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
    try:
        conn.request("GET", path)
        response = conn.getresponse()
        return response.status, dict(response.getheaders()), response.read().decode()
    finally:
        conn.close()


class GatewayOverloadTests(unittest.TestCase):
    def test_bad_limits_fail_before_server_starts(self):
        for limit in (0, -1, 33, "8", True):
            with self.subTest(limit=limit), self.assertRaises(ValueError):
                make_handler(BlockingSource(), max_upstream=limit)

    def test_second_upstream_request_returns_503_while_health_stays_live(self):
        source = BlockingSource()
        grant = RecordingGrant("https://label.example.org/master.mp3", "audio/mpeg", "Composer",
                               "https://label.example.org/release", "https://label.example.org/license", None)
        server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(
            source, max_upstream=1, recording_grants={"abcdefghijk": grant}))
        serving = threading.Thread(target=server.serve_forever, daemon=True)
        serving.start()
        first = []
        running = threading.Thread(target=lambda: first.append(
            request(server.server_port, "/v1/search?q=music")), daemon=True)
        try:
            running.start()
            self.assertTrue(source.entered.wait(2), "first upstream call must start")
            status, headers, body = request(server.server_port, "/v1/search?q=another")
            self.assertEqual(status, 503)
            self.assertEqual(headers.get("Retry-After"), "1")
            self.assertIn("busy", body)
            self.assertNotIn("music", body)
            status, headers, body = request(server.server_port, "/v1/playback/abcdefghijk")
            self.assertEqual(status, 200)
            self.assertIn("publisher_audio", body)
            self.assertEqual(headers["Cache-Control"], "no-store")
            status, headers, body = request(server.server_port, "/health")
            self.assertEqual(status, 200)
            self.assertIn("public-only", body)
            self.assertEqual(source.calls, 1, "overloaded request must never call provider")
            source.release.set()
            running.join(timeout=3)
            self.assertEqual(len(first), 1)
            self.assertEqual(first[0][0], 200)
            self.assertEqual(request(server.server_port, "/v1/search?q=again")[0], 200)
            self.assertEqual(source.calls, 2)
        finally:
            source.release.set()
            server.shutdown()
            server.server_close()
            serving.join(timeout=3)
            running.join(timeout=3)


if __name__ == "__main__":
    unittest.main()
