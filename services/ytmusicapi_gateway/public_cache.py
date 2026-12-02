"""Short-lived, bounded cache for PUBLIC catalog metadata only.

This is an in-memory loopback development optimization, not licensed streaming
storage, personal listening history, media bytes, cookies or DRM credentials.
"""
from collections import OrderedDict
from threading import Lock
from time import monotonic
from urllib.parse import urlsplit
import json
import os


PUBLIC_ROUTES = frozenset({
    "/v1/home", "/v1/explore", "/v1/charts", "/v1/moods",
})


def public_metadata_key(target: str) -> str | None:
    """Cache only a small allowlist; never cache playback, search or profiles.

    Mood shelves under /v1/moods/<id> are pure public discovery and safe to cache
    when they carry no query string. Search, suggestions, playback, queue,
    artist/album pages and any path with a query stay uncacheable.
    """
    if not isinstance(target, str) or len(target) > 400:
        return None
    uri = urlsplit(target)
    if uri.fragment or uri.scheme or uri.netloc:
        return None
    if uri.query:
        # Even public routes with query (e.g. /v1/home?limit=) stay uncached
        # for maximum safety and simplicity.
        return None
    if uri.path in PUBLIC_ROUTES:
        return target
    # Safe pure public mood shelves only.
    if uri.path.startswith("/v1/moods/") and len(uri.path) > len("/v1/moods/") and "/" not in uri.path[len("/v1/moods/"):]:
        return target
    return None


class PublicMetadataCache:
    def __init__(self, ttl_seconds: float | None = None, max_entries: int = 32,
                 max_item_bytes: int = 750_000):
        if ttl_seconds is None:
            try:
                ttl_seconds = float(os.getenv("BREEZZE_PUBLIC_CACHE_TTL", "45"))
            except (TypeError, ValueError):
                ttl_seconds = 45.0
        if not (0 < ttl_seconds <= 600) or not (1 <= max_entries <= 128):
            raise ValueError("Invalid public metadata cache limits")
        if not 1024 <= max_item_bytes <= 1_500_000:
            raise ValueError("Invalid cache item size limit")
        self.ttl = ttl_seconds
        self.capacity = max_entries
        self.max_item_bytes = max_item_bytes
        self.entries: OrderedDict[str, tuple[float, object]] = OrderedDict()
        self.lock = Lock()
        self.hits = 0
        self.misses = 0
        self.puts = 0
        self.evictions = 0

    def get(self, target: str):
        key = public_metadata_key(target)
        if key is None:
            return None
        with self.lock:
            entry = self.entries.get(key)
            if entry is None:
                self.misses += 1
                return None
            expiry, result = entry
            if expiry <= monotonic():
                self.entries.pop(key, None)
                self.misses += 1
                return None
            self.entries.move_to_end(key)
            self.hits += 1
            return result

    def put(self, target: str, result: object) -> None:
        key = public_metadata_key(target)
        if key is None:
            return
        try:
            data = json.dumps(result, ensure_ascii=False)
        except (TypeError, ValueError):
            return
        if len(data.encode("utf-8")) > self.max_item_bytes:
            return
        with self.lock:
            self.entries[key] = (monotonic() + self.ttl, result)
            self.entries.move_to_end(key)
            self.puts += 1
            while len(self.entries) > self.capacity:
                self.entries.popitem(last=False)
                self.evictions += 1

    def stats(self) -> dict:
        """Aggregate counters only; never expose keys, values or user data."""
        with self.lock:
            return {
                "entries": len(self.entries),
                "capacity": self.capacity,
                "ttlSeconds": self.ttl,
                "hits": self.hits,
                "misses": self.misses,
                "puts": self.puts,
                "evictions": self.evictions,
                "hitRatio": round(self.hits / max(1, self.hits + self.misses), 4),
            }
