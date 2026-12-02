import http.client
import threading
import unittest
from http.server import ThreadingHTTPServer
from services.ytmusicapi_gateway.operations import RequestBudget, request_event
from services.ytmusicapi_gateway.server import make_handler


class Source:
    calls = 0
    def search(self, *args):
        self.calls += 1
        return []


class OperationsTests(unittest.TestCase):
    def test_budget_refills_and_bounds_burst(self):
        now = [0.0]
        budget = RequestBudget(60, 2, clock=lambda: now[0])
        self.assertTrue(budget.allow())
        self.assertTrue(budget.allow())
        self.assertFalse(budget.allow())
        now[0] = 1.0
        self.assertTrue(budget.allow())
        self.assertFalse(budget.allow())
        now[0] = 1000
        self.assertTrue(budget.allow())
        self.assertTrue(budget.allow())
        self.assertFalse(budget.allow())

    def test_invalid_limits(self):
        for rate, burst in [(0, 1), (60, 0), (1, 2), (True, 1), (6001, 1)]:
            with self.subTest(rate=rate, burst=burst), self.assertRaises(ValueError):
                RequestBudget(rate, burst)

    def test_event_does_not_retain_target(self):
        event = request_event("/v1/playback/privateID?token=secret", 502, 0.125, "test")
        self.assertEqual(event["duration_ms"], 125)
        self.assertNotIn("privateID", str(event))
        self.assertNotIn("secret", str(event))

    def test_http_limit_does_not_block_health_or_call_upstream(self):
        source, events = Source(), []
        server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(
            source, requests_per_minute=1, request_burst=1, event_sink=events.append))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        def get(path):
            conn = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=3)
            try:
                conn.request("GET", path)
                response = conn.getresponse()
                response.read()
                return response.status, dict(response.getheaders())
            finally:
                conn.close()
        try:
            self.assertEqual(get("/v1/search?q=private-search")[0], 200)
            status, headers = get("/v1/search?q=private-search")
            self.assertEqual(status, 429)
            self.assertEqual(headers["Retry-After"], "60")
            self.assertTrue(headers["X-Request-ID"])
            self.assertEqual(get("/health")[0], 200)
            self.assertEqual(get("/ready")[0], 200)
            self.assertEqual(source.calls, 1)
            self.assertNotIn("private-search", str(events))
            self.assertEqual([e["status"] for e in events], [200, 429, 200, 200])
        finally:
            server.shutdown()
            server.server_close()
            thread.join(3)
