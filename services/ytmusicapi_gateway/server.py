"""Loopback-only JSON API for Breezze React/Capacitor/Tauri; NOT a media relay.

Start: python -m services.ytmusicapi_gateway.server
Only allow an authenticated production gateway in front of this in deployment.
"""
from __future__ import annotations
import dataclasses
import json
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import BoundedSemaphore
from urllib.parse import parse_qs, urlsplit
from .core import ProviderInputError, YTMusicSource
from .public_cache import PublicMetadataCache


def dispatch(source: YTMusicSource, target: str, *,
             playback_source: YTMusicSource | None = None) -> tuple[int, object]:
    """Serve *all* HTTP endpoints from the public client only.

    The optional playback_source parameter is intentionally ignored for
    compatibility with older callers. Personal browser/OAuth credentials must
    never be reachable through an unauthenticated HTTP gateway, even on
    localhost. The developer-only authenticated probe is a separate CLI.
    """
    uri = urlsplit(target)
    q = parse_qs(uri.query, keep_blank_values=True)
    one = lambda key, default="": q.get(key, [default])[0]
    try:
        if uri.path == "/health":
            return 200, {"ok": True, "source": "ytmusicapi", "mediaStored": False, "authentication": "public-only"}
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
            # Never forward a session cookie or authenticated player's stream
            # descriptor to arbitrary callers of this HTTP endpoint.
            return 200, source.playback(uri.path[len("/v1/playback/"):])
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


# Block DNS rebinding and hostile browser-origin requests to the loopback API.
# No CORS is granted: the Vite development proxy uses same-origin /api calls.
_LOOPBACK_HOST = re.compile(r"^(?:127\.0\.0\.1|localhost)(?::[0-9]{1,5})?$", re.I)
_ALLOWED_ORIGINS = {
    "http://127.0.0.1:5173", "http://localhost:5173",
    "http://127.0.0.1:8765", "http://localhost:8765",
}


def make_handler(source: YTMusicSource, *,
                 playback_source: YTMusicSource | None = None,
                 max_upstream: int = 8):
    """Bound simultaneous upstream calls; the dev gateway is not an
    unlimited proxy. Reject excess immediately rather than growing queues.
    """
    if type(max_upstream) is not int or not 1 <= max_upstream <= 32:
        raise ValueError("max_upstream must be between 1 and 32")
    slots = BoundedSemaphore(max_upstream)
    cache = PublicMetadataCache()
    # The old playback_source keyword is accepted but NEVER consumed.
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802
            host = self.headers.get("Host", "")
            origin = self.headers.get("Origin")
            fetch_site = self.headers.get("Sec-Fetch-Site", "").lower()
            busy = False
            if not _LOOPBACK_HOST.fullmatch(host) or (
                origin is not None and origin not in _ALLOWED_ORIGINS
            ) or fetch_site == "cross-site":
                status, result = 403, {"error": "Loopback-only request denied"}
            elif len(self.path) > 1200:
                status, result = 414, {"error": "Request URL too long"}
            elif urlsplit(self.path).path == "/health":
                # Local liveness check does not call the external music source.
                status, result = dispatch(source, self.path)
            elif (cached := cache.get(self.path)) is not None:
                status, result = 200, cached
            elif not slots.acquire(blocking=False):
                busy = True
                status, result = 503, {"error": "Music gateway is busy. Retry shortly."}
            else:
                try:
                    status, result = dispatch(source, self.path)
                    if status == 200:
                        cache.put(self.path, result)
                finally:
                    slots.release()
            try:
                raw = json.dumps(result, default=_json_default, ensure_ascii=False).encode()
            except (ValueError, TypeError):
                status, raw = 502, b'{"error":"Invalid provider response"}'
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            if busy:
                self.send_header("Retry-After", "1")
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
    # Experimental public get_song descriptors are disabled by default.
    # They are not equivalent to licensed streaming or reliable audio.
    direct = os.getenv("BREEZZE_EXPERIMENTAL_DIRECT_AUDIO", "0") == "1"
    from ytmusicapi import YTMusic
    public_source = YTMusicSource(YTMusic(), direct_audio=direct)
    # Private browser/OAuth authentication is ONLY supported in the
    # developer's separate auth_probe.py CLI. Never read it into an HTTP server.
    try:
        max_upstream = int(os.getenv("BREEZZE_GATEWAY_MAX_UPSTREAM", "8"))
        handler = make_handler(public_source, max_upstream=max_upstream)
    except ValueError as exc:
        raise SystemExit("Invalid BREEZZE_GATEWAY_MAX_UPSTREAM: " + str(exc)) from None
    httpd = ThreadingHTTPServer((host, port), handler)
    print(f"Breezze ytmusicapi gateway listening at http://{host}:{port} (no media storage)")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        httpd.server_close()


if __name__ == "__main__":
    main()
