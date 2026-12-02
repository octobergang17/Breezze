"""Bounded process-wide protection and redacted request events for loopback use."""
from math import ceil
from threading import Lock
from time import monotonic
from datetime import datetime, timezone


class RequestBudget:
    """Token bucket with constant memory; never trust client-supplied IP headers."""
    def __init__(self, per_minute=120, burst=30, *, clock=monotonic):
        if type(per_minute) is not int or not 1 <= per_minute <= 6000:
            raise ValueError("requests_per_minute must be 1..6000")
        if type(burst) is not int or not 1 <= burst <= min(per_minute, 600):
            raise ValueError("request_burst must be 1..min(requests_per_minute, 600)")
        self.rate = per_minute / 60
        self.burst = burst
        self.tokens = float(burst)
        self.clock = clock
        self.last = clock()
        self.lock = Lock()
        self.retry_after = max(1, ceil(1 / self.rate))

    def allow(self):
        with self.lock:
            now = self.clock()
            self.tokens = min(self.burst, self.tokens + max(0, now - self.last) * self.rate)
            self.last = now
            if self.tokens < 1:
                return False
            self.tokens -= 1
            return True


def request_event(target, status, duration, request_id):
    # Never log raw URLs, query strings, recording IDs, IPs or request headers.
    path = target.split("?", 1)[0]
    if path in ("/health", "/ready"):
        route = path[1:]
    elif path.startswith("/v1/playback/") or path.startswith("/v1/open-tracks/"):
        route = "playback_or_open_catalog"
    elif path.startswith("/v1/"):
        route = "catalog"
    else:
        route = "other"
    return {"event": "gateway_request", "timestamp": datetime.now(timezone.utc).isoformat(),
            "request_id": request_id, "route": route, "status": status,
            "duration_ms": round(max(0, duration) * 1000, 2)}
