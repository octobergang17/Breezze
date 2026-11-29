"""Safely check authenticated ytmusicapi song playability and format availability.

Examples:
    python -m services.ytmusicapi_gateway.auth_probe --video-id VIDEO_ID
    python -m services.ytmusicapi_gateway.auth_probe --search "Adele Hello"

Never print raw provider responses, cookies, tokens or signed media URLs.
"""
from __future__ import annotations

import argparse
import os
from collections.abc import Mapping
from typing import Any

from .auth_config import BROWSER_FILE_ENV, FILE_ENV, make_ytmusic_client
from .core import VIDEO_ID_RE


def select_song_id(client: Any, query: str) -> str | None:
    """Choose a song from ytmusicapi discovery, not an arbitrary YouTube URL."""
    if not query.strip() or len(query) > 120:
        return None
    result = client.search(query.strip(), filter="songs", limit=5)
    if not isinstance(result, list):
        return None
    for item in result:
        if isinstance(item, Mapping):
            video = item.get("videoId")
            if isinstance(video, str) and VIDEO_ID_RE.fullmatch(video):
                return video
    return None


def safe_format_counts(response: Mapping[str, Any]) -> dict[str, int | bool]:
    """Count format slots without exposing streaming URLs or headers."""
    streaming = response.get("streamingData")
    present = isinstance(streaming, Mapping)
    if not present:
        streaming = {}
    adaptive = streaming.get("adaptiveFormats")
    progressive = streaming.get("formats")
    adaptive = adaptive if isinstance(adaptive, list) else []
    progressive = progressive if isinstance(progressive, list) else []
    audio_count = sum(
        1 for f in adaptive
        if isinstance(f, Mapping) and str(f.get("mimeType", "")).startswith("audio/")
        and isinstance(f.get("url"), str)
    )
    video_count = sum(
        1 for f in progressive
        if isinstance(f, Mapping) and str(f.get("mimeType", "")).startswith("video/")
        and isinstance(f.get("url"), str)
    )
    all_formats = [f for f in (*adaptive, *progressive) if isinstance(f, Mapping)]
    # Check only field PRESENCE. Never print cipher values, URLs, or tokens.
    ciphered = sum(
        1 for f in all_formats
        if not isinstance(f.get("url"), str) and any(
            isinstance(f.get(key), str) and bool(f.get(key))
            for key in ("signatureCipher", "cipher")
        )
    )
    missing = sum(
        1 for f in all_formats
        if not isinstance(f.get("url"), str) and not any(
            isinstance(f.get(key), str) and bool(f.get(key))
            for key in ("signatureCipher", "cipher")
        )
    )
    audio_entries = sum(
        1 for f in all_formats if str(f.get("mimeType", "")).startswith("audio/")
    )
    video_entries = sum(
        1 for f in all_formats if str(f.get("mimeType", "")).startswith("video/")
    )
    return {
        "streaming_data_present": present,
        "adaptive_format_entries": len(adaptive),
        "progressive_format_entries": len(progressive),
        "audio_format_entries": audio_entries,
        "video_format_entries": video_entries,
        "ciphered_entries": ciphered,
        "missing_url_and_cipher_entries": missing,
        "direct_audio": audio_count,
        "direct_video": video_count,
    }


def probe(video: str | None = None, *, query: str | None = None) -> int:
    if (video is None) == (query is None):
        print("Select either --video-id or --search.")
        return 2
    if video is not None and VIDEO_ID_RE.fullmatch(video) is None:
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
    if query is not None:
        try:
            video = select_song_id(client, query)
        except Exception:
            print("Song search failed; upstream details hidden.")
            return 2
        if video is None:
            print("No valid YouTube Music song was found.")
            return 2
        print("Song selected from ytmusicapi search.")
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
    # Avoid echoing untrusted upstream status strings into logs.
    if status not in ("OK", "LOGIN_REQUIRED", "UNPLAYABLE", "ERROR", "LIVE_STREAM_OFFLINE",
                      "CONTENT_CHECK_REQUIRED", "AGE_CHECK_REQUIRED"):
        status = "OTHER"
    counts = safe_format_counts(response)
    print("Provider playability status:", status)
    print("Streaming data present:", "YES" if counts["streaming_data_present"] else "NO")
    print("Adaptive format entries:", counts["adaptive_format_entries"])
    print("Progressive format entries:", counts["progressive_format_entries"])
    print("Audio format entries:", counts["audio_format_entries"])
    print("Video format entries:", counts["video_format_entries"])
    print("Signature-cipher format entries:", counts["ciphered_entries"])
    print("Formats without URL or cipher:", counts["missing_url_and_cipher_entries"])
    print("Direct audio URL descriptors:", counts["direct_audio"])
    print("Direct video URL descriptors:", counts["direct_video"])
    print("No actual audio playback was verified by this metadata check.")
    return 0 if status == "OK" else 1


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Private ytmusicapi auth diagnostic (no secrets printed)")
    choice = parser.add_mutually_exclusive_group(required=True)
    choice.add_argument("--video-id", help="11-character YouTube music video ID")
    choice.add_argument("--search", help="Search for a song via YouTube Music; e.g. Adele Hello")
    args = parser.parse_args()
    raise SystemExit(probe(args.video_id, query=args.search))


if __name__ == "__main__":
    main()
