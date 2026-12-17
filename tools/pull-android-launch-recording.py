"""Retrieve an emulator recording without accepting partial ADB transfers."""
import hashlib
import re
import subprocess
import sys
import time
from pathlib import Path


def pull_recording(remote, destination, attempts=3):
    if not re.fullmatch(r"/data/local/tmp/breezze-[a-z-]+\.mp4", remote):
        raise ValueError("Unexpected launch recording path")
    destination = Path(destination)
    partial = destination.with_name(destination.name + ".partial")
    destination.unlink(missing_ok=True)
    expected = None
    try:
        for attempt in range(1, attempts + 1):
            partial.unlink(missing_ok=True)
            try:
                output = subprocess.run(
                    ["adb", "shell", "sha256sum", remote], check=True,
                    capture_output=True, text=True, timeout=20,
                ).stdout.split()
                if not output or not re.fullmatch(r"[0-9a-f]{64}", output[0]):
                    raise ValueError("Invalid device recording checksum")
                if expected is None:
                    expected = output[0]
                elif expected != output[0]:
                    raise RuntimeError("Device recording changed between attempts")
                subprocess.run(["adb", "pull", remote, str(partial)],
                               check=True, timeout=45)
                with partial.open("rb") as recording:
                    actual = hashlib.file_digest(recording, "sha256").hexdigest()
                if partial.stat().st_size == 0 or actual != expected:
                    raise ValueError("Empty or corrupted recording transfer")
                partial.replace(destination)
                return
            except (OSError, ValueError, subprocess.SubprocessError) as exc:
                print(f"Recording transfer attempt {attempt}/{attempts} failed: {exc}",
                      file=sys.stderr)
                if attempt < attempts:
                    time.sleep(2)
        raise RuntimeError("Unable to retrieve intact Android launch recording")
    finally:
        partial.unlink(missing_ok=True)


if __name__ == "__main__":
    pull_recording(*sys.argv[1:])
