"""Backend contract: no fake healthy state under load, retry signals,
bounded JSON and no upstream errors or user queries leaked in responses.
"""
import http.client
import threading
import unittest
from http.server import ThreadingHTTPServer

from services.ytmusicapi_gateway.operations import QuotaUnavailable
from services.ytmusicapi_gateway.server import dispatch, make_handler


ID = "dQw4w9WgXcQ"


class PublicSource:
    def __init__(self, mode="ok"):
        self.mode = mode
        self.entered = threading.Event()
        self.release = threading.Event()
        self.calls = 0

    def search(self, *args):
        self.calls += 1
        if self.mode == "blocking":
            self.entered.set()
            self.release.wait(4)
        if self.mode == "too-big":
            return [{"title": "X" * 90000}]
        if self.mode == "rate-limited":
            error = RuntimeError("provider secret token=never-echo")
            error.response = type("Response", (), {"status_code": 429})()
            raise error
        if self.mode == "timeout":
            raise TimeoutError("private signed URL must never be echoed")
        return [{"videoId": ID, "title": "Music"}]

    def home(self, *args):
        return [{"title": "Public Home"}]


def request(port, path):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    try:
        conn.request("GET", path)
        response = conn.getresponse()
        return response.status, dict(response.getheaders()), response.read().decode()
    finally:
        conn.close()


class BackendReadinessTests(unittest.TestCase):
    def test_query_is_unambiguous_and_rejects_overlong_fields(self):
        source = PublicSource()
        for url in [
            "/v1/search?q=music&q=private",
            "/v1/search?q=music&debug=true",
            "/v1/home?limit=10&admin=true",
            "/v1/playback/" + ID + "?guest=0",
            "/v1/playback/" + ID + "?guest=1&guest=1",
            "/v1/search?q=foo%ZZ",
            "/v1/search?q=hi&a=1&b=2&c=3&d=4&e=5&f=6&g=7&h=8",
            "/v1/search?q=music&filter=songs&filter=videos",
            "https://attacker.example/v1/search?q=music",
        ]:
            with self.subTest(url=url):
                status, _ = dispatch(source, url)
                # A bad percent escape is rejected by the URI validator below.
                self.assertEqual(status, 400, url)
        self.assertEqual(source.calls, 0)
        self.assertEqual(dispatch(source, "/v1/search?q=music&filter=songs")[0], 200)

    def test_real_http_gateway_readiness_reports_available_slots(self):
        source = PublicSource()
        server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(source, max_upstream=1))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            status, headers, body = request(server.server_port, "/health")
            self.assertEqual(status, 200)
            self.assertIn("public-only", body)
            status, _, body = request(server.server_port, "/ready")
            self.assertEqual(status, 200)
            self.assertIn('"ready": true', body)
            self.assertIn('"providerVerified": false', body)
            status, _, body = request(server.server_port, "/ready?debug=1")
            self.assertEqual(status, 400)
            self.assertIn("Invalid readiness request", body)
            self.assertEqual(source.calls, 0, "readiness must not hit upstream provider")
        finally:
            server.shutdown()
            server.server_close()
            thread.join(3)

    def test_readiness_becomes_503_when_upstream_slots_are_exhausted(self):
        source = PublicSource("blocking")
        server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(source, max_upstream=1))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        blocker = threading.Thread(
            target=lambda: request(server.server_port, "/v1/search?q=music"), daemon=True,
        )
        try:
            blocker.start()
            self.assertTrue(source.entered.wait(3))
            status, headers, body = request(server.server_port, "/ready")
            self.assertEqual(status, 503)
            self.assertEqual(headers.get("Retry-After"), "1")
            self.assertIn("upstream_slots_full", body)
            self.assertIn('"ready": false', body)
            self.assertEqual(request(server.server_port, "/health")[0], 200)
            source.release.set()
            blocker.join(4)
            self.assertEqual(request(server.server_port, "/ready")[0], 200)
        finally:
            source.release.set()
            server.shutdown()
            server.server_close()
            thread.join(3)
            blocker.join(3)

    def test_railway_health_and_catalog_fail_closed_when_shared_quota_is_down(self):
        class UnavailableSharedQuota:
            retry_after = 1

            def ready(self):
                return False

            def allow(self):
                raise QuotaUnavailable("private Redis connection details")

        source = PublicSource()
        server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(
            source, shared_budget=UnavailableSharedQuota(),
        ))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            status, headers, body = request(server.server_port, "/health")
            self.assertEqual(status, 503)
            self.assertEqual(headers.get("Retry-After"), "1")
            self.assertIn('"ok": false', body)
            self.assertIn('"quotaReady": false', body)
            self.assertEqual(request(server.server_port, "/ready")[0], 503)
            status, _, body = request(server.server_port, "/v1/search?q=fixture")
            self.assertEqual(status, 503)
            self.assertNotIn("private", body)
            self.assertEqual(source.calls, 0)
        finally:
            server.shutdown()
            server.server_close()
            thread.join(3)

    def test_provider_status_maps_to_safe_retry_with_no_secrets(self):
        for mode,expected in (("rate-limited",429),("timeout",504)):
            with self.subTest(mode=mode):
                source = PublicSource(mode)
                status, payload = dispatch(source, "/v1/search?q=test")
                self.assertEqual(status, expected)
                self.assertNotIn("token", str(payload))
                self.assertNotIn("signed", str(payload))

    def test_json_response_budget_limits_oversized_provider_payload(self):
        with self.assertRaises(ValueError):
            make_handler(PublicSource(), max_response_bytes=True)
        with self.assertRaises(ValueError):
            make_handler(PublicSource(), max_response_bytes=100)
        source = PublicSource("too-big")
        server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(
            source, max_response_bytes=65536,
        ))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            status, headers, body = request(server.server_port, "/v1/search?q=oversized")
            self.assertEqual(status, 502)
            self.assertIn("exceeds safe size", body)
            self.assertLess(len(body), 200)
            self.assertEqual(headers.get("Cache-Control"), "no-store")
            self.assertEqual(headers.get("X-Content-Type-Options"), "nosniff")
        finally:
            server.shutdown()
            server.server_close()
            thread.join(3)


if __name__ == "__main__":
    unittest.main()
