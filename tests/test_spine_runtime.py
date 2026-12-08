import hashlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from urllib.parse import urlsplit
from services.ytmusicapi_gateway.approved_addon import ApprovedAddon
from services.ytmusicapi_gateway.addon_registry import AddonRegistry
from services.ytmusicapi_gateway.server import dispatch

BASE = {"id":"spine","scope":"worldwide-full-stream","protocol":"convx-spine-local",
        "baseUrl":"https://catalog.example/api","credit":"QA","sourceUrl":"https://catalog.example/work",
        "licenseUrl":"https://catalog.example/rights","mediaHosts":["media.example"]}

MODULE = """
module.exports = {
  searchTracks: async (query, limit, context) => {
    const result = await fetch("search?q=" + encodeURIComponent(query));
    return await result.json();
  },
  getTrackStreamUrl: async (id, quality, context) => {
    const result = await fetch("stream/" + encodeURIComponent(id));
    return await result.json();
  }
};
"""

class SpineRuntimeTests(unittest.TestCase):
    def config(self, directory, source=MODULE):
        path = Path(directory) / "module.js"
        path.write_text(source, encoding="utf-8")
        return {**BASE,"moduleFile":str(path),"moduleSha256":hashlib.sha256(path.read_bytes()).hexdigest()}

    def test_native_module_exports_work_through_active_gateway(self):
        calls = []
        def fetch(request,timeout):
            path = urlsplit(request.full_url).path
            calls.append(path)
            value = {"tracks":[{"id":"42","title":"Tone","artist":"QA","duration":5}]} if path.endswith("search") else {
                "streamUrl":"https://media.example/tone.wav","track":{"id":"42","codec":"wav"}}
            return io.BytesIO(json.dumps(value).encode())
        with tempfile.TemporaryDirectory() as directory:
            registry = AddonRegistry(self.config(directory),factory=lambda cfg: ApprovedAddon(cfg, opener=fetch))
            status,page = dispatch(object(),"/v1/external-tracks/search?q=Tone",external_source=registry)
            self.assertEqual(status,200)
            self.assertEqual(page["results"][0]["id"],"addon:spine:42")
            status,recording = dispatch(object(),"/v1/external-tracks/addon:spine:42",external_source=registry)
            self.assertEqual(status,200)
            self.assertEqual(recording["publisherAudio"]["mimeType"],"audio/wav")
            self.assertFalse(recording["streamVerified"])
            self.assertEqual(calls,["/api/search","/api/stream/42"])

    def test_digest_mismatch_and_forbidden_network_fail_closed(self):
        with tempfile.TemporaryDirectory() as directory:
            config = self.config(directory)
            with self.assertRaises(ValueError):
                ApprovedAddon({**config,"moduleSha256":"0"*64})
            calls = []
            def fetch(request,timeout):
                calls.append(request.full_url)
                raise AssertionError("Unexpected outbound request")
            for url in ("https://other.example/x", "../outside", "http://catalog.example/api/x"):
                source = MODULE.replace('"search?q=" + encodeURIComponent(query)',json.dumps(url))
                adapter = ApprovedAddon(self.config(directory,source),opener=fetch)
                with self.assertRaises(RuntimeError):
                    adapter.search_window("Tone")
            self.assertEqual(calls,[])

    def test_infinite_script_does_not_block_gateway(self):
        with tempfile.TemporaryDirectory() as directory:
            adapter = ApprovedAddon(self.config(directory,"while(true){}"))
            with self.assertRaises(RuntimeError):
                adapter.search_window("Tone")

    def test_dual_only_real_adapters_native_and_http_fail_over_independently(self):
        """Real QuickJS and both production adapters; only upstream JSON is mocked."""
        from services.ytmusicapi_gateway.server import make_handler
        from http.server import ThreadingHTTPServer
        from threading import Thread
        from urllib.request import urlopen
        from collections import Counter
        calls = Counter()
        broken = set()
        catalog = "abcdefghijk"
        def fetch(request, timeout):
            target = urlsplit(request.full_url)
            engine = "bit" if target.hostname == "bit.example" else "spine"
            calls[(engine, target.path)] += 1
            if target.path.endswith("/manifest.json"):
                value = {"id":"bit","resources":["search","stream"]}
            elif target.path.endswith("/search"):
                value = {"tracks":[{"id":"42" if engine=="bit" else "other42",
                                     "title":"Same recording","artist":"QA","duration":180}]}
            elif engine in broken:
                raise RuntimeError("Controlled upstream outage")
            elif engine == "bit":
                value = {"url":"https://media.example/bit.wav","mimeType":"audio/wav"}
            else:
                value = {"streamUrl":"https://media.example/spine.wav",
                         "track":{"id":"other42","codec":"wav"}}
            return io.BytesIO(json.dumps(value).encode())

        with tempfile.TemporaryDirectory() as directory:
            bit = {**BASE,"id":"bit","protocol":"eclipse-http","baseUrl":"https://bit.example/api",
                   "credit":"Bit fixture","recordingLinks":{catalog:"42"}}
            spine = {**self.config(directory),"credit":"Spine fixture","recordingLinks":{catalog:"other42"}}
            registry = AddonRegistry([bit,spine],factory=lambda cfg: ApprovedAddon(cfg,opener=fetch))
            handler = make_handler(object(),external_source=registry,dual_only=True)
            server = ThreadingHTTPServer(("127.0.0.1",0),handler)
            worker = Thread(target=server.serve_forever,daemon=True)
            worker.start()
            def get(path):
                with urlopen(f"http://127.0.0.1:{server.server_port}"+path,timeout=15) as response:
                    return json.load(response)
            try:
                self.assertEqual(get("/v1/catalog-status")["audioEngine"],"dual-only")
                rows = get("/v1/external-tracks/search?q=Same")["results"]
                self.assertEqual([r["id"] for r in rows],["addon:bit:42","addon:spine:other42"])
                result = get("/v1/playback/"+catalog)
                self.assertEqual(result["videoId"],catalog)
                self.assertEqual(result["publisherAudio"]["credit"],"Bit fixture")
                self.assertEqual(result["publisherAudioOptions"][0]["credit"],"Spine fixture")
                self.assertFalse(result["streamVerified"])
                broken.add("bit")
                result = get("/v1/playback/"+catalog)
                self.assertEqual(result["publisherAudio"]["credit"],"Spine fixture")
                self.assertEqual(result["publisherAudioOptions"],[])
                broken.clear()
                broken.add("spine")
                result = get("/v1/external-tracks/addon:spine:other42")
                self.assertEqual(result["videoId"],"addon:spine:other42")
                self.assertEqual(result["publisherAudio"]["credit"],"Bit fixture")
                broken.add("bit")
                result = get("/v1/playback/"+catalog)
                self.assertEqual(result["status"],"LINKED_SOURCES_UNAVAILABLE")
                for suffix in ("","?catalog=1","?open-audio=1"):
                    self.assertEqual(get("/v1/playback/zyxwvutsrqp"+suffix)["status"],"DUAL_ENGINE_UNMAPPED")
                self.assertEqual(calls[("bit","/api/stream/42")],4)
                self.assertEqual(calls[("spine","/api/stream/other42")],4)
            finally:
                server.shutdown()
                worker.join(timeout=5)
                server.server_close()
                handler.close_discovery_jobs()

    def test_reviewed_open_mirror_resolves_exact_recording_without_duplicate_discovery(self):
        from scripts.open_spine_catalog import configs
        registry = AddonRegistry(configs())
        identifier = "addon:incompetech-cc:USUAN1400011"
        rows = registry.search_page("Monkeys Spinning Monkeys", 1, 24)["results"]
        self.assertEqual([row["id"] for row in rows], [identifier])
        result = registry.playback(identifier)
        self.assertEqual(result["videoId"], identifier)
        self.assertEqual(result["publisherAudio"]["mimeType"], "audio/mpeg")
        self.assertEqual(result["publisherAudioOptions"][0]["mimeType"], "audio/ogg")
        self.assertEqual(result["publisherAudioOptions"][0]["licenseUrl"], "https://creativecommons.org/licenses/by/4.0/")
        self.assertFalse(result["streamVerified"])
        self.assertFalse(result["offlineAuthorized"])
