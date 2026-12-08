import io
import json
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import urlsplit,parse_qs
from services.ytmusicapi_gateway.lrclib_lyrics import lookup_lyrics
from services.ytmusicapi_gateway.server import dispatch
from services.ytmusicapi_gateway.public_cache import public_metadata_key

class LyricsProviderTests(unittest.TestCase):
    def fixture(self,**overrides):
        row={"trackName":"Original","artistName":"QA","duration":120,
             "syncedLyrics":"[00:01.00] Original test text","plainLyrics":"Original test text",**overrides}
        def get(request,timeout):
            self.assertEqual(urlsplit(request.full_url).hostname,"lrclib.net")
            self.assertEqual(parse_qs(urlsplit(request.full_url).query),{"track_name":["Original"],"artist_name":["QA"],"duration":["120"]})
            self.assertEqual(timeout,5)
            return io.BytesIO(json.dumps(row).encode())
        return get

    def test_exact_signature_retains_source_timing(self):
        result=lookup_lyrics("Original","QA","120",opener=self.fixture())
        self.assertEqual(result,{"source":"LRCLIB","lyrics":"[00:01.00] Original test text","hasTimestamps":True})

    def test_wrong_recording_and_instrumental_are_not_substituted(self):
        for row in ({"duration":125},{"trackName":"Remix"},{"artistName":"Other"},{"instrumental":True}):
            self.assertIsNone(lookup_lyrics("Original","QA","120",opener=self.fixture(**row)))

    def test_plain_text_never_claims_sync(self):
        result=lookup_lyrics("Original","QA","120",opener=self.fixture(syncedLyrics=None))
        self.assertFalse(result["hasTimestamps"])

    def test_validation_and_404(self):
        def absent(request,timeout):
            raise HTTPError(request.full_url,404,"Missing",{},None)
        self.assertIsNone(lookup_lyrics("Original","QA","120",opener=absent))
        with self.assertRaises(ValueError):
            lookup_lyrics("Original","QA","nan",opener=absent)

    def test_gateway_route_and_no_persistent_cache(self):
        path="/v1/lyrics-lookup?title=Original&artist=QA&duration=120"
        with patch("services.ytmusicapi_gateway.server.lookup_lyrics",return_value={"source":"LRCLIB","lyrics":"test"}) as lookup:
            self.assertEqual(dispatch(object(),path)[0],200)
            lookup.assert_called_once_with("Original","QA","120")
            self.assertEqual(dispatch(object(),path+"&other=1")[0],400)
        self.assertIsNone(public_metadata_key(path))
