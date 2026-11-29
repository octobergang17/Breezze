"""Public-only diagnostics: no secrets, identity, media or user queries."""
import unittest

from services.ytmusicapi_gateway.core import YTMusicSource
from services.ytmusicapi_gateway.native_guest import (
    NativeFirstPublicClient, NativeGuestDiscovery,
)
from services.ytmusicapi_gateway.server import dispatch


class DiagnosticsTests(unittest.TestCase):
    def test_native_public_cache_stats_are_nonpersonal(self):
        provider = NativeGuestDiscovery(send_json=lambda *args: {"contents": []})
        provider._request("browse", {"browseId": "FEmusic_charts"}, region="TZ")
        provider._request("browse", {"browseId": "FEmusic_charts"}, region="TZ")
        client = NativeFirstPublicClient(provider, object())
        status, body = dispatch(YTMusicSource(client), "/v1/catalog-status")
        self.assertEqual(status, 200)
        self.assertEqual(body["engine"], "breezze-native-guest")
        self.assertEqual(body["authentication"], "public-only")
        self.assertTrue(body["publicMetadataOnly"])
        self.assertFalse(body["audioVerified"])
        self.assertFalse(body["offlineCatalogAvailable"])
        self.assertEqual(body["publicPageCache"]["cacheHits"], 1)
        self.assertEqual(body["publicPageCache"]["cacheMisses"], 1)
        self.assertFalse(any(secret in str(body).lower() for secret in (
            "AIza", "FEmusic_charts", "music.youtube.com", "cookie",
            "authorization", "search_term", "user_id",
        )))

    def test_disabled_native_engine_has_truthful_status(self):
        status, body = dispatch(YTMusicSource(object()), "/v1/catalog-status")
        self.assertEqual(status, 200)
        self.assertEqual(body["engine"], "public-legacy")
        self.assertEqual(body["publicPageCache"], {})
        self.assertEqual(dispatch(YTMusicSource(object()),
                                  "/v1/catalog-status?user=secret")[0], 400)
        self.assertEqual(dispatch(YTMusicSource(object()),
                                  "/v1/catalog-status?user=secret")[1]["error"],
                         "Invalid or unsupported request")


if __name__ == "__main__":
    unittest.main()
