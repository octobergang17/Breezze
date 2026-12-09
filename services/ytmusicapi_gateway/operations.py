"""Bounded process-wide protection and redacted request events for loopback use."""
from math import ceil, floor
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
        self.per_minute = per_minute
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

    def remaining(self) -> int:
        """Approximate tokens left for X-RateLimit-Remaining headers."""
        with self.lock:
            now = self.clock()
            tokens = min(self.burst, self.tokens + max(0, now - self.last) * self.rate)
            return max(0, floor(tokens))

    def limit(self) -> int:
        return self.per_minute


def request_event(target, status, duration, request_id):
    # Never log raw URLs, query strings, recording IDs, IPs or request headers.
    path = target.split("?", 1)[0]
    if path in ("/health", "/ready", "/metrics"):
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


class QuotaUnavailable(RuntimeError):
    """Shared quota backend unreachable; never silently fall back to local."""


class CircuitOpen(RuntimeError):
    """Upstream circuit is open; reject quickly instead of waiting on a failing provider."""


class CircuitBreaker:
    """Simple consecutive-failure circuit breaker for the music provider.

    States: closed -> open (after failure_threshold failures) -> half-open
    (after recovery_timeout) -> closed on success.
    """

    def __init__(self, failure_threshold: int = 5, recovery_timeout: float = 30.0,
                 *, clock=monotonic):
        if not 1 <= failure_threshold <= 100:
            raise ValueError("failure_threshold must be 1..100")
        if not 1.0 <= recovery_timeout <= 600.0:
            raise ValueError("recovery_timeout must be 1..600 seconds")
        self.failure_threshold = failure_threshold
        self.recovery_timeout = recovery_timeout
        self.clock = clock
        self.lock = Lock()
        self.failures = 0
        self.opened_at: float | None = None
        self.state = "closed"  # closed | open | half_open

    def allow(self) -> bool:
        with self.lock:
            if self.state == "closed":
                return True
            if self.state == "open":
                if self.clock() - (self.opened_at or 0) >= self.recovery_timeout:
                    self.state = "half_open"
                    return True
                return False
            # A single in-flight recovery probe owns half-open state.
            return False

    def release_probe(self) -> None:
        """Invalid or inconclusive request must not strand a half-open probe."""
        with self.lock:
            if self.state == "half_open":
                self.state = "open"
                self.opened_at = self.clock()

    def record_success(self) -> None:
        with self.lock:
            self.failures = 0
            self.opened_at = None
            self.state = "closed"

    def record_failure(self) -> None:
        with self.lock:
            self.failures += 1
            if self.state == "half_open" or self.failures >= self.failure_threshold:
                self.state = "open"
                self.opened_at = self.clock()

    def snapshot(self) -> dict:
        with self.lock:
            return {
                "state": self.state,
                "failures": self.failures,
                "failureThreshold": self.failure_threshold,
                "recoveryTimeoutSeconds": self.recovery_timeout,
            }


def create_gateway_redis_client(url, max_connections):
    """Create one bounded Redis pool sized for a gateway replica.

    Eight spare connections cover readiness and operator probes without
    starving admitted HTTP request workers. Global and account quotas should
    share this client rather than opening independent pools.
    """
    from redis import Redis
    if not isinstance(url, str) or not url.startswith(("redis://", "rediss://")):
        raise ValueError("Invalid shared quota URL")
    if type(max_connections) is not int or not 4 <= max_connections <= 256:
        raise ValueError("gateway max_connections must be 4..256")
    return Redis.from_url(url, socket_timeout=0.75,
                          socket_connect_timeout=0.75,
                          max_connections=max_connections + 8,
                          retry_on_timeout=False)


class RedisRequestBudget:
    """Atomic shared token bucket. All replicas use one namespace and Redis time."""
    SCRIPT = """
local now_parts = redis.call('TIME')
local now = tonumber(now_parts[1]) + tonumber(now_parts[2]) / 1000000
local rate = tonumber(ARGV[1])
local burst = tonumber(ARGV[2])
local prior = redis.call('HMGET', KEYS[1], 'tokens', 'last')
local tokens = math.min(burst, (tonumber(prior[1]) or burst) +
  math.max(0, now - (tonumber(prior[2]) or now)) * rate)
local allowed = 0
if tokens >= 1 then tokens = tokens - 1; allowed = 1 end
redis.call('HSET', KEYS[1], 'tokens', tostring(tokens), 'last', tostring(now))
redis.call('PEXPIRE', KEYS[1], math.ceil(2000 * burst / rate))
return allowed
"""

    def __init__(self, url, per_minute=120, burst=30, *, namespace="breezze:quota:v1", client=None):
        import re
        validated = RequestBudget(per_minute, burst)
        if not re.fullmatch(r"[A-Za-z0-9:_-]{1,100}", namespace):
            raise ValueError("Invalid shared quota namespace")
        if not url.startswith(("redis://", "rediss://")):
            raise ValueError("Invalid shared quota URL")
        self.rate, self.burst = validated.rate, validated.burst
        self.per_minute = per_minute
        self.retry_after = validated.retry_after
        self.key = namespace
        if client is None:
            from redis import Redis
            client = Redis.from_url(url, socket_timeout=0.75,
                                    socket_connect_timeout=0.75,
                                    max_connections=32, retry_on_timeout=False)
        self.client = client
        self.script = self.client.register_script(self.SCRIPT)

    def allow(self, account=None):
        from redis.exceptions import RedisError
        from hashlib import sha256
        key = self.key if account is None else self.key + ':' + sha256(account.encode()).hexdigest()
        try:
            return self.script(keys=[key], args=[self.rate, self.burst]) == 1
        except RedisError:
            raise QuotaUnavailable("Shared quota unavailable") from None

    def remaining(self) -> int:
        # Approximate; exact remaining requires another script. Safe default.
        return max(0, self.burst // 2)

    def limit(self) -> int:
        return self.per_minute

    def ready(self):
        from redis.exceptions import RedisError
        try:
            return bool(self.client.ping())
        except RedisError:
            return False
