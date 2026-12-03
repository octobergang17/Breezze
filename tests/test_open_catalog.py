"""Independent public Archive discovery and licensed full-file descriptors."""
import unittest
from types import SimpleNamespace
from urllib.parse import parse_qs, urlsplit
from services.ytmusicapi_gateway.open_audio import InternetArchiveAudioSource
from services.ytmusicapi_gateway.server import dispatch

LICENSE = "https://creativecommons.org/licenses/by/4.0/"
IDENTIFIER = "artist-demo-live"
ORIGINAL = {
    "metadata": {"mediatype": "audio", "title": "Demo Live",
                 "creator": "Artist", "licenseurl": LICENSE},
    "files": [{"name": "notes.txt", "size": "1000"},
              {"name": "Artist - Demo Live.mp3", "size": "456789",
               "source": "original"}],
}
SEARCH = {"response": {"docs": [
    {"identifier": IDENTIFIER, "title": "Demo Live",
     "creator": "Artist", "licenseurl": LICENSE},
    {"identifier": "unlicensed", "title": "Unlicensed",
     "creator": "Artist", "licenseurl": "https://example.com/copyright"},
    {"identifier": "../bad", "title": "Bad", "creator": "Artist", "licenseurl": LICENSE},
]}}

class OpenCatalogTests(unittest.TestCase):
    def setUp(self):
        self.adapter = InternetArchiveAudioSource()
        self.calls = []
        self.metadata = ORIGINAL
        def fake_json(url):
            self.calls.append(url)
            if "/advancedsearch.php" in url:
                return SEARCH
            if "/metadata/" in url:
                return self.metadata
            raise AssertionError("unexpected URL")
        self.adapter._json = fake_json
        self.source = SimpleNamespace(audio_fallback=self.adapter)

    def test_search_has_archive_ids_and_licensed_results(self):
        status, result = dispatch(self.source, "/v1/open-tracks/search?q=Demo%20Live")
        self.assertEqual(status, 200)
        self.assertEqual([item["id"] for item in result], ["archive:" + IDENTIFIER])
        self.assertEqual(result[0]["source"], "internet_archive")
        search = parse_qs(urlsplit(self.calls[0]).query)
        self.assertIn("mediatype:audio", search["q"][0])
        self.assertEqual(search["fl[]"], ["identifier","title","creator","licenseurl"])

    def test_public_domain_filter_searches_and_checks_returned_rights(self):
        pd = {**SEARCH["response"]["docs"][0], "identifier": "public-recording",
              "licenseurl": "http://creativecommons.org/publicdomain/zero/1.0/"}
        self.adapter._json = lambda url: (self.calls.append(url) or
            {"response": {"docs": [*SEARCH["response"]["docs"], pd]}})
        status, result = dispatch(self.source, "/v1/open-tracks/search?q=Demo&rights=public-domain")
        self.assertEqual(status, 200)
        self.assertEqual([item["id"] for item in result], ["archive:public-recording"])
        query = parse_qs(urlsplit(self.calls[0]).query)["q"][0]
        self.assertIn("/publicdomain/mark/", query)
        self.assertNotIn("/licenses/by/", query)
        self.assertEqual(dispatch(self.source, "/v1/open-tracks/search?q=Demo&rights=other")[0], 400)

    def test_archive_audio_resolves_by_own_id_no_youtube_login(self):
        status, playback = dispatch(self.source, "/v1/open-tracks/" + IDENTIFIER)
        self.assertEqual(status, 200)
        self.assertEqual(playback["videoId"], "archive:" + IDENTIFIER)
        self.assertEqual(playback["mode"], "publisher_audio")
        self.assertEqual(playback["recording"], {"title":"Demo Live","artist":"Artist"})
        self.assertFalse(playback["streamVerified"])
        stream = playback["publisherAudio"]
        self.assertEqual(stream["mimeType"], "audio/mpeg")
        self.assertEqual(stream["licenseUrl"], LICENSE.rstrip("/"))
        self.assertIn("archive.org/download/", stream["url"])
        self.assertNotIn("youtube.com", stream["url"])

    def test_video_requires_explicit_mode_open_license_and_public_video_file(self):
        path = "/v1/open-tracks/" + IDENTIFIER
        self.metadata = {"metadata": {**ORIGINAL["metadata"], "mediatype":"movies"},
                         "files":[{"name":"clip.mp4","size":"200000"}]}
        self.assertEqual(dispatch(self.source, path)[0], 404)
        status, playback = dispatch(self.source, path + "?kind=video")
        self.assertEqual(status, 200)
        self.assertEqual(playback["mode"], "publisher_video")
        self.assertEqual(playback["publisherVideo"]["mimeType"], "video/mp4")
        self.assertTrue(playback["publisherVideo"]["url"].endswith("/clip.mp4"))
        self.assertNotIn("publisherAudio", playback)
        self.metadata["files"][0]["private"] = True
        self.assertEqual(dispatch(self.source, path + "?kind=video")[0], 404)
        self.metadata["files"][0]["private"] = False
        self.metadata["metadata"]["licenseurl"] = "https://example.com/rights-reserved"
        self.assertEqual(dispatch(self.source, path + "?kind=video")[0], 404)

    def test_deny_unlicensed_private_and_invalid_paths(self):
        self.metadata = {**ORIGINAL, "metadata": {**ORIGINAL["metadata"],
                                                 "licenseurl": "https://example.com/license"}}
        status, _ = dispatch(self.source, "/v1/open-tracks/" + IDENTIFIER)
        self.assertEqual(status,404)
        self.metadata = {**ORIGINAL, "files": [{**ORIGINAL["files"][1], "private": True}]}
        status, _ = dispatch(self.source, "/v1/open-tracks/" + IDENTIFIER)
        self.assertEqual(status,404)
        for path in ("/v1/open-tracks/../bad", "/v1/open-tracks/.",
                     "/v1/open-tracks/" + IDENTIFIER + "?guest=1",
                     "/v1/open-tracks/search?q=x&q=y",
                     "/v1/open-tracks/search?q=%ZZ"):
            status, _ = dispatch(self.source, path)
            self.assertEqual(status,400,path)

    def test_archive_failure_does_not_look_like_zero_results(self):
        self.adapter._json = lambda url: None
        status, _ = dispatch(self.source, "/v1/open-tracks/search?q=Jazz")
        self.assertGreaterEqual(status, 500)

    def test_search_escapes_query_operators(self):
        status, _ = dispatch(self.source, "/v1/open-tracks/search?q=%22%20OR%20%2A%3A%2A")
        self.assertEqual(status,200)
        search = parse_qs(urlsplit(self.calls[0]).query)["q"][0]
        self.assertIn(r'\"',search)
        self.assertNotIn(" OR *:*",search)

if __name__ == "__main__":
    unittest.main()
