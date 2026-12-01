"""Independent open-licensed discovery and direct playback without a YT ID."""
import unittest
from types import SimpleNamespace
from urllib.parse import parse_qs, urlsplit
from services.ytmusicapi_gateway.open_audio import InternetArchiveAudioSource
from services.ytmusicapi_gateway.server import dispatch

LICENSE = "https://creativecommons.org/licenses/by/4.0/"
ID = "artist-demo-live"
META = {
    "metadata": {"mediatype": "audio", "title": "Demo Live",
                 "creator": "Artist", "licenseurl": LICENSE},
    "files": [{"name": "notes.txt", "size": "1000"},
              {"name": "Artist - Demo Live.mp3", "size": "456789",
               "source": "original"}],
}
SEARCH = {"response": {"docs": [
    {"identifier": ID, "title": "Demo Live",
     "creator": "Artist", "licenseurl": LICENSE},
    {"identifier": "unlicensed", "title": "Unlicensed",
     "creator": "Artist", "licenseurl": "https://example.com/copyright"},
    {"identifier": "../bad", "title": "Bad",
     "creator": "Artist", "licenseurl": LICENSE},
]}}

class OpenCatalogTests(unittest.TestCase):
    def setUp(self):
        self.adapter = InternetArchiveAudioSource()
        self.calls = []
        self.metadata = META
        def fake_json(url):
            self.calls.append(url)
            if "/advancedsearch.php" in url:
                return SEARCH
            if "/metadata/" in url:
                return self.metadata
            raise AssertionError("unexpected URL")
        self.adapter._json = fake_json
        self.source = SimpleNamespace(audio_fallback=self.adapter)

    def test_search_uses_independent_archive_ids_and_license_filter(self):
        status, result = dispatch(self.source, "/v1/open-tracks/search?q=Demo%20Live")
        self.assertEqual(status, 200)
        self.assertEqual([x["id"] for x in result], ["archive:" + ID])
        self.assertEqual(result[0]["source"], "internet_archive")
        query = parse_qs(urlsplit(self.calls[0]).query)
        self.assertIn("mediatype:audio", query["q"][0])
        self.assertEqual(query["fl[]"], ["identifier", "title", "creator", "licenseurl"])

    def test_playback_is_a_validated_archive_mp3_and_not_a_youtube_embed(self):
        status, result = dispatch(self.source, "/v1/open-tracks/" + ID)
        self.assertEqual(status, 200)
        self.assertEqual(result["videoId"], "archive:" + ID)
        self.assertEqual(result["mode"], "publisher_audio")
        self.assertEqual(result["streamVerified"], False)
        audio = result["publisherAudio"]
        self.assertEqual(audio["mimeType"], "audio/mpeg")
        self.assertEqual(audio["licenseUrl"], LICENSE.rstrip("/"))
        self.assertIn("archive.org/download/", audio["url"])
        self.assertNotIn("youtube.com", audio["url"])

    def test_deny_unlicensed_private_and_invalid_item(self):
        self.metadata = {**META, "metadata": {**META["metadata"],
                                             "licenseurl": "https://example.com/license"}}
        status, _ = dispatch(self.source, "/v1/open-tracks/" + ID)
        self.assertEqual(status, 404)
        self.metadata = {**META, "files": [{**META["files"][1], "private": "true"}]}
        status, _ = dispatch(self.source, "/v1/open-tracks/" + ID)
        self.assertEqual(status, 404)
        for path in ("/v1/open-tracks/../bad", "/v1/open-tracks/.",
                     "/v1/open-tracks/" + ID + "?guest=1",
                     "/v1/open-tracks/search?q=x&q=y",
                     "/v1/open-tracks/search?q=%ZZ"):
            status, _ = dispatch(self.source, path)
            self.assertEqual(status, 400, path)

    def test_user_queries_are_quoted_not_injected_into_archive_lucene(self):
        status, result = dispatch(self.source,
                                  "/v1/open-tracks/search?q=%22%20OR%20%2A%3A%2A")
        self.assertEqual(status, 200)
        self.assertEqual(len(result), 1)
        query = parse_qs(urlsplit(self.calls[0]).query)["q"][0]
        self.assertIn(r'\"', query)
        self.assertNotIn(' OR *:*', query)

if __name__ == "__main__":
    unittest.main()
