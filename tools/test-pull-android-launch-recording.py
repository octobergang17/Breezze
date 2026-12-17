import hashlib
import runpy
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

pull = runpy.run_path(str(Path(__file__).with_name("pull-android-launch-recording.py")))["pull_recording"]
REMOTE = "/data/local/tmp/breezze-deep-link.mp4"
DATA = b"recorded video"
DIGEST = hashlib.sha256(DATA).hexdigest()


class RecordingTransferTest(unittest.TestCase):
    def check_transfer(self, outcomes, succeeds, hashes=None):
        calls = []
        hashes = iter(hashes or [DIGEST] * 3)
        outcomes = iter(outcomes)
        with tempfile.TemporaryDirectory() as directory:
            destination = Path(directory) / "recording.mp4"
            destination.write_bytes(b"stale recording")

            def adb(args, **kwargs):
                if args[1] == "shell":
                    return subprocess.CompletedProcess(args, 0, stdout=next(hashes) + "  " + REMOTE)
                calls.append(args)
                outcome = next(outcomes)
                Path(args[-1]).write_bytes(DATA if outcome == "ok" else b"partial")
                if outcome == "error":
                    raise subprocess.CalledProcessError(1, args)
                if outcome == "timeout":
                    raise subprocess.TimeoutExpired(args, 45)
                return subprocess.CompletedProcess(args, 0)

            with patch("subprocess.run", side_effect=adb), patch("time.sleep"):
                if succeeds:
                    pull(REMOTE, destination)
                    self.assertEqual(destination.read_bytes(), DATA)
                else:
                    with self.assertRaises(RuntimeError):
                        pull(REMOTE, destination)
                    self.assertFalse(destination.exists())
            self.assertFalse(destination.with_name("recording.mp4.partial").exists())
        return len(calls)

    def test_retry_failed_transfer(self):
        self.assertEqual(self.check_transfer(["error", "ok"], True), 2)

    def test_retry_timeout_and_corruption(self):
        self.assertEqual(self.check_transfer(["timeout", "corrupt", "ok"], True), 3)

    def test_persistent_corruption_fails_closed(self):
        self.assertEqual(self.check_transfer(["corrupt"] * 3, False), 3)

    def test_changed_device_recording_fails_closed(self):
        self.assertEqual(self.check_transfer(["error"], False, [DIGEST, "0" * 64]), 1)


if __name__ == "__main__":
    unittest.main()
