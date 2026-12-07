import unittest
from datetime import datetime, timezone, timedelta
from services.ytmusicapi_gateway.recording_audio import RecordingGrant
from services.ytmusicapi_gateway.server import publisher_playback


class SourceExpiryTests(unittest.TestCase):
    def test_expired_master_is_removed_and_live_mirror_keeps_its_own_deadline(self):
        now = datetime.now(timezone.utc)
        future = now + timedelta(minutes=2)
        mirror = RecordingGrant("https://mirror.example/song.mp3", "audio/mpeg", "Mirror",
                                "https://mirror.example/work", "https://mirror.example/rights", future)
        expired = RecordingGrant("https://label.example/song.mp3", "audio/mpeg", "Label",
                                 "https://label.example/work", "https://label.example/rights",
                                 now - timedelta(seconds=1), (mirror,))
        self.assertIsNone(expired.descriptor())
        response = publisher_playback({"abcdefghijk": expired}, "abcdefghijk")
        self.assertEqual(response["publisherAudio"]["url"], mirror.audio_url)
        self.assertEqual(response["publisherAudio"]["expiresAt"], int(future.timestamp() * 1000))
        self.assertFalse(response["streamVerified"])
        self.assertNotIn("publisherAudioOptions", response)

    def test_no_expiry_is_not_invented(self):
        grant = RecordingGrant("https://label.example/song.mp3", "audio/mpeg", "Label",
                               "https://label.example/work", "https://label.example/rights", None)
        self.assertNotIn("expiresAt", grant.descriptor())
