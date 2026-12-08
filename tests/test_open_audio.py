import json
import unittest

from services.ytmusicapi_gateway.open_audio import InternetArchiveAudioSource


SEARCH = {"response":{"docs":[{"identifier":"open-song-123", "title":"Free Mind",
                                  "creator":"Tems"}]}}
ITEM = {"metadata":{"title":"Free Mind", "creator":"Tems", "length":"244",
                    "licenseurl":"https://creativecommons.org/licenses/by/4.0/"},
        "files":[{"name":"Free Mind.mp3", "format":"VBR MP3", "size":"5000000"}]}


class Response:
    def __init__(self, body): self.body = body
    def __enter__(self): return self
    def __exit__(self, *_args): return False
    def read(self, _size=-1): return self.body


class InternetArchiveAudioTests(unittest.TestCase):
    def source(self, item=ITEM):
        requests=[]
        def opener(request, timeout):
            requests.append((request, timeout))
            self.assertIsNone(request.get_header("Authorization"))
            self.assertTrue(request.full_url.startswith("https://archive.org/"))
            data = SEARCH if "advancedsearch.php" in request.full_url else item
            return Response(json.dumps(data).encode())
        return InternetArchiveAudioSource(opener=opener), requests

    def test_exact_openly_licensed_track_resolves_without_credentials(self):
        source, requests=self.source()
        result=source.resolve({"title":"Free Mind", "author":"Tems - Topic", "lengthSeconds":"244"})
        self.assertEqual(result["url"], "https://archive.org/download/open-song-123/Free%20Mind.mp3")
        self.assertEqual(result["mimeType"], "audio/mpeg")
        self.assertEqual(result["sourceUrl"], "https://archive.org/details/open-song-123")
        self.assertEqual(result["sourceProvider"], "internet_archive")
        self.assertEqual(result["licenseUrl"], "https://creativecommons.org/licenses/by/4.0")
        self.assertEqual(len(requests), 2)

    def test_rejects_nonmatching_title_creator_duration_and_restrictive_license(self):
        variants=(
            {**ITEM, "metadata":{**ITEM["metadata"], "title":"Free Mind Remix"}},
            {**ITEM, "metadata":{**ITEM["metadata"], "creator":"Other Artist"}},
            {**ITEM, "metadata":{**ITEM["metadata"], "length":"400"}},
            {**ITEM, "metadata":{**ITEM["metadata"], "licenseurl":"https://creativecommons.org/licenses/by-nc/4.0/"}},
        )
        for item in variants:
            with self.subTest(item=item):
                source,_=self.source(item)
                self.assertIsNone(source.resolve({"title":"Free Mind", "author":"Tems", "lengthSeconds":244}))

    def test_rejects_private_or_non_audio_files(self):
        item={**ITEM, "files":[{"name":"secret.mp3", "format":"MP3", "private":"true", "size":"500000"}]}
        source,_=self.source(item)
        self.assertIsNone(source.resolve({"title":"Free Mind", "author":"Tems", "lengthSeconds":244}))


    def test_supplied_isrc_must_match_exactly(self):
        request = {"title":"Free Mind", "author":"Tems", "lengthSeconds":244,
                   "isrc":"US-AAA-21-12345"}
        for code in (None, "USAAA2112346", ["USAAA2112345", "USAAA2112346"]):
            item = {**ITEM, "metadata": {**ITEM["metadata"], "isrc":code}}
            source, _ = self.source(item)
            self.assertIsNone(source.resolve(request))
        item = {**ITEM, "metadata": {**ITEM["metadata"], "isrc":"USAAA2112345"}}
        source, _ = self.source(item)
        self.assertEqual(source.resolve(request)["recordingMatch"], "isrc")
        self.assertIsNone(source.resolve({**request, "isrc":"invalid"}))

    def test_unicode_identity_does_not_collapse_distinct_non_latin_titles(self):
        from services.ytmusicapi_gateway.open_audio import _title, _norm
        self.assertNotEqual(_title("夜空"), _title("海辺"))
        self.assertNotEqual(_norm("山田"), _norm("田中"))
        self.assertEqual(_norm("Beyoncé"), _norm("Beyonce"))


    def test_malformed_numeric_metadata_and_traversal_do_not_crash_or_route(self):
        from services.ytmusicapi_gateway.open_audio import _duration, _safe_identifier
        for value in (float("inf"),float("nan"),10**400,"9"*400,"0.1","1:99","0:00",True):
            with self.subTest(value=value):
                self.assertIsNone(_duration(value))
        self.assertEqual(_duration("4:04"),244)
        self.assertEqual(_duration("5000000"),5000000)
        for identifier in ("..",".","../track","a..b","_file"):
            self.assertIsNone(_safe_identifier(identifier))


if __name__ == "__main__":
    unittest.main()
