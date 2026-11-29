"""Safely check whether a local ytmusicapi session resolves song playability.

Run: python -m services.ytmusicapi_gateway.auth_probe --video-id VIDEO_ID
Never print raw provider responses, cookies, tokens or signed media URLs.
"""
from __future__ import annotations

import argparse
import os
from collections.abc import Mapping

from .auth_config import (
    BROWSER_FILE_ENV, FILE_ENV, make_ytmusic_client,
)
from .core import VIDEO_ID_RE


def probe(video: str) -> int:
    if VIDEO_ID_RE.fullmatch(video) is None:
        print("Invalid video ID (expected 11 YouTube ID characters).")
        return 2
    mode = ("browser" if os.environ.get(BROWSER_FILE_ENV)
            else "oauth" if os.environ.get(FILE_ENV) else "guest")
    print("Configured authentication mode:", mode)
    try:
        client = make_ytmusic_client()
    except Exception:
        print("Authentication configuration invalid; credentials not displayed.")
        return 2
    try:
        response = client.get_song(video)
    except Exception:
        print("get_song request failed; details hidden to protect credentials.")
        return 2
    if not isinstance(response, Mapping):
        print("Invalid upstream player response.")
        return 2
    playability = response.get("playabilityStatus")
    if not isinstance(playability, Mapping):
        playability = {}
    status = str(playability.get("status", "UNKNOWN"))
    streaming = response.get("streamingData")
    if not isinstance(streaming, Mapping):
        streaming = {}
    adaptive = streaming.get("adaptiveFormats")
    progressive = streaming.get("formats")
    audio_count = sum(
        1 for f in adaptive
        if isinstance(f, Mapping) and str(f.get("mimeType", "")).startswith("audio/")
        and isinstance(f.get("url"), str)
    ) if isinstance(adaptive, list) else 0
    video_count = sum(
        1 for f in progressive
        if isinstance(f, Mapping) and str(f.get("mimeType", "")).startswith("video/")
        and isinstance(f.get("url"), str)
    ) if isinstance(progressive, list) else 0
    print("Provider playability status:", status)
    print("Direct audio URL descriptors:", audio_count)
    print("Direct video URL descriptors:", video_count)
    print("No actual audio playback was verified by this metadata check.")
    return 0 if status == "OK" else 1


def main() -> None:
    parser = argparse.ArgumentParser(description="Private ytmusicapi auth diagnostic (no secrets printed)")
    parser.add_argument("--video-id", required=True, help="11-character YouTube music video ID")
    args = parser.parse_args()
    raise SystemExit(probe(args.video_id))


if __name__ == "__main__":
    main()
