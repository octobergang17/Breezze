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
