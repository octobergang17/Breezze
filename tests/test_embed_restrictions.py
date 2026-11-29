"""Playback normalization must preserve provider restrictions and explicit URL limits."""
import unittest

from services.ytmusicapi_gateway.core import normalize_playback


VIDEO = "dQw4w9WgXcQ"


class EmbedRestrictionsTests(unittest.TestCase):
    def test_cipher_only_formats_are_not_treated_as_direct_audio(self):
        result = normalize_playback(VIDEO, {
            "playabilityStatus": {"status": "OK"},
            "streamingData": {
                "adaptiveFormats": [
                    {"mimeType": "audio/mp4", "signatureCipher": "not-a-direct-url"},
                    {"mimeType": "video/webm", "signatureCipher": "not-a-direct-url"},
                ],
                "formats": [{"mimeType": "video/mp4", "signatureCipher": "not-a-direct-url"}],
            },
        }, direct_audio=True)
        self.assertEqual(result["mode"], "embedded_video")
        self.assertEqual(result["status"], "OK")
        self.assertFalse(result["directAudioAvailable"])
        self.assertFalse(result["directVideoAvailable"])
        self.assertFalse(result["streamVerified"])

    def test_owner_embed_restriction_never_becomes_guest_or_direct(self):
        result = normalize_playback(VIDEO, {
            "playabilityStatus": {"status": "OK", "playableInEmbed": False},
            "streamingData": {
                "adaptiveFormats": [
                    {"mimeType": "audio/mp4", "url": "https://r.googlevideo.com/media"}
                ],
            },
        }, direct_audio=True)
        self.assertEqual(result["mode"], "unavailable")
        self.assertEqual(result["status"], "EMBED_RESTRICTED")
        self.assertNotIn("audio", result)

    def test_login_required_may_only_attempt_embed_if_not_forbidden(self):
        allowed = normalize_playback(VIDEO, {
            "playabilityStatus": {"status": "LOGIN_REQUIRED"},
        }, direct_audio=True)
        self.assertEqual(allowed["mode"], "embedded_video_attempt")
        self.assertFalse(allowed["streamVerified"])

        denied = normalize_playback(VIDEO, {
            "playabilityStatus": {"status": "LOGIN_REQUIRED", "playableInEmbed": False},
        }, direct_audio=True)
        self.assertEqual(denied["mode"], "unavailable")
        self.assertNotIn("embedUrl", denied)


if __name__ == "__main__":
    unittest.main()
