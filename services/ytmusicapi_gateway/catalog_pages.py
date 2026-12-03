"""Bounded paging of public catalog metadata, never a media or profile cache."""
from __future__ import annotations

from collections import OrderedDict
from collections.abc import Callable
from concurrent.futures import Future
import hashlib
import hmac
import json
import re
from secrets import token_bytes
from threading import Lock
from time import monotonic
from typing import Any

MAX_PAGE = 50
MAX_PAGE_SIZE = 24
YT_WINDOW = 60


def parse_page(page: str, size: str) -> tuple[int, int]:
    if not re.fullmatch(r"[1-9][0-9]?", page) or not re.fullmatch(r"[1-9][0-9]?", size):
        raise ValueError("Invalid catalog page")
    page_num, page_size = int(page), int(size)
    if page_num > MAX_PAGE or page_size > MAX_PAGE_SIZE:
        raise ValueError("Catalog page outside bounds")
    return page_num, page_size


def page_envelope(results: list, page: int, size: int, has_more: bool) -> dict:
    return {"results": results, "page": page, "pageSize": size,
            "nextPage": page + 1 if has_more and page < MAX_PAGE else None}


class PublicCatalogSnapshot:
    """Short-lived, per-replica snapshots and per-key singleflight.

    No raw search terms in keys, counters, or logs. No persistent state.
    The caller may rebuild a public window after eviction or replica failover.
    """

    def __init__(self, *, clock: Callable[[], float] = monotonic,
                 ttl: float = 90, capacity: int = 24) -> None:
        self._clock, self._ttl, self._capacity = clock, ttl, capacity
        self._secret = token_bytes(32)
        self._lock = Lock()
        self._entries: OrderedDict[bytes, tuple[float, Any]] = OrderedDict()
        self._flights: dict[bytes, Future] = {}

    def read(self, parts: tuple[str, ...], fetch: Callable[[], Any]) -> Any:
        key = hmac.digest(self._secret, json.dumps(parts).encode(), hashlib.sha256)
        with self._lock:
            now = self._clock()
            for stale in [k for k, (expires, _) in self._entries.items() if expires <= now]:
                del self._entries[stale]
            cached = self._entries.get(key)
            if cached is not None:
                self._entries.move_to_end(key)
                return cached[1]
            flight = self._flights.get(key)
            leader = flight is None
            if leader:
                flight = self._flights[key] = Future()
        if not leader:
            return flight.result(timeout=12)
        try:
            data = fetch()
            if isinstance(data, (list, dict)) and len(json.dumps(data, ensure_ascii=False).encode()) <= 512_000:
                with self._lock:
                    self._entries[key] = (self._clock() + self._ttl, data)
                    self._entries.move_to_end(key)
                    while len(self._entries) > self._capacity:
                        self._entries.popitem(last=False)
            flight.set_result(data)
            return data
        except Exception as error:
            flight.set_exception(error)
            raise
        finally:
            with self._lock:
                self._flights.pop(key, None)
