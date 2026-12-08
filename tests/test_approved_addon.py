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

    def test_immersive_metadata_and_approved_artwork(self):
        from services.ytmusicapi_gateway.approved_addon import immersive_mix
        for item in ({"audioModes":["STEREO","DOLBY_ATMOS"]},
                     {"audioQuality":"Dolby Atmos"}, {"codec":"ec-3"},
                     {"format":"eac3_joc"}, {"audioMode":"SONY_360RA"}):
            self.assertTrue(immersive_mix(item))
        self.assertFalse(immersive_mix({"audioMode":"STEREO","format":"flac"}))
        source = ApprovedAddon({**CONFIG,"artworkHosts":["covers.example"]})
        self.assertEqual(source._artwork({"artworkURL":"https://covers.example/track.jpg",
            "albumArtworkURL":"https://covers.example/album.jpg"}), "https://covers.example/track.jpg")
        self.assertEqual(source._artwork({"artworkURL":"https://unknown.example/a.jpg",
            "albumArtworkURL":"https://covers.example/album.jpg"}), "https://covers.example/album.jpg")
        self.assertIsNone(source._artwork({"artworkURL":"http://covers.example/a.jpg"}))
        self.assertIsNone(ApprovedAddon(CONFIG)._artwork({"artworkURL":"https://covers.example/a.jpg"}))
        with self.assertRaises(ValueError):
            ApprovedAddon({**CONFIG,"artworkHosts":["localhost"]})
        addon,_,_,stream=self.setup_source()
        stream["audioModes"]=["DOLBY_ATMOS"]
        self.assertIsNone(addon.playback("addon:fixture:catalog:42"))

    def test_operator_quality_must_be_advertised(self):
        addon,calls,manifest,_=self.setup_source()
        manifest["settings"]=[{"key":"quality","options":[{"value":"LOSSLESS"}]}]
        with self.assertRaises(RuntimeError):
            addon.search_page("song",1,12)
        self.assertEqual(calls,["/manifest.json"])
        addon,calls,manifest,_=self.setup_source()
        manifest["settings"]=[{"key":"quality","options":[{"value":"HIGH"}]}]
        self.assertEqual(len(addon.search_page("song",1,12)["results"]),1)
        with self.assertRaises(ValueError):
            ApprovedAddon({**CONFIG,"quality":"HIGH&other=1"})

    def test_missing_authorization_is_refused_at_startup(self):
        with self.assertRaises(ValueError):
            ApprovedAddon({**CONFIG,"scope":"preview"})
        with self.assertRaises(ValueError):
            ApprovedAddon({**CONFIG,"mediaHosts":["googlevideo.com"]})
