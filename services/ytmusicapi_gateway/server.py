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


def _upstream_http_status(error: BaseException) -> int | None:
    """Map only known retryable upstream HTTP statuses, never expose errors.

    The provider may wrap requests errors. Error messages, headers and signed
    stream URLs are intentionally never returned or logged.
    """
    response = getattr(error, "response", None)
    code = getattr(response, "status_code", None)
    if type(code) is not int:
        code = getattr(error, "status_code", None)
    return code if type(code) is int and code in (429, 503, 504) else None


def dispatch(source: YTMusicSource, target: str, *,
             playback_source: YTMusicSource | None = None) -> tuple[int, object]:
    """Serve *all* HTTP endpoints from the public client only.

    The optional playback_source parameter is intentionally ignored for
    compatibility with older callers. Personal browser/OAuth credentials must
    never be reachable through an unauthenticated HTTP gateway, even on
    localhost. The developer-only authenticated probe is a separate CLI.
    """
    try:
        uri = urlsplit(target)
        if uri.scheme or uri.netloc or uri.fragment:
            raise ProviderInputError("Relative paths only")
        if re.search(r"%(?![0-9A-Fa-f]{2})", uri.path + "?" + uri.query):
            raise ProviderInputError("Malformed URL encoding")
        # Reject duplicate/overlong query fields and invalid UTF-8 instead of
        # silently selecting the first value of an ambiguous provider request.
        q = parse_qs(uri.query, keep_blank_values=True,
                     strict_parsing=True, max_num_fields=8,
                     encoding="utf-8", errors="strict")
        if any(len(values) != 1 for values in q.values()):
            raise ProviderInputError("Duplicate query parameter")
        allowed_params = {
            "/health": frozenset(),
            "/ready": frozenset(),
            "/v1/catalog-status": frozenset(),
            "/v1/search": frozenset(("q", "filter")),
            "/v1/suggestions": frozenset(("q",)),
            "/v1/home": frozenset(("limit",)),
            "/v1/explore": frozenset(),
            "/v1/charts": frozenset(("country",)),
            "/v1/moods": frozenset(),
        }
        if uri.path in allowed_params and not q.keys() <= allowed_params[uri.path]:
            raise ProviderInputError("Unsupported request argument")
        if (uri.path.startswith("/v1/moods/") or uri.path.startswith("/v1/radio/")) and q:
            raise ProviderInputError("Unexpected parameters on music discovery route")
        if uri.path.startswith("/v1/artist-releases/") and (
            set(q) != {"kind"} or q["kind"][0] not in ("songs", "videos", "albums", "singles")
        ):
            raise ProviderInputError("Invalid artist release selector")
        if uri.path.startswith("/v1/playback/") and not q.keys() <= {"guest"}:
            raise ProviderInputError("Unsupported playback option")
        if (uri.path.startswith("/v1/playback/") and "guest" in q and
                q["guest"] != ["1"]):
            raise ProviderInputError("Invalid public playback option")
        one = lambda key, default="": q.get(key, [default])[0]
        if uri.path == "/health":
            return 200, {"ok": True, "source": "ytmusicapi", "mediaStored": False, "authentication": "public-only"}
        if uri.path == "/v1/catalog-status":
            native = getattr(source.client, "native", None)
            stats = native.public_page_stats() if native is not None else {}
            # Diagnostics expose aggregate public-page counts ONLY; no search
            # strings, IDs, tokens, user history, media URLs or credentials.
            return 200, {
                "engine": "breezze-native-guest" if native is not None else "public-legacy",
                "authentication": "public-only",
                "publicMetadataOnly": True,
                "audioVerified": False,
                "offlineCatalogAvailable": False,
                "publicPageCache": stats,
            }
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
        if uri.path.startswith("/v1/moods/"):
            return 200, source.mood_shelves(uri.path[len("/v1/moods/"):])
        if uri.path.startswith("/v1/radio/"):
            return 200, source.song_radio(uri.path[len("/v1/radio/"):])
        if uri.path.startswith("/v1/artist-releases/"):
            return 200, source.artist_releases(
                uri.path[len("/v1/artist-releases/"):], one("kind")
            )
        if uri.path.startswith("/v1/playback/"):
            video = uri.path[len("/v1/playback/"):]
            # Public playback defaults to a credential-free official iframe.
            # Calling unauthenticated get_song on every tap caused an
            # avoidable LOGIN_REQUIRED result and delayed playback.
            # Only a deliberately opted-in, local direct-media experiment
            # may query get_song; never use a developer's personal session
            # on these unauthenticated HTTP routes.
            if one("guest") == "1" or not source.direct_audio:
                return 200, source.guest_playback(video)
            try:
                return 200, source.playback(video)
            except PermissionError:
                # A failed *experimental* player-data request should not lock
                # public playback behind a shared developer account. The
                # visible official iframe independently checks eligibility.
                return 200, source.guest_playback(video)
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
    except (ProviderInputError, ValueError, TypeError, UnicodeError):
        return 400, {"error": "Invalid or unsupported request"}
    except TimeoutError:
        return 504, {"error": "Music provider timed out. Retry this request."}
    except Exception as error:
        # Upstream exceptions may include private URLs/tokens. Never expose or
        # log the original message. Only explicitly mapped status is returned.
        status = _upstream_http_status(error)
        if status == 429:
            return 429, {"error": "Music provider rate limited the request."}
        if status == 503:
            return 503, {"error": "Music provider is temporarily unavailable."}
        if status == 504:
            return 504, {"error": "Music provider timed out. Retry this request."}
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
                 max_upstream: int = 8,
                 max_response_bytes: int = 3_000_000):
    """Bound simultaneous upstream calls; the dev gateway is not an
    unlimited proxy. Reject excess immediately rather than growing queues.
    """
    if type(max_upstream) is not int or not 1 <= max_upstream <= 32:
        raise ValueError("max_upstream must be between 1 and 32")
    if type(max_response_bytes) is not int or not 65536 <= max_response_bytes <= 8_000_000:
        raise ValueError("max_response_bytes must be between 65536 and 8000000")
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
            elif urlsplit(self.path).path == "/ready":
                # Readiness is capacity, not a promise of provider availability
                # or playable full-track media. No upstream request is made.
                # Unlike dispatch() this route is handled without an upstream
                # call, so it must explicitly reject query/absolute targets.
                if self.path != "/ready":
                    status, result = 400, {"error": "Invalid readiness request"}
                elif slots.acquire(blocking=False):
                    slots.release()
                    status, result = 200, {
                        "ready": True, "source": "ytmusicapi",
                        "authentication": "public-only",
                        "providerVerified": False,
                        "mediaStored": False,
                    }
                else:
                    busy = True
                    status, result = 503, {
                        "ready": False, "reason": "upstream_slots_full",
                        "providerVerified": False,
                    }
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
                if len(raw) > max_response_bytes:
                    status, raw = 502, b'{"error":"Provider response exceeds safe size limit"}'
            except (ValueError, TypeError, RecursionError, OverflowError):
                status, raw = 502, b'{"error":"Invalid provider response"}'
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            if busy or status in (429, 503, 504):
                self.send_header("Retry-After", "3" if status == 429 else "1")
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
    # Breezze's anonymous native parser owns public search and suggestions by
    # default. Other public routes remain on the existing guest-only provider
    # until their contract tests and response parsers are migrated.
    # This does NOT bypass private libraries, subscription or media rights.
    public_client = YTMusic()
    if os.getenv("BREEZZE_NATIVE_GUEST_DISCOVERY", "1") != "0":
        from .native_guest import NativeFirstPublicClient, NativeGuestDiscovery
        public_client = NativeFirstPublicClient(NativeGuestDiscovery(), public_client)
    public_source = YTMusicSource(public_client, direct_audio=direct)
    # Private browser/OAuth authentication is ONLY supported in the
    # developer's separate auth_probe.py CLI. Never read it into an HTTP server.
    try:
        max_upstream = int(os.getenv("BREEZZE_GATEWAY_MAX_UPSTREAM", "8"))
        max_response_bytes = int(os.getenv("BREEZZE_GATEWAY_MAX_RESPONSE_BYTES", "3000000"))
        handler = make_handler(
            public_source, max_upstream=max_upstream,
            max_response_bytes=max_response_bytes,
        )
    except ValueError as exc:
        raise SystemExit("Invalid Breezze gateway limits: " + str(exc)) from None
    httpd = ThreadingHTTPServer((host, port), handler)
    print(f"Breezze public music gateway listening at http://{host}:{port} (native-first discovery, no media storage)")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        httpd.server_close()


if __name__ == "__main__":
    main()
