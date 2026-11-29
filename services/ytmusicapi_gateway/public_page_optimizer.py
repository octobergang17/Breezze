"""Bounded, thread-safe public-page optimizer for Breezze.

Only fixed, anonymous, public navigation shelves may use this cache.
Never store search text, user history, playback URLs, authentication material,
signed media descriptors, or a person's private collection.
"""
from __future__ import annotations

from collections import OrderedDict
from copy import deepcopy
import json
import re
from threading import Event, Lock
from time import monotonic
from typing import Any, Callable


class PublicPageUnavailable(RuntimeError):
    """Signal a temporary anonymous-page outage to the safe public fallback."""


class PublicPageOptimizer:
    def __init__(
        self, *, ttl: float = 45.0, capacity: int = 12,
        max_item_bytes: int = 600_000, failure_limit: int = 3,
        cooldown: float = 25.0, join_timeout: float = 9.0,
        clock: Callable[[], float] = monotonic,
    ):
        if not (0 < ttl <= 300 and 1 <= capacity <= 64 and
                1024 <= max_item_bytes <= 1_000_000 and
                2 <= failure_limit <= 10 and 1 <= cooldown <= 300 and
                1 <= join_timeout <= 30):
            raise ValueError("Invalid public-page optimizer bounds")
        self.ttl = ttl
        self.capacity = capacity
        self.max_item_bytes = max_item_bytes
        self.failure_limit = failure_limit
        self.cooldown = cooldown
        self.join_timeout = join_timeout
        self.clock = clock
        self._lock = Lock()
        self._cache: OrderedDict[str, tuple[float, Any]] = OrderedDict()
        self._pending: dict[str, Event] = {}
        self._failures: dict[str, int] = {}
        self._blocked_until: dict[str, float] = {}
        self._hits = 0
        self._misses = 0
        self._joined = 0
        self._skipped = 0
        self._upstream_failures = 0

    def snapshot(self) -> dict[str, int]:
        """Aggregate counts only; no request IDs, query strings or raw responses."""
        with self._lock:
            return {
                "cacheHits": self._hits,
                "cacheMisses": self._misses,
                "coalescedRequests": self._joined,
                "circuitSkips": self._skipped,
                "upstreamFailures": self._upstream_failures,
                "cachedPublicPages": len(self._cache),
            }

    def run(self, key: str, operation: Callable[[], Any]) -> Any:
        """Read-through cache, per-public-page singleflight and cooldown breaker.

        A concurrent request joins at most one producer for a bounded period.
        If the producer failed or could not cache its result, a caller gets a
        controlled transient error and may use the existing public fallback.
        """
        if not isinstance(key, str) or not re.fullmatch(r"public:[A-Z]{2}:FEmusic_(?:home|explore|charts|moods_and_genres)", key):
            raise ValueError("Only bounded public navigation keys can be cached")
        if not callable(operation):
            raise TypeError("Missing public read operation")

        with self._lock:
            now = self.clock()
            entry = self._cache.get(key)
            if entry is not None:
                expires, data = entry
                if now < expires:
                    self._cache.move_to_end(key)
                    self._hits += 1
                    return deepcopy(data)
                del self._cache[key]
            if now < self._blocked_until.get(key, 0):
                self._skipped += 1
                raise PublicPageUnavailable("Public page circuit cooling down")
            pending = self._pending.get(key)
            if pending is None:
                pending = Event()
                self._pending[key] = pending
                producer = True
                self._misses += 1
            else:
                producer = False
                self._joined += 1

        if not producer:
            if not pending.wait(self.join_timeout):
                raise PublicPageUnavailable("Public page request still in progress")
            with self._lock:
                entry = self._cache.get(key)
                if entry is not None and self.clock() < entry[0]:
                    self._hits += 1
                    return deepcopy(entry[1])
            raise PublicPageUnavailable("Public page request unavailable")

        try:
            payload = operation()
            if not isinstance(payload, (dict, list)) or (
                    isinstance(payload, dict) and isinstance(payload.get("error"), dict)):
                raise PublicPageUnavailable("Invalid public page response")
            # Only small public pages qualify for caching. Size limits apply
            # independently of the upstream HTTP response-size ceiling.
            try:
                encoded = json.dumps(payload, ensure_ascii=False)
            except (TypeError, ValueError, OverflowError, RecursionError):
                encoded = ""
            cacheable = bool(encoded) and len(encoded.encode("utf-8")) <= self.max_item_bytes
        except Exception:
            with self._lock:
                self._upstream_failures += 1
                count = self._failures.get(key, 0) + 1
                self._failures[key] = count
                if count >= self.failure_limit:
                    self._blocked_until[key] = self.clock() + self.cooldown
                    self._failures[key] = 0
                self._pending.pop(key, None)
                pending.set()
            raise
        with self._lock:
            self._failures.pop(key, None)
            self._blocked_until.pop(key, None)
            if cacheable:
                self._cache[key] = (self.clock() + self.ttl, deepcopy(payload))
                self._cache.move_to_end(key)
                while len(self._cache) > self.capacity:
                    self._cache.popitem(last=False)
            self._pending.pop(key, None)
            pending.set()
        return payload
