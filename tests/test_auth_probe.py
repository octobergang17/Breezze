"""Safe authenticated YTMusic format diagnostics (no cookies or media URLs logged)."""
import contextlib
import io
import unittest
from unittest.mock import patch

from services.ytmusicapi_gateway.auth_probe import (
    probe, safe_format_counts, select_song_id,
)


class SongSelectionTests(unittest.TestCase):
    def test_selects_song_from_search(self):
        class FakeClient:
            def search(self, query, filter=None, limit=None):
                self.last = (query, filter, limit)
                return [{"videoId": "x" * 11, "title": "Example"}]
        c = FakeClient()
        self.assertEqual(select_song_id(c, "Example"), "x" * 11)
        self.assertEqual(c.last, ("Example", "songs", 5))

    def test_ignores_invalid_ids(self):
        class FakeClient:
            def search(self, query, **kwargs):
                return [{"videoId": "bad"}, {"videoId": "y" * 11}]
        self.assertEqual(select_song_id(FakeClient(), "Song"), "y" * 11)

    def test_query_must_be_short(self):
        self.assertIsNone(select_song_id(object(), "x" * 121))


class ProbeDiagnosticsTests(unittest.TestCase):
    def test_format_counts_distinguish_missing_streaming_data(self):
        x = safe_format_counts({"playabilityStatus": {"status": "OK"}})
        self.assertEqual(x["direct_audio"], 0)
        self.assertFalse(x["streaming_data_present"])

    def test_format_counts_do_not_echo_protected_urls(self):
        x = safe_format_counts({
            "streamingData": {
                "adaptiveFormats": [
                    {"mimeType": "audio/mp4", "signatureCipher": "secret"},
                    {"mimeType": "audio/mp4", "url": "https://example.invalid/audio-secret"},
                ],
                "formats": [{"mimeType": "video/mp4", "url": "https://example.invalid/video-secret"}],
            }
        })
        self.assertEqual(x["adaptive_format_entries"], 2)
        self.assertEqual(x["audio_format_entries"], 2)
        self.assertEqual(x["video_format_entries"], 1)
        self.assertEqual(x["ciphered_entries"], 1)
        self.assertEqual(x["missing_url_and_cipher_entries"], 0)
        self.assertEqual(x["direct_audio"], 1)
        self.assertEqual(x["direct_video"], 1)

    def test_format_counts_distinguish_missing_urls_and_ciphers(self):
        x = safe_format_counts({
            "streamingData": {
                "adaptiveFormats": [
                    {"mimeType": "audio/webm", "signatureCipher": "SECRET_SIGNATURE"},
                    {"mimeType": "video/webm", "cipher": "SECRET_CIPHER"},
                    {"mimeType": "audio/mp4", "bitrate": 12345},
                    {"mimeType": "audio/mp4", "url": "https://stream.invalid/SECRET_URL"},
                ],
                "formats": [{"mimeType": "video/mp4", "bitrate": 2345}],
            }
        })
        self.assertEqual(x["audio_format_entries"], 3)
        self.assertEqual(x["video_format_entries"], 2)
        self.assertEqual(x["ciphered_entries"], 2)
        self.assertEqual(x["missing_url_and_cipher_entries"], 2)
        self.assertEqual(x["direct_audio"], 1)
        self.assertEqual(x["direct_video"], 0)

    def test_probe_search_flow_does_not_print_urls_or_cookie_tokens(self):
        class FakeClient:
            def search(self, query, **kwargs):
                return [{"videoId": "z" * 11}]
            def get_song(self, video):
                return {
                    "playabilityStatus": {"status": "OK"},
                    "streamingData": {
                        "adaptiveFormats": [
                            {"mimeType": "audio/mp4", "url": "https://secret.invalid/SECRET_VALUE"}
                        ]
                    }
                }
        stream = io.StringIO()
        with patch("services.ytmusicapi_gateway.auth_probe.make_ytmusic_client",
                   return_value=FakeClient()), contextlib.redirect_stdout(stream):
            self.assertEqual(probe(query="Adele Hello"), 0)
        output = stream.getvalue()
        self.assertIn("Song selected from ytmusicapi search.", output)
        self.assertIn("Direct audio URL descriptors: 1", output)
        self.assertIn("Signature-cipher format entries: 0", output)
        self.assertNotIn("SECRET_VALUE", output)
        self.assertNotIn("z" * 11, output)


if __name__ == "__main__":
    unittest.main()
