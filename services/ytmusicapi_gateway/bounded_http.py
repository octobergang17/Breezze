"""Bound connection-level work before allocating HTTP request threads.

Upstream provider slots and Redis quotas are separate defenses. The gateway
remains loopback-only behind the protected ingress.
"""
from http.server import ThreadingHTTPServer
from threading import BoundedSemaphore, Lock

_BUSY_BODY = b'{"error":"Gateway connection capacity reached. Retry shortly."}'
_BUSY = (b"HTTP/1.1 503 Service Unavailable\r\n"
         b"Connection: close\r\nRetry-After: 1\r\nCache-Control: no-store\r\n"
         b"Content-Type: application/json\r\nX-Content-Type-Options: nosniff\r\n"
         + b"Content-Length: " + str(len(_BUSY_BODY)).encode("ascii")
         + b"\r\n\r\n" + _BUSY_BODY)


class BoundedHTTPServer(ThreadingHTTPServer):
    request_queue_size = 128

    def __init__(self, address, handler, *, max_connections=96, io_timeout=15):
        if type(max_connections) is not int or not 4 <= max_connections <= 256:
            raise ValueError("max_connections must be 4..256")
        if not 1 <= io_timeout <= 60:
            raise ValueError("io_timeout must be 1..60 seconds")
        self._slots = BoundedSemaphore(max_connections)
        self._stats_lock = Lock()
        self._active = self._peak = self._rejected = 0
        self.connection_limit = max_connections
        self.io_timeout = io_timeout
        super().__init__(address, handler)

    def process_request(self, request, client_address):
        if not self._slots.acquire(blocking=False):
            with self._stats_lock:
                self._rejected += 1
            # Never queue an unlimited number of waiting threads. Best-effort
            # overload response uses a small fixed payload and bounded I/O.
            try:
                request.settimeout(0.1)
                request.sendall(_BUSY)
            except OSError:
                pass
            finally:
                self.shutdown_request(request)
            return
        with self._stats_lock:
            self._active += 1
            self._peak = max(self._peak, self._active)
        try:
            request.settimeout(self.io_timeout)
            super().process_request(request, client_address)
        except BaseException:
            self._release()
            raise

    def _release(self):
        with self._stats_lock:
            self._active -= 1
        self._slots.release()

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self._release()

    def connection_stats(self):
        with self._stats_lock:
            return {"active": self._active, "peak": self._peak,
                    "rejected": self._rejected, "limit": self.connection_limit}
