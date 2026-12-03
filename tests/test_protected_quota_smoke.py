import unittest
from collections import Counter
from threading import Lock

from scripts import protected_quota_smoke as smoke


class ProtectedQuotaSmokeTests(unittest.TestCase):
    def test_burst_is_bounded_and_replica_success_is_not_inferred(self):
        calls = Counter()
        lock = Lock()

        def fixture(password, token=None):
            self.assertEqual(password, "test-only")
            with lock:
                calls[token] += 1
                number = calls[token]
            if token is None:
                return "account_required", None
            if token == "fixture-a" and number > 12:
                return "account_limited", str(number)
            return "allowed", str(number)

        result = smoke.run("test-only", "fixture-a", "fixture-b", request=fixture)
        self.assertEqual(result["first_fixture"], {"allowed": 12, "account_limited": 4})
        self.assertEqual(result["second_fixture_after_burst"], "allowed")
        self.assertEqual(result["status"], "account_quota_observed_replica_correlation_required")
        self.assertEqual(calls, {None: 1, "fixture-a": 16, "fixture-b": 2})

    def test_global_limit_does_not_count_as_account_quota(self):
        def fixture(_, token=None):
            return {None: "account_required", "fixture-a": "gateway_limited",
                    "fixture-b": "allowed"}[token], None
        result = smoke.run("test-only", "fixture-a", "fixture-b", request=fixture)
        self.assertEqual(result["status"], "inconclusive")

    def test_no_burst_if_the_account_gate_cannot_be_confirmed(self):
        def fixture(_, token=None):
            self.assertIsNone(token)
            return "unexpected", None
        result = smoke.run("test-only", "fixture-a", "fixture-b", request=fixture)
        self.assertEqual(result, {"status": "blocked_at_account_gate"})
