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

    Exact public discovery routes may keep their (small) query string.
    Pure mood shelves under /v1/moods/<id> (no query) are also allowed.
    Search, suggestions, playback, queue, artist pages stay forever uncacheable.
    """
    if not isinstance(target, str) or len(target) > 400:
        return None
    uri = urlsplit(target)
    if uri.fragment or uri.scheme or uri.netloc:
        return None
    if uri.path in PUBLIC_ROUTES:
        return target
    # Safe pure public mood shelves (no query).
    if (uri.path.startswith("/v1/moods/")
            and len(uri.path) > len("/v1/moods/")
            and "/" not in uri.path[len("/v1/moods/"):]
            and not uri.query):
        return target
    return None


class PublicMetadataCache:
    def __init__(self, ttl_seconds: float | None = None, max_entries: int = 32,
                 max_item_bytes: int = 750_000, stale_seconds: float = 0):
        if ttl_seconds is None:
            try:
                ttl_seconds = float(os.getenv("BREEZZE_PUBLIC_CACHE_TTL", "45"))
            except (TypeError, ValueError):
                ttl_seconds = 45.0
        if not (0 < ttl_seconds <= 600) or not (1 <= max_entries <= 128):
            raise ValueError("Invalid public metadata cache limits")
        if not 1024 <= max_item_bytes <= 1_500_000:
            raise ValueError("Invalid cache item size limit")
        if not 0 <= stale_seconds <= 300:
            raise ValueError("Invalid public metadata stale window")
        self.ttl = ttl_seconds
        self.stale_seconds = stale_seconds
        self.capacity = max_entries
        self.max_item_bytes = max_item_bytes
        self.entries: OrderedDict[str, tuple[float, object]] = OrderedDict()
        self.lock = Lock()
        self.hits = 0
        self.stale_hits = 0
        self.misses = 0
        self.puts = 0
        self.evictions = 0

    def get(self, target: str):
        entry = self.lookup(target, allow_stale=False)
        return entry[0] if entry is not None else None

    def lookup(self, target: str, *, allow_stale: bool):
        """Return (result, stale); expired data is never served after its grace window."""
        key = public_metadata_key(target)
        if key is None:
            return None
        with self.lock:
            entry = self.entries.get(key)
            if entry is None:
                self.misses += 1
                return None
            expiry, result = entry
            now = monotonic()
            stale = expiry <= now
            if stale and (not allow_stale or expiry + self.stale_seconds <= now):
                if expiry + self.stale_seconds <= now:
                    self.entries.pop(key, None)
                self.misses += 1
                return None
            self.entries.move_to_end(key)
            self.hits += 1
            if stale:
                self.stale_hits += 1
            return result, stale

    def refreshable(self, target: str) -> bool:
        with self.lock:
            entry = self.entries.get(target)
            if entry is None:
                return False
            expiry, _ = entry
            return expiry <= monotonic() < expiry + self.stale_seconds

    def put(self, target: str, result: object, *, only_if_stale=False) -> bool:
        key = public_metadata_key(target)
        if key is None:
            return False
        try:
            data = json.dumps(result, ensure_ascii=False)
        except (TypeError, ValueError):
            return False
        if len(data.encode("utf-8")) > self.max_item_bytes:
            return False
        with self.lock:
            now = monotonic()
            if only_if_stale:
                entry = self.entries.get(key)
                if entry is None or entry[0] > now:
                    # A foreground request (or eviction) superseded this work.
                    return False
            self.entries[key] = (now + self.ttl, result)
            self.entries.move_to_end(key)
            self.puts += 1
            while len(self.entries) > self.capacity:
                self.entries.popitem(last=False)
                self.evictions += 1
            return True

    def stats(self) -> dict:
        """Aggregate counters only; never expose keys, values or user data."""
        with self.lock:
            return {
                "entries": len(self.entries),
                "capacity": self.capacity,
                "ttlSeconds": self.ttl,
                "hits": self.hits,
                "staleHits": self.stale_hits,
                "staleSeconds": self.stale_seconds,
                "misses": self.misses,
                "puts": self.puts,
                "evictions": self.evictions,
                "hitRatio": round(self.hits / max(1, self.hits + self.misses), 4),
            }
