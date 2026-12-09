"""Loopback-only JSON API for Breezze React/Capacitor/Tauri; NOT a media relay.

Start: python -m services.ytmusicapi_gateway.server
Only allow an authenticated production gateway in front of this in deployment.
"""
from __future__ import annotations
import dataclasses
import json
import os
import re
import sys
from time import monotonic
from uuid import uuid4
from http.server import BaseHTTPRequestHandler
from .bounded_http import BoundedHTTPServer
from pathlib import Path
from threading import BoundedSemaphore, Lock
from urllib.parse import parse_qs, urlsplit
from .core import ProviderInputError, YTMusicSource
from .public_cache import PublicMetadataCache
from .shared_calls import PublicSharedCalls
from .discovery_jobs import DiscoveryRefreshQueue
from .operations import RequestBudget, RedisRequestBudget, create_gateway_redis_client, QuotaUnavailable, CircuitBreaker, CircuitOpen, request_event
from .recording_audio import RecordingGrant, load_recording_grants, search_publisher_recordings
from .sentry_optional import init_sentry, capture_gateway_error
from .identity import SupabaseIdentity, AuthUnavailable


def _upstream_http_status(error: BaseException) -> int | None:
    response = getattr(error, "response", None)
    code = getattr(response, "status_code", None)
    if type(code) is not int:
        code = getattr(error, "status_code", None)
    return code if type(code) is int and code in (429, 503, 504) else None


def publisher_playback(grants: dict[str, RecordingGrant] | None, video: str) -> dict | None:
    grant = grants.get(video) if grants else None
    sources = [entry for candidate in (grant, *grant.alternates)
               if (entry := candidate.descriptor()) is not None] if grant else []
    if not sources:
        return None
    return {"provider": "publisher", "videoId": video, "mode": "publisher_audio",
            "status": "PUBLISHER_AUTHORIZED", "publisherAudio": sources[0],
            **({"publisherAudioOptions": sources[1:]} if len(sources) > 1 else {}),
            "streamVerified": False}


def dispatch(source: YTMusicSource, target: str, *,
             playback_source: YTMusicSource | None = None,
             recording_grants: dict[str, RecordingGrant] | None = None,
             cache_stats: dict | None = None,
             cached_recording: dict | None = None,
             external_source=None, dual_only=False) -> tuple[int, object]:
    from .catalog_pages import parse_page

    try:
        uri = urlsplit(target)
        if uri.scheme or uri.netloc or uri.fragment:
            raise ProviderInputError("Relative paths only")
        if re.search(r"%(?![0-9A-Fa-f]{2})", uri.path + "?" + uri.query):
            raise ProviderInputError("Malformed URL encoding")
        q = parse_qs(uri.query, keep_blank_values=True,
                     strict_parsing=True, max_num_fields=8,
                     encoding="utf-8", errors="strict")
        if any(len(values) != 1 for values in q.values()):
            raise ProviderInputError("Duplicate query parameter")
        allowed_params = {
            "/health": frozenset(),
            "/ready": frozenset(),
            "/metrics": frozenset(),
            "/v1/catalog-status": frozenset(),
            "/v1/search": frozenset(("q", "filter", "page", "pageSize")),
            "/v1/open-tracks/search": frozenset(("q", "rights", "page", "pageSize")),
            "/v1/publisher-tracks/search": frozenset(("q",)),
            "/v1/external-tracks/search": frozenset(("q", "page", "pageSize")),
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
        if uri.path.startswith("/v1/playback/") and q not in (
            {}, {"guest": ["1"]}, {"catalog": ["1"]}, {"open-audio": ["1"]},
        ):
            raise ProviderInputError("Invalid playback option")
        one = lambda key, default="": q.get(key, [default])[0]
        if uri.path == "/health":
            return 200, {"ok": True, "source": "ytmusicapi", "mediaStored": False, "authentication": "public-only"}
        if uri.path == "/v1/catalog-status":
            native = getattr(getattr(source, "client", None), "native", None)
            stats = native.public_page_stats() if native is not None else {}
            payload = {
                "engine": "breezze-native-guest" if native is not None else "public-legacy",
                "authentication": "public-only",
                "publicMetadataOnly": True,
                "audioVerified": False,
                "offlineCatalogAvailable": False,
                "addonConfigured": external_source is not None,
                "audioEngine": "dual-only" if dual_only else "compatible",
                "publicPageCache": stats,
            }
            if cache_stats is not None:
                payload["metadataCache"] = cache_stats
            return 200, payload
        if uri.path == "/v1/publisher-tracks/search":
            return 200, {"catalog": "publisher-authorized", "recordings": search_publisher_recordings(recording_grants, one("q"))}
        if uri.path.startswith("/v1/external-tracks/"):
            if external_source is None:
                return 404, {"error": "External catalog not enabled"}
            if uri.path == "/v1/external-tracks/search":
                page, size = parse_page(one("page", "1"), one("pageSize", "12"))
                return 200, external_source.search_page(one("q"), page, size)
            if q:
                raise ProviderInputError("Unexpected external recording options")
            recording = external_source.playback(uri.path[len("/v1/external-tracks/"):])
            return (200, recording) if recording else (404, {"error": "Recording not available"})
        if uri.path == "/v1/open-tracks/search":
            adapter = getattr(source, "audio_fallback", None)
            if adapter is None:
                return 503, {"error": "Open catalog is not configured"}
            public_domain = "rights" in q
            if public_domain and one("rights") != "public-domain":
                raise ProviderInputError("Invalid open catalog rights filter")
            if "page" in q or "pageSize" in q:
                page, size = parse_page(one("page", "1"), one("pageSize", "12"))
                return 200, adapter.search_public_page(one("q"), page=page, size=size, public_domain_only=public_domain)
            if public_domain:
                return 200, adapter.search_public(one("q"), public_domain_only=True)
            return 200, adapter.search_public(one("q"))
        if uri.path.startswith("/v1/open-tracks/"):
            if q:
                raise ProviderInputError("Unexpected open recording options")
            adapter = getattr(source, "audio_fallback", None)
            if adapter is None:
                return 503, {"error": "Open catalog is not configured"}
            recording = adapter.playback_public(uri.path[len("/v1/open-tracks/"):])
            return (200, recording) if recording else (404, {"error": "Open recording is not available"})
        if uri.path == "/v1/search":
            if "page" in q or "pageSize" in q:
                page, size = parse_page(one("page", "1"), one("pageSize", "12"))
                return 200, source.search_page(one("q"), one("filter", None), page, size)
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
            return 200, source.artist_releases(uri.path[len("/v1/artist-releases/"):], one("kind"))
        if uri.path.startswith("/v1/playback/"):
            video = uri.path[len("/v1/playback/"):]
            if dual_only and one("guest") != "1":
                if not re.fullmatch(r"[A-Za-z0-9_-]{11}", video):
                    raise ProviderInputError("Invalid recording identity")
                if external_source is not None and external_source.has_recording_link(video):
                    return 200, external_source.linked_playback(video)
                return 200, {"provider":"addon","videoId":video,"mode":"publisher_audio",
                             "status":"DUAL_ENGINE_UNMAPPED","streamVerified":False,
                             "offlineAuthorized":False}
            if one("open-audio") == "1":
                if cached_recording is not None:
                    return 200, source.open_audio_playback(video, cached_details=cached_recording)
                return 200, source.open_audio_playback(video)
            if one("guest") == "1":
                return 200, source.guest_playback(video)
            if not q and external_source is not None and getattr(external_source, "has_recording_link", lambda _: False)(video):
                return 200, external_source.linked_playback(video)
            if not q and (master := publisher_playback(recording_grants, video)):
                return 200, master
            try:
                return 200, source.playback(video) if source.direct_audio else source.guest_playback(video)
            except PermissionError:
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
        status = _upstream_http_status(error)
        if status == 429:
            return 429, {"error": "Music provider rate limited the request."}
        if status == 503:
            return 503, {"error": "Music provider is temporarily unavailable."}
        if status == 504:
            return 504, {"error": "Music provider timed out. Retry this request."}
        try:
            capture_gateway_error(error, route_category="upstream")
        except Exception:
            pass
        return 502, {"error": "External music request failed" if uri.path.startswith("/v1/external-tracks/") else
                     "Open music request failed" if uri.path.startswith("/v1/open-tracks/") else "YouTube Music request failed"}


def _json_default(item):
    if dataclasses.is_dataclass(item):
        return dataclasses.asdict(item)
    if hasattr(item, "model_dump"):
        return item.model_dump()
    raise TypeError("Not JSON serializable")


_LOOPBACK_HOST = re.compile(r"^(?:127\.0\.0\.1|localhost)(?::[0-9]{1,5})?$", re.I)
_ALLOWED_ORIGINS = {
    "http://127.0.0.1:5173", "http://localhost:5173",
    "http://127.0.0.1:8765", "http://localhost:8765",
}


class GatewayMetrics:
    def __init__(self):
        self.lock = Lock()
        self.total = 0
        self.by_status: dict[int, int] = {}
        self.cache_hits = 0
        self.cache_misses = 0

    def record(self, status: int, *, cache_hit: bool = False) -> None:
        with self.lock:
            self.total += 1
            self.by_status[status] = self.by_status.get(status, 0) + 1
            if cache_hit:
                self.cache_hits += 1
            else:
                self.cache_misses += 1

    def snapshot(self) -> dict:
        with self.lock:
            return {
                "requestsTotal": self.total,
                "byStatus": dict(self.by_status),
                "cacheHits": self.cache_hits,
                "cacheMisses": self.cache_misses,
            }


def make_handler(source: YTMusicSource, *,
                 playback_source: YTMusicSource | None = None,
                 recording_grants: dict[str, RecordingGrant] | None = None,
                 max_upstream: int = 8,
                 max_response_bytes: int = 3_000_000,
                 requests_per_minute: int = 120,
                 request_burst: int = 30,
                 event_sink=None, shared_budget=None, identity=None, account_budget=None, require_account=False,
                 external_source=None, dual_only=False):
    if dual_only and (external_source is None or not getattr(external_source, 'recording_links', None)):
        raise ValueError('Dual-only playback requires verified recording links')
    if type(max_upstream) is not int or not 1 <= max_upstream <= 32:
        raise ValueError("max_upstream must be between 1 and 32")
    if type(max_response_bytes) is not int or not 65536 <= max_response_bytes <= 8_000_000:
        raise ValueError("max_response_bytes must be between 65536 and 8000000")
    slots = BoundedSemaphore(max_upstream)
    # One refresh may borrow otherwise available upstream capacity. With one
    # slot the foreground must keep exclusive use, so disable stale serving.
    cache = PublicMetadataCache(
        max_item_bytes=min(750_000, max_response_bytes),
        stale_seconds=120 if max_upstream > 1 else 0,
    )
    shared_calls = PublicSharedCalls(capacity=max_upstream)
    metrics = GatewayMetrics()
    budget = shared_budget if shared_budget is not None else RequestBudget(requests_per_minute, request_burst)
    circuit = CircuitBreaker(failure_threshold=5, recovery_timeout=30.0)
    archive_circuit = CircuitBreaker(failure_threshold=5, recovery_timeout=30.0)
    external_circuit = CircuitBreaker(failure_threshold=5, recovery_timeout=30.0)

    def request_upstream(target):
        # Standalone Archive discovery/playback does not depend on YouTube.
        # Keep the shared request budget and concurrency cap, but isolate
        # provider failure and recovery state in both directions.
        path = urlsplit(target).path
        cached_recording = None
        # A previously confirmed public recording identity lets the open
        # provider resolve audio without contacting an unhealthy primary.
        if not dual_only and isinstance(source, YTMusicSource) and re.fullmatch(r"/v1/playback/[A-Za-z0-9_-]{11}", path):
            if urlsplit(target).query == "open-audio=1":
                cached_recording = source.cached_recording_details(path.rsplit("/", 1)[-1])
        active_circuit = (external_circuit if path.startswith("/v1/external-tracks/") else
                          archive_circuit if path.startswith("/v1/open-tracks/") or cached_recording is not None else circuit)
        # Registry sources own their independent admission and cooldown state.
        # The outer shared circuit must not suppress healthy siblings.
        if path.startswith("/v1/playback/") and (dual_only or (
            not urlsplit(target).query and external_source is not None and
            getattr(external_source, "has_recording_link", lambda _: False)(path.rsplit("/", 1)[-1]))):
            if urlsplit(target).query != "guest=1":
                return dispatch(source,target,recording_grants=recording_grants,external_source=external_source,dual_only=dual_only)
        if path.startswith("/v1/external-tracks/") and hasattr(external_source,"stats"):
            return dispatch(source,target,recording_grants=recording_grants,external_source=external_source)
        if not active_circuit.allow():
            return 503, {"error": "Music provider circuit open. Retry shortly."}
        try:
            status, result = dispatch(source, target, recording_grants=recording_grants,
                                      cached_recording=cached_recording, external_source=external_source, dual_only=dual_only)
            if status == 200:
                active_circuit.record_success()
            elif status >= 500 or status == 429:
                active_circuit.record_failure()
            else:
                active_circuit.release_probe()
            return status, result
        except Exception:
            active_circuit.record_failure()
            return 500, {"error": "Unexpected gateway error"}

    def resolve_foreground(target):
        # Recheck after claiming leadership: a just-completed request may
        # have populated the cache between the original lookup and claim.
        cached = cache.get(target)
        if cached is not None:
            return 200, cached
        if not slots.acquire(blocking=False):
            return 503, {"error": "Music gateway is busy. Retry shortly."}
        try:
            status, result = request_upstream(target)
            if status == 200:
                cache.put(target, result)
            return status, result
        finally:
            slots.release()

    def refresh_public_metadata(target):
        if not cache.refreshable(target) or not slots.acquire(blocking=False):
            return None
        try:
            status, result = request_upstream(target)
            if status != 200:
                return False
            return True if cache.put(target, result, only_if_stale=True) else None
        finally:
            slots.release()

    discovery_jobs = DiscoveryRefreshQueue(refresh_public_metadata)

    def quota_status():
        try:
            return 0 if budget.allow() else 429
        except QuotaUnavailable:
            return 503

    if require_account and (identity is None or account_budget is None):
        raise ValueError("Required account enforcement needs identity and Redis")
    auth_slots = BoundedSemaphore(8)
    def account_status(token):
        if token is None:
            return 401 if require_account else 0
        if identity is None or account_budget is None:
            return 503
        if not auth_slots.acquire(blocking=False):
            return 503
        try:
            account = identity.verify(token)
            if account is None:
                return 401
            return 0 if account_budget.allow(account) else 429
        except (AuthUnavailable, QuotaUnavailable):
            return 503
        finally:
            auth_slots.release()

    class Handler(BaseHTTPRequestHandler):
        close_discovery_jobs = staticmethod(discovery_jobs.close)

        def _deny_method(self):
            body = b'{"error":"Method not allowed"}'
            self.send_response(405)
            self.send_header("Allow", "GET")
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Length", str(len(body)))
            try:
                self.end_headers()
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                self.close_connection = True

        def do_POST(self):  # noqa: N802
            self._deny_method()

        def do_PUT(self):  # noqa: N802
            self._deny_method()

        def do_PATCH(self):  # noqa: N802
            self._deny_method()

        def do_DELETE(self):  # noqa: N802
            self._deny_method()

        def do_HEAD(self):  # noqa: N802
            self._deny_method()

        def do_OPTIONS(self):  # noqa: N802
            self._deny_method()

        def do_GET(self):  # noqa: N802
            started = monotonic()
            request_id = uuid4().hex
            limited = False
            host = self.headers.get("Host", "")
            origin = self.headers.get("Origin")
            fetch_site = self.headers.get("Sec-Fetch-Site", "").lower()
            busy = False
            cache_hit = False
            path = urlsplit(self.path).path

            if not _LOOPBACK_HOST.fullmatch(host) or (
                origin is not None and origin not in _ALLOWED_ORIGINS
            ) or fetch_site == "cross-site":
                status, result = 403, {"error": "Loopback-only request denied"}
            elif len(self.path) > 1200:
                status, result = 414, {"error": "Request URL too long"}
            elif path == "/health":
                status, result = dispatch(source, self.path)
                if shared_budget is not None and status == 200:
                    quota_ready = shared_budget.ready()
                    result = {**result, "ok": quota_ready, "quotaShared": True, "quotaReady": quota_ready,
                              "accountQuotaConfigured": identity is not None and account_budget is not None}
                    if not quota_ready:
                        busy = True
                        status = 503
            elif path == "/ready":
                if self.path != "/ready":
                    status, result = 400, {"error": "Invalid readiness request"}
                elif shared_budget is not None and not shared_budget.ready():
                    busy = True
                    status, result = 503, {"ready": False, "reason": "shared_quota_unavailable", "providerVerified": False}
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
            elif path == "/metrics":
                status, result = 200, {
                    "ok": True,
                    "gateway": "breezze-public-metadata",
                    "metrics": metrics.snapshot(),
                    "connections": self.server.connection_stats() if hasattr(self.server, "connection_stats") else None,
                    "cache": cache.stats(),
                    "discoveryRefresh": discovery_jobs.stats(),
                    "publicSharedCalls": shared_calls.stats(),
                    "quota": {
                        "limit": budget.limit(),
                        "remaining": budget.remaining(),
                        "shared": shared_budget is not None,
                    },
                    "circuit": circuit.snapshot(),
                    "providerCircuits": {"ytmusicapi": circuit.snapshot(),
                                         "internet_archive": archive_circuit.snapshot()},
                }
            elif path == "/v1/catalog-status":
                status, result = dispatch(
                    source, self.path,
                    recording_grants=recording_grants,
                    cache_stats=cache.stats(), external_source=external_source, dual_only=dual_only,
                )
            elif (quota := quota_status()):
                limited = quota == 429
                busy = quota == 503
                status, result = quota, {"error": "Gateway request limit reached. Retry shortly." if limited else "Shared quota unavailable. Retry shortly."}
            elif (account_code := account_status(self.headers.get("X-Breezze-Session"))):
                status = account_code
                result = {"error": {401: "Sign in to continue.", 429: "Account request limit reached. Retry shortly.", 503: "Account verification temporarily unavailable."}[status]}
            elif path == "/v1/publisher-tracks/search":
                status, result = dispatch(source, self.path, recording_grants=recording_grants)
            elif (not dual_only and self.path.startswith("/v1/playback/") and
                  not (external_source is not None and getattr(external_source, "has_recording_link", lambda _: False)(self.path[len("/v1/playback/"):])) and
                  (master := publisher_playback(recording_grants, self.path[len("/v1/playback/"):]))):
                status, result = 200, master
            elif (cached := cache.lookup(self.path, allow_stale=True)) is not None:
                result, stale = cached
                status = 200
                cache_hit = True
                if stale:
                    discovery_jobs.submit(self.path)
            else:
                status, result = shared_calls.run(self.path, lambda: resolve_foreground(self.path))
                busy = status == 503

            try:
                raw = json.dumps(result, default=_json_default, ensure_ascii=False).encode()
                if len(raw) > max_response_bytes:
                    status, raw = 502, b'{"error":"Provider response exceeds safe size limit"}'
            except (ValueError, TypeError, RecursionError, OverflowError):
                status, raw = 502, b'{"error":"Invalid provider response"}'

            metrics.record(status, cache_hit=cache_hit)

            if event_sink is not None:
                event = request_event(self.path, status, monotonic() - started, request_id)
                event_sink(event)
                if status >= 500:
                    event_sink({**event, "event": "gateway_exception",
                                "error_code": "GATEWAY_HTTP_" + str(status)})

            self.send_response(status)
            self.send_header("X-Request-ID", request_id)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")

            try:
                self.send_header("X-RateLimit-Limit", str(budget.limit()))
                self.send_header("X-RateLimit-Remaining", str(budget.remaining()))
            except Exception:
                pass

            if busy or status in (429, 503, 504):
                self.send_header("Retry-After", str(budget.retry_after) if limited else ("3" if status == 429 else "1"))

            self.send_header("Content-Length", str(len(raw)))
            try:
                self.end_headers()
                self.wfile.write(raw)
            except (BrokenPipeError, ConnectionResetError):
                self.close_connection = True

        def log_message(self, fmt, *args):
            pass
    return Handler


def main():
    try:
        init_sentry()
    except Exception:
        pass
    port = int(os.getenv("BREEZZE_GATEWAY_PORT", "8765"))
    if not 1 <= port <= 65535:
        raise SystemExit("Invalid port")
    host = "127.0.0.1"
    if os.getenv("BREEZZE_GATEWAY_HOST", host) not in (host, "localhost"):
        raise SystemExit("Public binding is disabled for the unauthenticated gateway")
    direct = os.getenv("BREEZZE_EXPERIMENTAL_DIRECT_AUDIO", "1") == "1"
    from ytmusicapi import YTMusic
    public_client = YTMusic()
    if os.getenv("BREEZZE_NATIVE_GUEST_DISCOVERY", "0") == "1":
        from .native_guest import NativeFirstPublicClient, NativeGuestDiscovery
        public_client = NativeFirstPublicClient(NativeGuestDiscovery(), public_client)
    from .open_audio import InternetArchiveAudioSource
    public_source = YTMusicSource(
        public_client, direct_audio=direct, audio_fallback=InternetArchiveAudioSource(),
    )
    redis_client = None
    try:
        max_connections = int(os.getenv("BREEZZE_GATEWAY_MAX_CONNECTIONS", "96"))
        max_upstream = int(os.getenv("BREEZZE_GATEWAY_MAX_UPSTREAM", "8"))
        max_response_bytes = int(os.getenv("BREEZZE_GATEWAY_MAX_RESPONSE_BYTES", "3000000"))
        per_minute = int(os.getenv("BREEZZE_GATEWAY_REQUESTS_PER_MINUTE", "120"))
        burst = int(os.getenv("BREEZZE_GATEWAY_REQUEST_BURST", "30"))
        if not 4 <= max_connections <= 256:
            raise ValueError("Invalid gateway connection limit")
        redis_url = os.getenv("BREEZZE_QUOTA_REDIS_URL", "")
        if os.getenv("BREEZZE_REQUIRE_SHARED_QUOTA", "0") == "1" and not redis_url:
            raise ValueError("Shared quota is required")
        redis_client = create_gateway_redis_client(redis_url, max_connections) if redis_url else None
        shared = RedisRequestBudget(redis_url, per_minute, burst, client=redis_client) if redis_client else None
        auth_url = os.getenv("BREEZZE_ACCOUNT_AUTH_URL", "")
        auth_key = os.getenv("BREEZZE_ACCOUNT_AUTH_KEY", "")
        identity = SupabaseIdentity(auth_url, auth_key) if auth_url and auth_key else None
        account_budget = RedisRequestBudget(redis_url, 60, 12, namespace="breezze:account:v1", client=redis_client) if identity and redis_client else None
        external_source = None
        approved_addon = os.getenv("BREEZZE_APPROVED_ADDON_CONFIG", "")
        if approved_addon:
            from .addon_registry import AddonRegistry
            external_source = AddonRegistry(json.loads(approved_addon))
        engine_mode = os.getenv("BREEZZE_AUDIO_ENGINE", "compatible")
        if engine_mode not in ("compatible", "dual-only"):
            raise ValueError("Invalid audio engine mode")
        handler = make_handler(
            public_source, max_upstream=max_upstream, external_source=external_source,
            dual_only=engine_mode == "dual-only",
            recording_grants=load_recording_grants(os.getenv(
                "BREEZZE_RECORDING_GRANTS_FILE", str(Path(__file__).with_name("publisher_recordings.json"))
            )),
            max_response_bytes=max_response_bytes,
            requests_per_minute=per_minute,
            request_burst=burst,
            shared_budget=shared,
            identity=identity, account_budget=account_budget,
            require_account=os.getenv("BREEZZE_REQUIRE_ACCOUNT", "0") == "1",
            event_sink=lambda event: print(json.dumps(event), file=sys.stderr, flush=True),
        )
    except (OSError, ValueError):
        if redis_client is not None:
            redis_client.close()
        raise SystemExit("Invalid gateway limits or publisher recording grant file") from None
    try:
        httpd = BoundedHTTPServer((host, port), handler, max_connections=max_connections)
    except (OSError, ValueError):
        handler.close_discovery_jobs()
        if redis_client is not None:
            redis_client.close()
        raise SystemExit("Invalid gateway connection limits or bind address") from None
    print(f"Breezze public music gateway listening at http://{host}:{port} (public catalog, no media storage)")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        handler.close_discovery_jobs()
        httpd.server_close()
        if redis_client is not None:
            redis_client.close()


if __name__ == "__main__":
    main()
