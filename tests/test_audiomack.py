import json
import unittest

from services.ytmusicapi_gateway.audiomack import AudiomackSource


STREAM = "https://songs.audiomack.com/streaming/tems/free-mind.mp3?Expires=1799999999&Signature=abc"
SEARCH_RESULT = {
    "results": [{
        "id": "12345", "type": "song", "title": "Free Mind",
        "artist": "Tems", "duration": "244", "url_slug": "free-mind",
        "uploader": {"name": "Tems", "url_slug": "tems"},
    }]
}


class Response:
    def __init__(self, body):
        self.body = body

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def read(self, _size=-1):
        return self.body


class AudiomackTests(unittest.TestCase):
    def source(self, search=SEARCH_RESULT, stream=STREAM):
        requests = []

        def opener(request, timeout):
            requests.append((request, timeout))
            self.assertTrue(request.get_header("Authorization").startswith("OAuth "))
            if request.full_url.endswith("/search"):
                return Response(json.dumps(search).encode())
            return Response(json.dumps(stream).encode())

        return AudiomackSource("consumer-key", "consumer-secret", opener=opener), requests

    def test_exact_full_track_match_gets_a_short_lived_provider_stream(self):
        source, requests = self.source()
        result = source.resolve({"title": "Free Mind", "author": "Tems - Topic", "lengthSeconds": "244"})
        self.assertEqual(result["url"], STREAM)
        self.assertEqual(result["mimeType"], "audio/mpeg")
        self.assertEqual(result["credit"], "Audiomack · Tems")
        self.assertEqual(result["sourceUrl"], "https://audiomack.com/tems/song/free-mind")
        self.assertEqual(result["sourceProvider"], "audiomack")
        self.assertEqual([r[0].method for r in requests], ["GET", "POST"])
        self.assertIn("hq=true", requests[1][0].data.decode())
        self.assertEqual(requests[0][1], 3.5)

    def test_different_artist_title_version_or_duration_is_never_substituted(self):
        for details in (
            {"title": "Free Mind", "author": "Other Artist", "lengthSeconds": "244"},
            {"title": "Free Mind Remix", "author": "Tems", "lengthSeconds": "244"},
            {"title": "Free Mind", "author": "Tems", "lengthSeconds": "400"},
        ):
            with self.subTest(details=details):
                result_search = SEARCH_RESULT
                if details["author"] == "Other Artist":
                    result_search = {"results": [{**SEARCH_RESULT["results"][0], "artist": "Tems"}]}
                source, requests = self.source(search=result_search)
                source.resolve(details)
                self.assertEqual(len(requests), 1)

    def test_rejects_non_audiomack_or_non_streaming_urls(self):
        source, _ = self.source(stream="https://evil.example/file.mp3?sig=x")
        self.assertIsNone(source.resolve({"title": "Free Mind", "author": "Tems", "lengthSeconds": 244}))

    def test_credentials_must_be_present_as_a_pair(self):
        self.assertIsNone(AudiomackSource.from_environment({}))
        with self.assertRaises(ValueError):
            AudiomackSource.from_environment({"BREEZZE_AUDIOMACK_CONSUMER_KEY": "key"})


if __name__ == "__main__":
    unittest.main()
