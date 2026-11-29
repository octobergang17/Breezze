"""Loopback-only JSON API for Breezze React/Capacitor/Tauri; NOT a media relay.

Start: python -m services.ytmusicapi_gateway.server
Only allow an authenticated production gateway in front of this in deployment.
"""
from __future__ import annotations
import dataclasses
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit
from .core import ProviderInputError, YTMusicSource


def dispatch(source: YTMusicSource, target: str, *,
             playback_source: YTMusicSource | None = None) -> tuple[int, object]:
    """Always serve discovery from a PUBLIC client, never a personal session.

    A private, locally authenticated ytmusicapi client may be used for playback
    diagnostics on the developer's machine only. It must not influence Home,
    search, charts, mood, artist, album, playlist or related feeds.
    """
    uri = urlsplit(target)
    q = parse_qs(uri.query, keep_blank_values=True)
    one = lambda key, default="": q.get(key, [default])[0]
    try:
        if uri.path == "/health":
            return 200, {"ok": True, "source": "ytmusicapi", "mediaStored": False}
        if uri.path == "/v1/search":
            return 200, source.search(one("q"), one("filter", None))
        if uri.path == "/v1/suggestions":
            return 200, source.suggestions(one("q"))
        if uri.path == "/v1/home":
            return 200, source.home(int(one("limit", "5")))
        if uri.path == "/v1/explore":
            return 200, source.explore()
        if uri.path == "/v1/charts":
            return 200, source.charts(one("country", "ZZ"))
        if uri.path == "/v1/moods":
            return 200, source.moods()
        # This public-video option never accesses any private session.
        if uri.path.startswith("/v1/playback/") and one("guest") == "1":
            return 200, source.guest_playback(uri.path[len("/v1/playback/"):])
        if uri.path.startswith("/v1/playback/"):
            handler = playback_source if playback_source is not None else source
            return 200, handler.playback(uri.path[len("/v1/playback/"):])
        for prefix, action in (
            ("/v1/artist/", source.artist),
            ("/v1/album/", source.album),
            ("/v1/playlist/", source.playlist),
            ("/v1/lyrics/", source.lyrics),
            ("/v1/related/", source.related),
            ("/v1/credits/", source.credits),
            ("/v1/queue/", source.queue),
        ):
            if uri.path.startswith(prefix):
                return 200, action(uri.path[len(prefix):])
        return 404, {"error": "Not found"}
    except (ProviderInputError, ValueError, TypeError):
        return 400, {"error": "Invalid or unsupported request"}
    except Exception:
        # Upstream exceptions can contain sensitive URLs/tokens: never expose them.
        return 502, {"error": "YouTube Music request failed"}


def _json_default(item):
    if dataclasses.is_dataclass(item):
        return dataclasses.asdict(item)
    if hasattr(item, "model_dump"):
        return item.model_dump()
    raise TypeError("Not JSON serializable")


def make_handler(source: YTMusicSource, *,
                 playback_source: YTMusicSource | None = None):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802
            if len(self.path) > 1200:
                status, result = 414, {"error": "Request URL too long"}
            else:
                status, result = dispatch(source, self.path, playback_source=playback_source)
            try:
                raw = json.dumps(result, default=_json_default, ensure_ascii=False).encode()
            except (ValueError, TypeError):
                status, raw = 502, b'{"error":"Invalid provider response"}'
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            # Explicitly omit wildcard CORS and never expose the loopback
            # unauthenticated API to other web origins.
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def log_message(self, fmt, *args):
            # Avoid leaking search queries or signed streaming URLs.
            pass
    return Handler


def main():
    from .auth_config import make_ytmusic_client

    port = int(os.getenv("BREEZZE_GATEWAY_PORT", "8765"))
    if not 1 <= port <= 65535:
        raise SystemExit("Invalid port")
    host = "127.0.0.1"
    if os.getenv("BREEZZE_GATEWAY_HOST", host) not in (host, "localhost"):
        raise SystemExit("Public binding is disabled for the unauthenticated gateway")
    # Direct descriptors are available in loopback development; no media is relayed.
    # Disable with BREEZZE_EXPERIMENTAL_DIRECT_AUDIO=0 for pure iframe testing.
    direct = os.getenv("BREEZZE_EXPERIMENTAL_DIRECT_AUDIO", "1") == "1"
    # CRITICAL privacy boundary: no personal session is ever used to populate
    # Home, search, charts, artists, albums, lyrics, playlists or queue.
    # These public routes never reveal a developer's private listening profile.
    from ytmusicapi import YTMusic
    public_client = YTMusic()
    public_source = YTMusicSource(public_client, direct_audio=False)

    # An OPTIONAL private authentication session is accepted only on this
    # loopback development gateway for playback diagnostics. Never deploy this
    # session as a shared production service or expose its media descriptors.
    has_private_session = any(os.getenv(key, "").strip() for key in (
        "BREEZZE_YTMUSIC_BROWSER_FILE", "BREEZZE_YTMUSIC_OAUTH_FILE",
        "BREEZZE_YTMUSIC_OAUTH_CLIENT_ID", "BREEZZE_YTMUSIC_OAUTH_CLIENT_SECRET",
    ))
    playback_source = (YTMusicSource(make_ytmusic_client(), direct_audio=direct)
                       if has_private_session else
                       YTMusicSource(public_client, direct_audio=direct))
    httpd = ThreadingHTTPServer(
        (host, port), make_handler(public_source, playback_source=playback_source))
    print(f"Breezze ytmusicapi gateway listening at http://{host}:{port} (no media storage)")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        httpd.server_close()


if __name__ == "__main__":
    main()
