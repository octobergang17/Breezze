"""Real shared-store acceptance; skipped only in local environments without Redis."""
import http.client
import os
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from http.server import ThreadingHTTPServer
from uuid import uuid4
from services.ytmusicapi_gateway.operations import RedisRequestBudget, QuotaUnavailable
from services.ytmusicapi_gateway.server import make_handler


class Source:
    def search(self, *args):
        return []


@unittest.skipUnless(os.getenv("BREEZZE_TEST_REDIS_URL"), "Redis integration service not configured")
class SharedQuotaTests(unittest.TestCase):
    def test_two_http_servers_share_one_atomic_budget(self):
        url = os.environ["BREEZZE_TEST_REDIS_URL"]
        key = "breezze:test:" + uuid4().hex
        budgets = [RedisRequestBudget(url, 60, 10, namespace=key) for _ in range(2)]
        servers = [ThreadingHTTPServer(("127.0.0.1", 0), make_handler(Source(), shared_budget=b)) for b in budgets]
        threads = [threading.Thread(target=s.serve_forever, daemon=True) for s in servers]
        for t in threads: t.start()
        def get(i, path="/v1/search?q=synthetic-quota-test"):
            conn = http.client.HTTPConnection("127.0.0.1", servers[i % 2].server_port, timeout=5)
            try:
                conn.request("GET", path)
                resp = conn.getresponse()
                resp.read()
                return resp.status
            finally:
                conn.close()
        try:
            with ThreadPoolExecutor(max_workers=8) as pool:
                results = list(pool.map(get, range(40)))
            self.assertEqual(results.count(200), 10, results)
            self.assertEqual(results.count(429), 30, results)
            self.assertEqual(get(0, "/health"), 200)
            self.assertEqual(get(1, "/ready"), 200)
        finally:
            for s in servers: s.shutdown(); s.server_close()
            for t in threads: t.join(3)
            budgets[0].client.delete(key)
            for b in budgets: b.client.close()

    def test_dependency_outage_fails_closed(self):
        budget = RedisRequestBudget("redis://127.0.0.1:1/0", 60, 10)
        self.assertFalse(budget.ready())
        with self.assertRaises(QuotaUnavailable): budget.allow()
        budget.client.close()
