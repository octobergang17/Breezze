"""Bounded in-flight coalescing for public catalog metadata.

Adapted from BitChord SharedCalls.kt (GPL-3.0), upstream revision
06b658585891248bb7dafa117000b22540a96673. Copyright BitChord contributors.
Modified 2026-12-07 for synchronous Python, bounded waiters and no completed
cache: PublicMetadataCache owns TTL and admission separately.
"""
from dataclasses import dataclass, field
from threading import Event, Lock

from .public_cache import public_metadata_key


@dataclass
class _Flight:
    done: Event = field(default_factory=Event)
    result: tuple[int, object] | None = None


class PublicSharedCalls:
    def __init__(self, *, capacity=32, max_waiters=64, wait_seconds=5.0):
        if not 1 <= capacity <= 128 or not 1 <= max_waiters <= 128 or not 0 < wait_seconds <= 15:
            raise ValueError("Invalid shared call limits")
        self.capacity = capacity
        self.max_waiters = max_waiters
        self.wait_seconds = wait_seconds
        self._lock = Lock()
        self._active = {}
        self._waiting = 0
        self._leaders = self._joined = self._timeouts = self._rejected = 0

    def run(self, target, produce):
        """Return (status, result). No private target may enter the registry."""
        key = public_metadata_key(target)
        if key is None:
            return produce()
        with self._lock:
            flight = self._active.get(key)
            leader = flight is None
            if leader:
                if len(self._active) >= self.capacity:
                    self._rejected += 1
                    return 503, {"error": "Public catalog busy. Retry shortly."}
                flight = _Flight()
                self._active[key] = flight
                self._leaders += 1
            else:
                if self._waiting >= self.max_waiters:
                    self._rejected += 1
                    return 503, {"error": "Public catalog busy. Retry shortly."}
                self._waiting += 1
                self._joined += 1
        if not leader:
            try:
                if flight.done.wait(self.wait_seconds) and flight.result is not None:
                    return flight.result
                with self._lock:
                    self._timeouts += 1
                return 503, {"error": "Public catalog request still running. Retry shortly."}
            finally:
                with self._lock:
                    self._waiting -= 1
        try:
            flight.result = produce()
            return flight.result
        except Exception:
            flight.result = (500, {"error": "Unexpected gateway error"})
            return flight.result
        finally:
            with self._lock:
                self._active.pop(key, None)
                flight.done.set()

    def stats(self):
        with self._lock:
            return {"active": len(self._active), "waiting": self._waiting,
                    "leaders": self._leaders, "joined": self._joined,
                    "timeouts": self._timeouts, "rejected": self._rejected}
