"""Provider router must prefer healthy, capable, low-latency sources."""
import unittest
from services.ytmusicapi_gateway.provider_router import (
    MediaProvider,
    ProviderCapability,
    ProviderHealth,
    ProviderRouter,
    ResolvedRecording,
)


class FakeProvider:
    def __init__(self, name, available=True, latency_ms=10.0, circuit_open=False,
                 capabilities=None, resolve_result=None):
        self.name = name
        self._available = available
        self._latency = latency_ms
        self._circuit_open = circuit_open
        self._capabilities = frozenset(capabilities or [ProviderCapability.METADATA])
        self._resolve_result = resolve_result

    def health(self):
        return ProviderHealth(
            name=self.name,
            available=self._available,
            latency_ms=self._latency,
            circuit_open=self._circuit_open,
            capabilities=self._capabilities,
        )

    def resolve(self, query, *, prefer=None):
        return self._resolve_result


class ProviderRouterTests(unittest.TestCase):
    def test_skips_unavailable_and_open_circuit(self):
        a = FakeProvider("a", available=False)
        b = FakeProvider("b", circuit_open=True)
        c = FakeProvider("c", available=True, latency_ms=5)
        router = ProviderRouter([a, b, c])
        names = [h.name for h in router.candidates()]
        self.assertEqual(names, ["c"])

    def test_filters_by_required_capability(self):
        meta = FakeProvider("meta", capabilities=[ProviderCapability.METADATA])
        open_cat = FakeProvider(
            "open",
            capabilities=[ProviderCapability.OPEN_CATALOG, ProviderCapability.METADATA],
            latency_ms=20,
        )
        router = ProviderRouter([meta, open_cat])
        names = [h.name for h in router.candidates(require=[ProviderCapability.OPEN_CATALOG])]
        self.assertEqual(names, ["open"])

    def test_prefers_lower_latency(self):
        slow = FakeProvider("slow", latency_ms=80)
        fast = FakeProvider("fast", latency_ms=12)
        router = ProviderRouter([slow, fast])
        names = [h.name for h in router.candidates()]
        self.assertEqual(names, ["fast", "slow"])

    def test_resolve_returns_first_successful(self):
        empty = FakeProvider("empty", resolve_result=None)
        hit = FakeProvider(
            "hit",
            latency_ms=5,
            resolve_result=ResolvedRecording(
                provider="hit", recording_id="abc", title="Test Track"
            ),
        )
        router = ProviderRouter([empty, hit])
        result = router.resolve("test query")
        self.assertIsNotNone(result)
        self.assertEqual(result.provider, "hit")
        self.assertEqual(result.recording_id, "abc")

    def test_snapshot_shape(self):
        p = FakeProvider("p1")
        router = ProviderRouter([p])
        snap = router.snapshot()
        self.assertIn("providers", snap)
        self.assertEqual(snap["providers"][0]["name"], "p1")


if __name__ == "__main__":
    unittest.main()
