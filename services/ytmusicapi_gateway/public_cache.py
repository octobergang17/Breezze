"""Short-lived, bounded cache for PUBLIC catalog metadata only.

This is an in-memory loopback development optimization, not licensed streaming
storage, personal listening history, media bytes, cookies or DRM credentials.
"""
from collections import OrderedDict
from threading import Lock
from time import monotonic
from urllib.parse import urlsplit
import json


PUBLIC_ROUTES = frozenset({
    "/v1/home", "/v1/explore", "/v1/charts", "/v1/moods",
})


def public_metadata_key(target: str) -> str | None:
    """Cache only a small allowlist; never cache playback, search or profiles."""
    if not isinstance(target, str) or len(target) > 400:
        return None
    uri = urlsplit(target)
    if uri.path not in PUBLIC_ROUTES:
        return None
    if uri.fragment or uri.scheme or uri.netloc:
        return None
    return target


class PublicMetadataCache:
    def __init__(self, ttl_seconds: float = 45.0, max_entries: int = 32,
                 max_item_bytes: int = 750_000):
        if not (0 < ttl_seconds <= 600) or not (1 <= max_entries <= 128):
            raise ValueError("Invalid public metadata cache limits")
        if not 1024 <= max_item_bytes <= 1_500_000:
            raise ValueError("Invalid cache item size limit")
        self.ttl = ttl_seconds
        self.capacity = max_entries
        self.max_item_bytes = max_item_bytes
        self.entries: OrderedDict[str, tuple[float, object]] = OrderedDict()
        self.lock = Lock()

    def get(self, target: str):
        key = public_metadata_key(target)
        if key is None:
            return None
        with self.lock:
            entry = self.entries.get(key)
            if entry is None:
                return None
            expiry, result = entry
            if expiry <= monotonic():
                self.entries.pop(key, None)
                return None
            self.entries.move_to_end(key)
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
            while len(self.entries) > self.capacity:
                self.entries.popitem(last=False)
