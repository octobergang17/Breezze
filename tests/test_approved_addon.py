import io
import json
import unittest
from urllib.parse import urlsplit
from services.ytmusicapi_gateway.approved_addon import ApprovedAddon
from services.ytmusicapi_gateway.server import dispatch

CONFIG = {"id":"fixture","scope":"worldwide-full-stream","baseUrl":"https://catalog.example",
          "credit":"Fixture publisher","sourceUrl":"https://catalog.example/music",
          "licenseUrl":"https://catalog.example/rights","mediaHosts":["media.example"]}

class ApprovedAddonTests(unittest.TestCase):
    def setup_source(self):
        calls=[]
        manifest={"id":"fixture","resources":["search","stream"],"bitchordAuth":False}
        track={"id":"catalog:42","title":"Original tone","artist":"QA","duration":5,
               "streamURL":"https://untrusted.example/track"}
        stream={"url":"https://media.example/tone.wav","mimeType":"audio/wav","encrypted":False}
        def fetch(request,timeout):
            path=urlsplit(request.full_url).path
            calls.append(path)
            data=manifest if path=="/manifest.json" else {"tracks":[track,track]} if path=="/search" else stream
            return io.BytesIO(json.dumps(data).encode())
        return ApprovedAddon(CONFIG,opener=fetch), calls, manifest, stream

    def test_search_and_exact_stream_via_active_gateway(self):
        addon,calls,_,_=self.setup_source()
        status,page=dispatch(object(),"/v1/external-tracks/search?q=Original&page=1&pageSize=12",external_source=addon)
        self.assertEqual(status,200)
        self.assertEqual(len(page["results"]),1)
        track=page["results"][0]
        self.assertEqual(track["id"],"addon:fixture:catalog:42")
        self.assertNotIn("streamURL",track)
        status,stream=dispatch(object(),"/v1/external-tracks/"+track["id"],external_source=addon)
        self.assertEqual(status,200)
        self.assertEqual(stream["videoId"],track["id"])
        self.assertEqual(stream["publisherAudio"]["url"],"https://media.example/tone.wav")
        self.assertFalse(stream["streamVerified"])
        self.assertEqual(calls,["/manifest.json","/search","/stream/catalog%3A42"])

    def test_encrypted_and_unapproved_hosts_and_other_identities_fail_closed(self):
        addon,calls,_,stream=self.setup_source()
        ident="addon:fixture:catalog:42"
        stream["encrypted"]="widevine"
        self.assertIsNone(addon.playback(ident))
        stream["encrypted"]=False
        stream["url"]="https://untrusted.example/tone.wav"
        self.assertIsNone(addon.playback(ident))
        self.assertIsNone(addon.playback("addon:other:catalog:42"))
        with self.assertRaises(ValueError):
            addon.playback("addon:fixture:../secrets")
        self.assertNotIn("/stream/../secrets",calls)

    def test_auth_required_manifest_is_not_bypassed(self):
        addon,calls,manifest,_=self.setup_source()
        manifest["bitchordAuth"]=True
        with self.assertRaises(RuntimeError):
            addon.search_page("song",1,12)
        self.assertEqual(calls,["/manifest.json"])

    def test_declared_quality_and_artwork_are_preserved_safely(self):
        addon, calls, manifest, stream = self.setup_source()
        manifest["settings"] = [{"key":"quality","options":[{"value":"LOW"},{"value":"LOSSLESS"}],"default":"LOW"}]
        addon.preferred_quality = "lossless"
        original = addon.opener
        queries = []
        from urllib.parse import parse_qs
        def fetch(request, timeout):
            parsed = urlsplit(request.full_url)
            queries.append(parse_qs(parsed.query))
            answer = json.load(original(request, timeout))
            if parsed.path == "/search":
                answer["tracks"][0]["artworkURL"] = "https://unapproved.example/image.jpg"
                answer["tracks"][0]["albumArtworkURL"] = "https://media.example/cover.jpg"
                answer["tracks"].append({"id":"immersive","title":"Wrong mix","artist":"QA","audioModes":["DOLBY_ATMOS"]})
            return io.BytesIO(json.dumps(answer).encode())
        addon.opener = fetch
        page = addon.search_page("tone",1,12)
        self.assertEqual(len(page["results"]),1)
        self.assertEqual(page["results"][0]["artwork"],"https://media.example/cover.jpg")
        addon.playback("addon:fixture:catalog:42")
        self.assertEqual([q.get("quality") for q in queries[1:]],[["LOSSLESS"],["LOSSLESS"]])
        self.assertEqual([q.get("atmos") for q in queries[1:]],[["off"],["off"]])

    def test_stream_codec_aliases_and_mix_rejection(self):
        addon, _, _, stream = self.setup_source()
        identifier = "addon:fixture:catalog:42"
        stream.pop("mimeType")
        for codec, expected in (("he-aac", "audio/mp4"), ("vorbis", "audio/ogg"),
                                ("flac", "audio/flac"), ("mp4", "audio/mp4")):
            with self.subTest(codec=codec):
                stream["codec"] = codec
                self.assertEqual(addon.playback(identifier)["publisherAudio"]["mimeType"], expected)
        stream["codec"] = "eac3_joc"
        stream["mimeType"] = "audio/mp4"
        self.assertIsNone(addon.playback(identifier))
        stream["codec"] = "aac"
        stream["audioModes"] = ["DOLBY_ATMOS"]
        self.assertIsNone(addon.playback(identifier))
        stream.pop("audioModes")
        stream["manifest"] = "hls"
        self.assertIsNone(addon.playback(identifier))
        stream.pop("manifest")
        stream.pop("mimeType")
        stream["codec"] = "unknown"
        self.assertIsNone(addon.playback(identifier))

    def test_progressive_descriptor_cannot_mask_manifest_or_immersive_flag(self):
        addon, _, _, stream = self.setup_source()
        identifier = "addon:fixture:catalog:42"
        for value in ("hls", "M3U8", "dash", "application/dash+xml"):
            with self.subTest(format=value):
                stream["format"] = value
                self.assertIsNone(addon.playback(identifier))
        stream.pop("format")
        stream["atmos"] = True
        self.assertIsNone(addon.playback(identifier))
        stream["atmos"] = False
        self.assertIsNotNone(addon.playback(identifier))

    def test_stream_expiry_and_bitrate_metadata(self):
        from unittest.mock import patch
        addon, _, _, stream = self.setup_source()
        identifier = "addon:fixture:catalog:42"
        with patch("services.ytmusicapi_gateway.approved_addon.time", return_value=1000):
            stream["expiresAt"] = 1005000
            stream["bitrate"] = 320
            result = addon.playback(identifier)["publisherAudio"]
            self.assertEqual(result["expiresAt"], 1005000)
            self.assertEqual(result["bitrate"], 320000)
            stream["bitrateBps"] = 128000
            self.assertEqual(addon.playback(identifier)["publisherAudio"]["bitrate"], 128000)
            stream["bitrateBps"] = True
            self.assertNotIn("bitrate", addon.playback(identifier)["publisherAudio"])
            for invalid in (1000000, 999999, "1005000", True, None):
                with self.subTest(expiresAt=invalid):
                    stream["expiresAt"] = invalid
                    self.assertIsNone(addon.playback(identifier))

    def test_registry_paginates_real_adapter_normalized_window(self):
        from services.ytmusicapi_gateway.addon_registry import AddonRegistry
        addon,calls,_,_=self.setup_source()
        original=addon.opener
        def fetch(request,timeout):
            if urlsplit(request.full_url).path == "/search":
                calls.append("/search")
                rows=[{"id":str(i),"title":"Tone "+str(i),"artist":"QA"} for i in range(60)]
                return io.BytesIO(json.dumps({"tracks":rows+rows}).encode())
            return original(request,timeout)
        addon.opener=fetch
        registry=AddonRegistry(CONFIG,factory=lambda config:addon)
        first=registry.search_page("tone",1,24)
        second=registry.search_page("tone",2,24)
        third=registry.search_page("tone",3,24)
        self.assertEqual(first["nextPage"],2)
        self.assertEqual(second["results"][0]["id"],"addon:fixture:24")
        self.assertEqual(third["results"][-1]["id"],"addon:fixture:59")
        self.assertIsNone(third["nextPage"])
        self.assertEqual(calls,["/manifest.json","/search"])

    def test_bit_chord_numeric_catalog_fields_preserve_exact_identity(self):
        addon, calls, _, stream = self.setup_source()
        original = addon.opener
        def fetch(request, timeout):
            if urlsplit(request.full_url).path == "/search":
                calls.append("/search")
                rows = [
                    {"id": 42, "title": "Numeric ID", "artist": "QA", "duration": "210.75"},
                    {"id": "42", "title": "Duplicate", "artist": "QA", "duration": 210},
                    {"id": "0042", "title": "Different ID", "artist": "QA", "duration": "0.5"},
                    {"id": True, "title": "Invalid", "artist": "QA"},
                    {"id": 9007199254740992, "title": "Unsafe ID", "artist": "QA"},
                    {"id": 42.5, "title": "Fractional ID", "artist": "QA"},
                    {"id": "immersive", "title": "Wrong mix", "artist": "QA", "codec": "eac3_joc"},
                    {"id": "flag", "title": "Wrong mix", "artist": "QA", "atmos": "true"},
                    {"id": "unknown", "title": "Unknown runtime", "artist": "QA", "duration": "Infinity"},
                ]
                return io.BytesIO(json.dumps({"tracks":rows}).encode())
            return original(request, timeout)
        addon.opener = fetch
        rows = addon.search_window("tone")
        self.assertEqual([r["id"] for r in rows], ["addon:fixture:42", "addon:fixture:0042", "addon:fixture:unknown"])
        self.assertEqual(rows[0]["duration"], "3:30")
        self.assertNotIn("duration", rows[1])
        self.assertNotIn("duration", rows[2])
        stream["bitrate"] = "320"
        self.assertEqual(addon.playback(rows[0]["id"])["publisherAudio"]["bitrate"], 320000)
        self.assertEqual(calls, ["/manifest.json", "/search", "/stream/42"])
        stream["bitrateBps"] = "128000"
        self.assertEqual(addon.playback(rows[0]["id"])["publisherAudio"]["bitrate"], 128000)
        for invalid in ("NaN", "1e6", True, 10**400, float("inf"), "-128000"):
            stream["bitrateBps"] = invalid
            self.assertNotIn("bitrate", addon.playback(rows[0]["id"])["publisherAudio"])

    def test_missing_authorization_is_refused_at_startup(self):
        with self.assertRaises(ValueError):
            ApprovedAddon({**CONFIG,"scope":"preview"})
        with self.assertRaises(ValueError):
            ApprovedAddon({**CONFIG,"mediaHosts":["googlevideo.com"]})
