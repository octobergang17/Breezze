"""Verify the separately licensed Convx test server over ordinary HTTP.

The fixture is a development tool, not imported into the application or shipped
with its runtime. All test credentials and files are disposable.
"""
import base64
import pathlib
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET

FIXTURE = pathlib.Path(__file__).resolve().parents[1] / "tools" / "third_party" / "convx" / "network_storage_fixture.py"
AUTH = "Basic " + base64.b64encode(b"convx:test").decode("ascii")


class ConvxFixtureTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.temp.cleanup)
        root = pathlib.Path(cls.temp.name)
        cls.sample = bytes(range(256)) * 4
        (root / "Music test.wav").write_bytes(cls.sample)
        (root / "Albums").mkdir()
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        cls.base = f"http://127.0.0.1:{port}"
        cls.process = subprocess.Popen(
            [sys.executable, str(FIXTURE), "--host", "127.0.0.1",
             "--port", str(port), "--folder", str(root)],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        cls.addClassCleanup(cls.stop_fixture)
        for _ in range(100):
            if cls.process.poll() is not None:
                raise RuntimeError("Convx fixture exited before startup")
            try:
                with urllib.request.urlopen(cls.base + "/music/", timeout=0.2):
                    pass
            except urllib.error.HTTPError as exc:
                if exc.code == 401:
                    exc.close()
                    return
                raise
            except OSError:
                time.sleep(0.05)
        raise RuntimeError("Convx fixture did not start")

    @classmethod
    def stop_fixture(cls):
        cls.process.terminate()
        try:
            cls.process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            cls.process.kill()
            cls.process.wait(timeout=5)

    def request(self, path, *, method="GET", headers=None, auth=True, body=None):
        merged = dict(headers or {})
        if auth:
            merged["Authorization"] = AUTH
        return urllib.request.urlopen(
            urllib.request.Request(self.base + path, data=body,
                                   method=method, headers=merged),
            timeout=3,
        )

    def test_authenticated_listing(self):
        with self.request("/music/", method="PROPFIND",
                          headers={"Depth": "1"}, body=b"<propfind/>") as response:
            self.assertEqual(response.status, 207)
            root = ET.fromstring(response.read())
        paths = {node.text for node in root.findall(".//{DAV:}href")}
        self.assertIn("/music/Music%20test.wav", paths)
        self.assertIn("/music/Albums/", paths)

    def test_forward_backward_and_final_byte_ranges(self):
        for start, end in [(0, 15), (600, 699), (32, 63), (1020, 1200)]:
            with self.request("/music/Music%20test.wav",
                              headers={"Range": f"bytes={start}-{end}"}) as response:
                expected_end = min(end, len(self.sample) - 1)
                self.assertEqual(response.status, 206)
                self.assertEqual(response.headers["Content-Range"],
                                 f"bytes {start}-{expected_end}/{len(self.sample)}")
                self.assertEqual(response.read(), self.sample[start:expected_end + 1])

    def test_missing_auth_and_invalid_range(self):
        with self.assertRaises(urllib.error.HTTPError) as denied:
            self.request("/music/Music%20test.wav", auth=False)
        self.assertEqual(denied.exception.code, 401)
        denied.exception.close()
        with self.assertRaises(urllib.error.HTTPError) as beyond:
            self.request("/music/Music%20test.wav", headers={"Range": "bytes=2048-"})
        self.assertEqual(beyond.exception.code, 416)
        beyond.exception.close()
