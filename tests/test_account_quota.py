import http.client
import os
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from http.server import ThreadingHTTPServer
from uuid import uuid4
from unittest.mock import patch
from services.ytmusicapi_gateway.identity import SupabaseIdentity, AuthUnavailable
from services.ytmusicapi_gateway.operations import RedisRequestBudget
from services.ytmusicapi_gateway.server import make_handler


class Source:
    def search(self, *args):
        return []


class Identity:
    def verify(self, token):
        return {"fixture-a": "account-a", "fixture-b": "account-b"}.get(token)


class IdentityTests(unittest.TestCase):
    def test_invalid_token_never_calls_auth(self):
        verifier = SupabaseIdentity("https://test.supabase.co", "sb_publishable_fixture")
        with patch("requests.get") as get:
            self.assertIsNone(verifier.verify("untrusted-id"))
            get.assert_not_called()

    def test_auth_failure_is_not_guest(self):
        import requests
        verifier = SupabaseIdentity("https://test.supabase.co", "sb_publishable_fixture")
        with patch("requests.get", side_effect=requests.Timeout):
            with self.assertRaises(AuthUnavailable):
                verifier.verify("aaa.bbb.ccc")


@unittest.skipUnless(os.getenv("BREEZZE_TEST_REDIS_URL"), "Redis integration dependency missing")
class AccountQuotaTests(unittest.TestCase):
    def test_two_gateways_isolate_accounts_and_reject_forgery(self):
        url = os.environ["BREEZZE_TEST_REDIS_URL"]
        key = "breezze:test:" + uuid4().hex
        budgets = [RedisRequestBudget(url, 60, 2, namespace=key) for _ in range(2)]
        events = []
        servers = [ThreadingHTTPServer(("127.0.0.1", 0), make_handler(
            Source(), requests_per_minute=120, request_burst=30, identity=Identity(),
            account_budget=b, require_account=True, event_sink=events.append)) for b in budgets]
        threads = [threading.Thread(target=s.serve_forever, daemon=True) for s in servers]
        for t in threads: t.start()
        def get(i, token=None):
            c = http.client.HTTPConnection("127.0.0.1", servers[i].server_port, timeout=5)
            try:
                c.request("GET", "/v1/search?q=private", headers={"X-Breezze-Session":token} if token else {})
                r = c.getresponse()
                r.read()
                return r.status
            finally:
                c.close()
        try:
            self.assertEqual(get(0), 401)
            self.assertEqual(get(0, "account-a"), 401)
            self.assertEqual(get(0, "fixture-a"), 200)
            self.assertEqual(get(1, "fixture-a"), 200)
            self.assertEqual(get(0, "fixture-a"), 429)
            self.assertEqual(get(1, "fixture-b"), 200)
            self.assertNotIn("fixture-a", str(events))
            self.assertNotIn("private", str(events))
        finally:
            for s in servers: s.shutdown(); s.server_close()
            for t in threads: t.join(3)
            for b in budgets: b.client.close()

    def test_1000_synthetic_account_budgets(self):
        # Real Redis, 1000 unique logical accounts, bounded worker pool.
        # This is not 1000 simultaneous end-to-end HTTP users.
        url = os.environ["BREEZZE_TEST_REDIS_URL"]
        b = RedisRequestBudget(url, 1, 1, namespace="breezze:test:" + uuid4().hex)
        try:
            with ThreadPoolExecutor(max_workers=16) as pool:
                self.assertTrue(all(pool.map(lambda i: b.allow(str(i)), range(1000))))
                self.assertFalse(any(pool.map(lambda i: b.allow(str(i)), range(1000))))
        finally:
            b.client.close()


class ExceptionEventTests(unittest.TestCase):
    def test_unexpected_exception_is_classified_without_sensitive_details(self):
        events = []
        server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(Source(), event_sink=events.append))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with patch("services.ytmusicapi_gateway.server.dispatch", side_effect=RuntimeError("private-token")):
                c = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=5)
                try:
                    c.request("GET", "/v1/search?q=private-query")
                    response = c.getresponse()
                    self.assertEqual(response.status, 500)
                    self.assertNotIn(b"private", response.read())
                finally:
                    c.close()
            self.assertEqual(events[-1]["event"], "gateway_exception")
            self.assertEqual(events[-1]["error_code"], "GATEWAY_HTTP_500")
            self.assertNotIn("private", str(events))
        finally:
            server.shutdown()
            server.server_close()
            thread.join(3)
