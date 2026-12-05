import io
import json
import unittest
from urllib.parse import urlsplit, parse_qs
from types import SimpleNamespace
from services.ytmusicapi_gateway.server import dispatch
from services.ytmusicapi_gateway.audius_public import PublicAudiusSource

def row(**updates):
    return {"id": "abc123", "title": "Fixture recording", "user": {"name": "Fixture artist"},
            "is_available": True, "is_streamable": True, "access": {"stream": True},
            "is_stream_gated": False, "is_unlisted": False,
            "is_delete": False, "is_scheduled_release": False, "duration": 120,
            "isrc": "USABC2600001", **updates}

class PublicProviderTests(unittest.TestCase):
    def provider(self, data):
        self.calls = []
        def opener(request, timeout):
            self.calls.append(request.full_url)
            self.assertEqual(urlsplit(request.full_url).hostname, "api.audius.co")
            self.assertIsNone(request.get_header("Authorization"))
            return io.BytesIO(json.dumps({"data": data}).encode())
        return PublicAudiusSource(opener=opener)

    def test_paged_search_filters_and_preserves_identity(self):
        adapter = self.provider([row(), row(is_stream_gated=True), row(id="bad/path"), row()])
        page = adapter.search_page("A & B", 2, 4)
        self.assertEqual(len(page["results"]), 1)
        self.assertEqual(page["results"][0]["id"], "audius:abc123")
        self.assertEqual(page["results"][0]["isrc"], "USABC2600001")
        self.assertEqual(page["nextPage"], 3)
        self.assertEqual(parse_qs(urlsplit(self.calls[0]).query)["query"], ["A & B"])
        self.assertEqual(parse_qs(urlsplit(self.calls[0]).query)["offset"], ["4"])

    def test_playback_rechecks_rights_and_only_returns_public_endpoint(self):
        adapter = self.provider(row())
        playback = adapter.playback("abc123")
        self.assertEqual(playback["audio"]["url"], "https://api.audius.co/v1/tracks/abc123/stream?app_name=Breezze")
        self.assertFalse(playback["streamVerified"])
        self.assertFalse(playback["offlineAuthorized"])
        self.assertEqual(len(self.calls), 1)
        for restricted in (row(is_available=False), row(is_stream_gated=True),
                           row(is_unlisted=True), row(is_delete=True), row(is_streamable=False),
                           row(access={"stream": False}), row(allowed_api_keys=[]),
                           row(is_scheduled_release=True), row(allowed_api_keys=["key"]),
                           row(access_authorities=["address"]), row(stream_conditions={"gate": True}),
                           row(id="other")):
            self.assertIsNone(self.provider(restricted).playback("abc123"))

    def test_invalid_input_and_missing_access_flags_fail_closed(self):
        adapter = self.provider(row())
        for identifier in ("../private", "https://example.org", ""):
            with self.assertRaises(ValueError):
                adapter.playback(identifier)
        self.assertEqual(self.calls, [])
        with self.assertRaises(ValueError):
            adapter.search_page("query", 51, 2)
        self.assertIsNone(self.provider({"id": "abc123"}).playback("abc123"))

    def test_gateway_is_opt_in_and_never_routes_external_ids_to_youtube(self):
        primary = SimpleNamespace()
        target = "/v1/external-tracks/"
        self.assertEqual(dispatch(primary, target+"search?q=music")[0], 404)
        search = self.provider([row()])
        status, body = dispatch(primary, target+"search?q=music", external_source=search)
        self.assertEqual(status, 200)
        self.assertEqual(body["results"][0]["id"], "audius:abc123")
        resolver = self.provider(row())
        status, body = dispatch(primary, target+"abc123", external_source=resolver)
        self.assertEqual(status, 200)
        self.assertFalse(body["streamVerified"])
        self.assertEqual(dispatch(primary, target+"abc123?unknown=1", external_source=resolver)[0], 400)
        self.assertEqual(dispatch(primary, target+"../bad", external_source=resolver)[0], 400)
        self.assertEqual(dispatch(primary, target+"abc123", external_source=self.provider(row(is_stream_gated=True)))[0], 404)

if __name__ == "__main__":
    unittest.main()
