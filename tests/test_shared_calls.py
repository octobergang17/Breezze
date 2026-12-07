import http.client
import json
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from http.server import ThreadingHTTPServer

from services.ytmusicapi_gateway.shared_calls import PublicSharedCalls
from services.ytmusicapi_gateway.server import make_handler


class SharedCallsTests(unittest.TestCase):
    def test_private_requests_and_failures_are_not_reused(self):
        shared = PublicSharedCalls()
        for path in ("/v1/search?q=private", "/v1/playback/dQw4w9WgXcQ"):
            for value in (1, 2):
                self.assertEqual(shared.run(path, lambda: (200, value)), (200, value))
        self.assertEqual(shared.stats()["leaders"], 0)
        self.assertEqual(shared.run("/v1/home", lambda: (503, {})), (503, {}))
        self.assertEqual(shared.run("/v1/home", lambda: (200, [])), (200, []))
        self.assertEqual(shared.stats()["active"], 0)
        self.assertEqual(shared.stats()["leaders"], 2)

    def test_waiter_timeout_and_capacity_do_not_start_duplicate_requests(self):
        shared = PublicSharedCalls(capacity=1, max_waiters=1, wait_seconds=0.05)
        entered, release = threading.Event(), threading.Event()
        def produce():
            entered.set()
            release.wait(2)
            return 200, []
        with ThreadPoolExecutor(max_workers=2) as pool:
            leader = pool.submit(shared.run, "/v1/home", produce)
            try:
                self.assertTrue(entered.wait(1))
                self.assertEqual(shared.run("/v1/explore", lambda: self.fail("capacity exceeded"))[0], 503)
                self.assertEqual(shared.run("/v1/home", lambda: self.fail("duplicate"))[0], 503)
                self.assertEqual(shared.stats()["timeouts"], 1)
                self.assertEqual(shared.stats()["waiting"], 0)
            finally:
                release.set()
            self.assertEqual(leader.result(2), (200, []))
        self.assertEqual(shared.stats()["active"], 0)

    def test_concurrent_http_discovery_uses_one_upstream_slot(self):
        entered, release = threading.Event(), threading.Event()
        class Source:
            calls = 0
            def home(self, *args):
                self.calls += 1
                entered.set()
                release.wait(4)
                return [{"title": "Public fixture", "contents": []}]
        source = Source()
        handler = make_handler(source, max_upstream=1, request_burst=30)
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        serving = threading.Thread(target=server.serve_forever, daemon=True)
        serving.start()
        def get(path):
            conn = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=6)
            try:
                conn.request("GET", path)
                response = conn.getresponse()
                return response.status, json.loads(response.read())
            finally:
                conn.close()
        try:
            with ThreadPoolExecutor(max_workers=5) as pool:
                first = pool.submit(get, "/v1/home?limit=10")
                try:
                    self.assertTrue(entered.wait(2))
                    followers = [pool.submit(get, "/v1/home?limit=10") for _ in range(4)]
                    deadline = time.monotonic() + 2
                    while time.monotonic() < deadline:
                        _, metrics = get("/metrics")
                        if metrics["publicSharedCalls"]["waiting"] == 4:
                            break
                        time.sleep(0.02)
                    else:
                        self.fail("followers did not join the running call")
                    self.assertEqual(source.calls, 1)
                finally:
                    release.set()
                results = [first.result(6)] + [f.result(6) for f in followers]
                self.assertTrue(all(status == 200 for status, _ in results))
                self.assertTrue(all(body == results[0][1] for _, body in results))
                self.assertEqual(source.calls, 1)
                self.assertEqual(get("/v1/home?limit=10")[0], 200)
                self.assertEqual(source.calls, 1)
                self.assertEqual(get("/metrics")[1]["publicSharedCalls"]["joined"], 4)
        finally:
            release.set()
            server.shutdown()
            server.server_close()
            handler.close_discovery_jobs()
            serving.join(2)
