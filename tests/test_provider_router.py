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


    def test_failed_health_probe_does_not_disable_other_providers(self):
        class BrokenHealth(FakeProvider):
            def health(self):
                raise TimeoutError("upstream unavailable")

        broken = BrokenHealth("broken")
        healthy = FakeProvider("healthy", resolve_result=ResolvedRecording(
            provider="healthy", recording_id="eligible"))
        router = ProviderRouter([broken, healthy])
        self.assertEqual([h.name for h in router.candidates()], ["healthy"])
        self.assertEqual(router.resolve("recording").provider, "healthy")
        snapshot = router.snapshot()["providers"]
        self.assertFalse(snapshot[0]["available"])
        self.assertTrue(snapshot[1]["available"])

    def test_failed_resolver_falls_through_to_eligible_provider(self):
        class BrokenResolver(FakeProvider):
            def resolve(self, query, *, prefer=None):
                raise OSError("upstream disconnected")

        required = [ProviderCapability.FULL_STREAM]
        broken = BrokenResolver("broken", latency_ms=1, capabilities=required)
        metadata = FakeProvider("metadata", latency_ms=2, resolve_result=ResolvedRecording(
            provider="metadata", recording_id="metadata-only"))
        playable = FakeProvider("playable", latency_ms=3, capabilities=required,
                                resolve_result=ResolvedRecording(
                                    provider="playable", recording_id="eligible"))
        router = ProviderRouter([broken, metadata, playable])
        result = router.resolve("recording", prefer=required)
        self.assertIsNotNone(result)
        self.assertEqual(result.provider, "playable")
        self.assertIsNone(ProviderRouter([broken, metadata]).resolve("recording", prefer=required))

    def test_duplicate_or_blank_provider_names_are_rejected(self):
        with self.assertRaises(ValueError):
            ProviderRouter([FakeProvider("duplicate"), FakeProvider("duplicate")])
        with self.assertRaises(ValueError):
            ProviderRouter([FakeProvider(" ")])

    def test_mismatched_health_identity_cannot_authorize_other_provider(self):
        class MisidentifiedHealth(FakeProvider):
            def health(self):
                return ProviderHealth(name="metadata", available=True,
                                      capabilities=frozenset([ProviderCapability.FULL_STREAM]))

        impostor = MisidentifiedHealth("impostor")
        metadata = FakeProvider("metadata", resolve_result=ResolvedRecording(
            provider="metadata", recording_id="not-a-full-stream"))
        router = ProviderRouter([impostor, metadata])
        self.assertEqual(router.candidates(require=[ProviderCapability.FULL_STREAM]), [])
        self.assertIsNone(router.resolve("recording", prefer=[ProviderCapability.FULL_STREAM]))
        self.assertFalse(router.snapshot()["providers"][0]["available"])

    def test_mismatched_or_empty_recording_identity_falls_through(self):
        required = [ProviderCapability.FULL_STREAM]
        mismatch = FakeProvider("mismatch", latency_ms=1, capabilities=required,
                               resolve_result=ResolvedRecording(provider="different", recording_id="abc"))
        empty = FakeProvider("empty", latency_ms=2, capabilities=required,
                            resolve_result=ResolvedRecording(provider="empty", recording_id=" "))
        eligible = FakeProvider("eligible", latency_ms=3, capabilities=required,
                               resolve_result=ResolvedRecording(provider="eligible", recording_id="abc"))
        self.assertEqual(ProviderRouter([mismatch, empty, eligible]).resolve(
            "recording", prefer=required).provider, "eligible")


if __name__ == "__main__":
    unittest.main()
