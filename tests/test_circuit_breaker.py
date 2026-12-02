"""Circuit breaker must open on consecutive failures and recover safely."""
import unittest
from time import monotonic

from services.ytmusicapi_gateway.operations import CircuitBreaker


class FakeClock:
    def __init__(self, start=1000.0):
        self.now = start

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


class CircuitBreakerTests(unittest.TestCase):
    def test_starts_closed_and_allows(self):
        clock = FakeClock()
        cb = CircuitBreaker(failure_threshold=3, recovery_timeout=10.0, clock=clock)
        self.assertTrue(cb.allow())
        self.assertEqual(cb.snapshot()["state"], "closed")

    def test_opens_after_threshold_failures(self):
        clock = FakeClock()
        cb = CircuitBreaker(failure_threshold=3, recovery_timeout=10.0, clock=clock)
        for _ in range(3):
            self.assertTrue(cb.allow())
            cb.record_failure()
        self.assertEqual(cb.snapshot()["state"], "open")
        self.assertFalse(cb.allow())

    def test_success_resets_failures(self):
        clock = FakeClock()
        cb = CircuitBreaker(failure_threshold=3, recovery_timeout=10.0, clock=clock)
        cb.record_failure()
        cb.record_failure()
        cb.record_success()
        self.assertEqual(cb.snapshot()["failures"], 0)
        self.assertEqual(cb.snapshot()["state"], "closed")

    def test_half_open_after_recovery_timeout(self):
        clock = FakeClock()
        cb = CircuitBreaker(failure_threshold=2, recovery_timeout=5.0, clock=clock)
        cb.record_failure()
        cb.record_failure()
        self.assertEqual(cb.snapshot()["state"], "open")
        self.assertFalse(cb.allow())
        clock.advance(5.0)
        self.assertTrue(cb.allow())  # moves to half_open
        self.assertEqual(cb.snapshot()["state"], "half_open")
        self.assertFalse(cb.allow())  # no second concurrent probe

    def test_half_open_success_closes(self):
        clock = FakeClock()
        cb = CircuitBreaker(failure_threshold=2, recovery_timeout=5.0, clock=clock)
        cb.record_failure()
        cb.record_failure()
        clock.advance(5.0)
        self.assertTrue(cb.allow())
        cb.record_success()
        self.assertEqual(cb.snapshot()["state"], "closed")

    def test_half_open_failure_reopens(self):
        clock = FakeClock()
        cb = CircuitBreaker(failure_threshold=2, recovery_timeout=5.0, clock=clock)
        cb.record_failure()
        cb.record_failure()
        clock.advance(5.0)
        self.assertTrue(cb.allow())
        cb.record_failure()
        self.assertEqual(cb.snapshot()["state"], "open")
        self.assertFalse(cb.allow())


if __name__ == "__main__":
    unittest.main()
