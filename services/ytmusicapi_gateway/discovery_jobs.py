"""One bounded, best-effort worker for refreshing public discovery metadata.

This queue is local to a gateway process, never holds account/session data,
and may discard pending jobs on shutdown. It is intentionally not durable.
"""
from collections import OrderedDict, deque
from threading import Condition, Thread, current_thread
from time import monotonic


class DiscoveryRefreshQueue:
    def __init__(self, refresh, *, capacity=8, cooldown_seconds=10, idle_seconds=30):
        self.refresh = refresh
        self.capacity = capacity
        self.cooldown = cooldown_seconds
        self.idle = idle_seconds
        self.cv = Condition()
        self.pending = deque()
        self.active: set[str] = set()
        self.recent: OrderedDict[str, float] = OrderedDict()
        self.worker: Thread | None = None
        self.closed = False
        self.completed = self.failed = self.deferred = 0

    def submit(self, key: str) -> bool:
        """Enqueue without waiting for provider I/O; coalesce by cache key."""
        with self.cv:
            if (self.closed or key in self.active or len(self.active) >= self.capacity
                    or self.recent.get(key, 0) > monotonic()):
                return False
            self.pending.append(key)
            self.active.add(key)
            if self.worker is None:
                self.worker = Thread(
                    target=self._run, name="breezze-discovery-refresh", daemon=True,
                )
                self.worker.start()
            self.cv.notify()
            return True

    def _run(self):
        while True:
            with self.cv:
                available = self.cv.wait_for(lambda: self.closed or self.pending, timeout=self.idle)
                if self.closed or not available:
                    self.worker = None
                    return
                key = self.pending.popleft()
            try:
                # True = cached, False = provider failure, None = capacity no longer available.
                outcome = self.refresh(key)
            except Exception:
                outcome = False
            with self.cv:
                self.active.discard(key)
                if outcome is True:
                    self.completed += 1
                else:
                    if outcome is False:
                        self.failed += 1
                    else:
                        self.deferred += 1
                    self.recent[key] = monotonic() + self.cooldown
                    self.recent.move_to_end(key)
                    while len(self.recent) > self.capacity * 4:
                        self.recent.popitem(last=False)

    def stats(self) -> dict:
        with self.cv:
            return {"pending": len(self.pending), "active": len(self.active) - len(self.pending),
                    "capacity": self.capacity, "completed": self.completed,
                    "failed": self.failed, "deferred": self.deferred}

    def close(self, timeout=0.5):
        """Discard queued work and allow at most a bounded join on active I/O."""
        with self.cv:
            self.closed = True
            for key in self.pending:
                self.active.discard(key)
            self.pending.clear()
            self.cv.notify_all()
            worker = self.worker
        if worker is not None and worker is not current_thread():
            worker.join(timeout=timeout)
