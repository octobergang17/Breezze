import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

from services.ytmusicapi_gateway.core import normalize_playback
from services.ytmusicapi_gateway.recording_audio import load_recording_grants
from services.ytmusicapi_gateway.server import dispatch


ID = "abcdefghijk"
OTHER = "ABCDEFGHIJK"
ENTRY = {
    "videoIds": [ID, OTHER], "scope": "worldwide-full-stream",
    "url": "https://media.example.org/full.mp3", "mimeType": "audio/mpeg",
    "credit": "Composer", "sourceUrl": "https://label.example.org/releases?id=123",
    "licenseUrl": "https://label.example.org/license",
}


def load(rows):
    with tempfile.TemporaryDirectory() as root:
        path = Path(root) / "rights.json"
        path.write_text(json.dumps(rows))
        return load_recording_grants(str(path))


class CatalogAudioTests(unittest.TestCase):
    def test_catalog_embed_is_never_reported_as_breezze_song_audio(self):
        data = normalize_playback(ID, {
            "videoDetails": {"videoId": ID, "musicVideoType": "MUSIC_VIDEO_TYPE_ATV"},
            "playabilityStatus": {"status": "OK", "playableInEmbed": True},
        })
        self.assertNotIn("albumRecordingEmbed", data)
        self.assertFalse(data["streamVerified"])

    def test_plain_progressive_audio_and_drm_formats_are_distinguished(self):
        media = {"mimeType": "audio/mp4", "url": "https://r.googlevideo.com/format"}
        response = normalize_playback(ID, {
            "playabilityStatus": {"status": "OK"},
            "streamingData": {"formats": [media], "adaptiveFormats": [
                {**media, "drmFamilies": ["WIDEVINE"]}, {**media, "drmTrackType": "DRM_TRACK_TYPE_VALID"},
            ]},
        }, direct_audio=True)
        self.assertEqual(len(response["audioOptions"]), 1)
        self.assertFalse(response["streamVerified"])

    def test_grants_require_full_rights_exact_ids_and_independent_publisher_urls(self):
        grants = load([ENTRY])
        self.assertEqual(set(grants), {ID, OTHER})
        self.assertEqual(grants[ID].descriptor()["credit"], "Composer")
        signed = "https://media.example.org/full.mp3?Expires=123&Signature=example"
        self.assertEqual(load([{**ENTRY, "url": signed}])[ID].descriptor()["url"], signed)
        for changes in (
            {"scope": "preview"}, {"videoIds": [ID, ID]}, {"videoIds": ["invalid"]},
            {"url": "file:///song"}, {"url": "https://user:secret@media.example.org/x"},
            {"url": "https://r.googlevideo.com/file"}, {"url": "https://localhost/track"},
            {"credit": " "}, {"licenseUrl": "http://example.org"},
            {"expiresAt": "2029-12-01T00:00:00"},
        ):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                load([{**ENTRY, **changes}])
        with self.assertRaises(ValueError):
            load([ENTRY, ENTRY])
        self.assertIsNone(load([{**ENTRY, "expiresAt": "2000-01-01T00:00:00Z"}])[ID].descriptor())

    def test_matched_grant_survives_upstream_outage_and_does_not_leak_to_guest_or_other_tracks(self):
        source = Mock(direct_audio=True)
        source.playback.side_effect = TimeoutError()
        source.guest_playback.return_value = {"mode": "embedded_video_attempt"}
        grants = load([ENTRY])
        status, result = dispatch(source, "/v1/playback/" + ID, recording_grants=grants)
        self.assertEqual(status, 200)
        self.assertEqual(result["publisherAudio"]["url"], ENTRY["url"])
        source.playback.assert_not_called()
        self.assertEqual(dispatch(source, "/v1/playback/" + ID + "?catalog=1", recording_grants=grants)[0], 504)
        self.assertEqual(dispatch(source, "/v1/playback/" + ID + "?catalog=1&guest=1", recording_grants=grants)[0], 400)
        self.assertFalse(result["streamVerified"])
        self.assertNotIn("publisherAudio", dispatch(source, "/v1/playback/" + ID + "?guest=1",
                                                   recording_grants=grants)[1])
        self.assertEqual(dispatch(source, "/v1/playback/XXXXXXXXXXX", recording_grants=grants)[0], 504)

    def test_same_recording_sources_are_ordered_and_independent_of_youtube(self):
        alternate = {**ENTRY, "url": "https://mirror.example.org/full.ogg",
                     "mimeType": "audio/ogg", "credit": "Composer · independent mirror"}
        del alternate["videoIds"]
        expired = {**alternate, "url": "https://expired.example.org/full.ogg",
                   "expiresAt": "2000-01-01T00:00:00Z"}
        grants = load([{**ENTRY, "alternates": [expired, alternate]}])
        source = Mock(direct_audio=True)
        source.playback.side_effect = TimeoutError()
        for key in (ID, OTHER):
            status, result = dispatch(source, f"/v1/playback/{key}", recording_grants=grants)
            self.assertEqual(status, 200)
            self.assertEqual(result["videoId"], key)
            self.assertEqual(result["publisherAudio"]["url"], ENTRY["url"])
            self.assertEqual([row["url"] for row in result["publisherAudioOptions"]], [alternate["url"]])
            self.assertFalse(result["streamVerified"])
        source.playback.assert_not_called()
        grants = load([{**ENTRY, "expiresAt": expired["expiresAt"], "alternates": [alternate]}])
        _, result = dispatch(source, f"/v1/playback/{ID}", recording_grants=grants)
        self.assertEqual(result["publisherAudio"]["url"], alternate["url"])
        self.assertNotIn("publisherAudioOptions", result)

    def test_alternates_must_have_their_own_full_rights_and_be_unique_and_bounded(self):
        alternate = {k: v for k, v in ENTRY.items() if k != "videoIds"}
        alternate["url"] = "https://mirror.example.org/full.mp3"
        for candidates in (
            None, [alternate] * 4, [alternate, alternate],
            [{**alternate, "scope": "preview"}], [{**alternate, "licenseUrl": None}],
            [{**alternate, "url": ENTRY["url"]}], [{**alternate, "videoIds": [OTHER]}],
            [{**alternate, "alternates": []}],
        ):
            with self.subTest(candidates=candidates), self.assertRaises(ValueError):
                load([{**ENTRY, "alternates": candidates}])
