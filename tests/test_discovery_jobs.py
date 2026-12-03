import http.client
import json
import threading
import time
import unittest
from http.server import ThreadingHTTPServer
from unittest.mock import patch

from services.ytmusicapi_gateway.discovery_jobs import DiscoveryRefreshQueue
from services.ytmusicapi_gateway.public_cache import PublicMetadataCache
from services.ytmusicapi_gateway.server import make_handler


class DiscoveryJobTests(unittest.TestCase):
    def test_queue_bounds_and_coalesces_and_shutdown_discards_pending(self):
        pending = threading.Event()
        release = threading.Event()
        finished = threading.Event()
        calls = []

        def refresh(key):
            calls.append(key)
            pending.set()
            release.wait(timeout=3)
            finished.set()
            return True

        queue = DiscoveryRefreshQueue(refresh, capacity=2)
        try:
            self.assertTrue(queue.submit("home"))
            self.assertTrue(pending.wait(1))
            self.assertFalse(queue.submit("home"))
            self.assertTrue(queue.submit("explore"))
            self.assertFalse(queue.submit("moods"))
            self.assertEqual(queue.stats()["pending"], 1)
            queue.close(timeout=0)
            self.assertEqual(queue.stats()["pending"], 0)
            self.assertFalse(queue.submit("moods"))
            release.set()
            self.assertTrue(finished.wait(1))
        finally:
            release.set()
            queue.close()
        self.assertEqual(calls, ["home"])

    def test_grace_window_and_foreground_writes_win(self):
        cache = PublicMetadataCache(ttl_seconds=5, stale_seconds=10)
        path = "/v1/home"
        with patch("services.ytmusicapi_gateway.public_cache.monotonic") as clock:
            clock.return_value = 100
            self.assertTrue(cache.put(path, {"old": True}))
            clock.return_value = 105
            self.assertEqual(cache.lookup(path, allow_stale=True), ({"old": True}, True))
            self.assertFalse(cache.refreshable("/v1/search?q=private"))
            self.assertTrue(cache.put(path, {"new": True}))
            self.assertFalse(cache.put(path, {"old": True}, only_if_stale=True))
            clock.return_value = 121
            self.assertIsNone(cache.lookup(path, allow_stale=True))

    def test_stale_http_request_returns_without_waiting_and_refreshes_once(self):
        refresh_started = threading.Event()
        release_refresh = threading.Event()

        class Source:
            home_calls = 0

            def home(self, *_):
                self.home_calls += 1
                if self.home_calls > 1:
                    refresh_started.set()
                    release_refresh.wait(timeout=4)
                return [{"title": f"Home {self.home_calls}"}]

            def search(self, *_):
                return []

        source = Source()
        handler = make_handler(source, max_upstream=2)
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()

        def get(path):
            conn = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=1.5)
            try:
                conn.request("GET", path)
                response = conn.getresponse()
                self.assertEqual(response.status, 200)
                self.assertEqual(response.getheader("Cache-Control"), "no-store")
                return json.loads(response.read())
            finally:
                conn.close()

        try:
            with patch("services.ytmusicapi_gateway.public_cache.monotonic") as clock:
                clock.return_value = 100
                self.assertEqual(get("/v1/home")[0]["title"], "Home 1")
                clock.return_value = 150
                self.assertEqual(get("/v1/home")[0]["title"], "Home 1")
                self.assertTrue(refresh_started.wait(1))
                self.assertEqual(get("/v1/home")[0]["title"], "Home 1")
                self.assertEqual(get("/v1/search?q=test"), [])
                self.assertEqual(source.home_calls, 2)
                release_refresh.set()
                deadline = time.monotonic() + 1.5
                while get("/metrics")["discoveryRefresh"]["completed"] != 1:
                    self.assertLess(time.monotonic(), deadline, "background refresh finished")
                    time.sleep(0.01)
                self.assertEqual(get("/v1/home")[0]["title"], "Home 2")
        finally:
            release_refresh.set()
            server.shutdown()
            handler.close_discovery_jobs()
            server.server_close()
            thread.join(timeout=2)
