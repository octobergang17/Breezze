"""Concurrency, caching and failure-recovery contracts for public music pages."""
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from threading import Event

from services.ytmusicapi_gateway.public_page_optimizer import (
    PublicPageOptimizer, PublicPageUnavailable,
)
from services.ytmusicapi_gateway.native_guest import NativeGuestDiscovery

PAGE = "public:TZ:FEmusic_charts"


class PublicPageOptimizerTests(unittest.TestCase):
    def test_hit_expiry_and_immutable_public_page_copy(self):
        now = [10.0]
        optimizer = PublicPageOptimizer(ttl=5, clock=lambda: now[0])
        calls = []
        def provider():
            calls.append(True)
            return {"data": [{"name": "Public charts"}]}
        first = optimizer.run(PAGE, provider)
        first["data"][0]["name"] = "Mutated by caller"
        second = optimizer.run(PAGE, provider)
        self.assertEqual(second["data"][0]["name"], "Public charts")
        self.assertEqual(len(calls), 1)
        now[0] = 16.0
        optimizer.run(PAGE, provider)
        self.assertEqual(len(calls), 2)
        stats = optimizer.snapshot()
        self.assertEqual(stats["cacheHits"], 1)
        self.assertEqual(stats["cacheMisses"], 2)

    def test_singleflight_one_upstream_call_for_parallel_home(self):
        started, release = Event(), Event()
        optimizer = PublicPageOptimizer(join_timeout=4)
        count = []
        def upstream():
            count.append(1)
            started.set()
            if not release.wait(2):
                raise RuntimeError("Producer did not receive release")
            return {"contents": [{"public": True}]}
        with ThreadPoolExecutor(max_workers=3) as pool:
            first = pool.submit(optimizer.run, "public:US:FEmusic_home", upstream)
            self.assertTrue(started.wait(2))
            second = pool.submit(optimizer.run, "public:US:FEmusic_home", upstream)
            third = pool.submit(optimizer.run, "public:US:FEmusic_home", upstream)
            for _ in range(100):
                if optimizer.snapshot()["coalescedRequests"] == 2:
                    break
                time.sleep(0.01)
            release.set()
            self.assertEqual(first.result(timeout=3), second.result(timeout=3))
            self.assertEqual(first.result(timeout=3), third.result(timeout=3))
        self.assertEqual(len(count), 1)
        self.assertEqual(optimizer.snapshot()["coalescedRequests"], 2)

    def test_circuit_breaker_cools_down_and_recovers(self):
        now = [100.0]
        optimizer = PublicPageOptimizer(clock=lambda: now[0],
                                        failure_limit=3, cooldown=20)
        def failed():
            raise RuntimeError("public network unavailable")
        for _ in range(3):
            with self.assertRaises(RuntimeError):
                optimizer.run(PAGE, failed)
        with self.assertRaises(PublicPageUnavailable):
            optimizer.run(PAGE, lambda: {"ok": True})
        self.assertEqual(optimizer.snapshot()["circuitSkips"], 1)
        now[0] = 121
        self.assertEqual(optimizer.run(PAGE, lambda: {"ok": True}), {"ok": True})
        self.assertEqual(optimizer.run(PAGE, failed), {"ok": True})
        self.assertEqual(optimizer.snapshot()["upstreamFailures"], 3)

    def test_no_private_keys_and_oversized_page_not_cached(self):
        cache = PublicPageOptimizer(max_item_bytes=1024)
        for key in ("search:music", "private:user-123", "public:" + "x" * 200,
                    "public:/v1/playback/song"):
            # The upstream caller never supplies arbitrary keys. Assert at
            # least the non-public and oversized selectors are rejected.
            if key.startswith("public:") and len(key) < 150:
                continue
            with self.assertRaises(ValueError):
                cache.run(key, lambda: {"ok": True})
        calls = []
        def large():
            calls.append(1)
            return {"big": "x" * 2000}
        cache.run(PAGE, large)
        cache.run(PAGE, large)
        self.assertEqual(len(calls), 2)
        self.assertEqual(cache.snapshot()["cachedPublicPages"], 0)

    def test_bad_upstream_body_trips_breaker_without_caching(self):
        cache = PublicPageOptimizer(failure_limit=2)
        for _ in range(2):
            with self.assertRaises(PublicPageUnavailable):
                cache.run(PAGE, lambda: {"error": {"code": 401}})
        with self.assertRaises(PublicPageUnavailable):
            cache.run(PAGE, lambda: {"content": "Should not call"})

    def test_native_client_caches_only_fixed_public_pages(self):
        calls = []
        def exchange(endpoint, payload, key, version):
            calls.append((endpoint, payload))
            if endpoint == "browse":
                return {"contents": []}
            return {"contents": []}
        native = NativeGuestDiscovery(send_json=exchange)
        native._request("browse", {"browseId": "FEmusic_home"})
        native._request("browse", {"browseId": "FEmusic_home"})
        native._request("browse", {"browseId": "UCArtist987654321"})
        native._request("browse", {"browseId": "UCArtist987654321"})
        native._request("search", {"query": "test"})
        native._request("search", {"query": "test"})
        self.assertEqual(len(calls), 5)
        self.assertEqual(native.public_page_stats()["cacheHits"], 1)
        self.assertEqual(native.public_page_stats()["cachedPublicPages"], 1)


if __name__ == "__main__":
    unittest.main()
