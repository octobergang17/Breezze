"""Bounded BitChord-style registry with independent source health.

Derived from the registry/parallel search design of BitChord SourceRegistry.kt
and web/app/src/addons/resolve.ts (GPL-3.0, 06b658585891248bb7dafa117000b22540a96673).
Only configured authorized providers may be contacted.
"""
from concurrent.futures import ThreadPoolExecutor
from threading import BoundedSemaphore
from .approved_addon import ApprovedAddon
from .catalog_pages import page_envelope, PublicCatalogSnapshot
from .operations import CircuitBreaker


# Keep one HTTP search per source; bound the aggregate metadata snapshot.
MAX_SOURCE_WINDOW = 96


class AddonRegistry:
    def __init__(self, configs, *, factory=ApprovedAddon):
        if isinstance(configs, dict):
            configs = [configs]
        if not isinstance(configs, list) or not 1 <= len(configs) <= 4:
            raise ValueError("Configure between one and four approved music sources")
        self.sources = {}
        for config in configs:
            source = factory(config)
            if source.slug in self.sources:
                raise ValueError("Duplicate music source ID")
            self.sources[source.slug] = source
        self.circuits = {slug:CircuitBreaker() for slug in self.sources}
        self.slots = {slug:BoundedSemaphore(2) for slug in self.sources}
        self.snapshots = PublicCatalogSnapshot(ttl=30, capacity=16)

    def _call(self, slug, action):
        slot, circuit = self.slots[slug], self.circuits[slug]
        if not slot.acquire(blocking=False):
            raise RuntimeError("Source busy")
        try:
            if not circuit.allow():
                raise RuntimeError("Source temporarily unavailable")
            try:
                result = action(self.sources[slug])
            except Exception:
                circuit.record_failure()
                raise
            else:
                circuit.record_success()
                return result
        finally:
            slot.release()

    def search_page(self, query, page, size):
        if not isinstance(query,str) or not 1 <= len(query.strip()) <= 120:
            raise ValueError("Invalid music query")
        if type(page) is not int or not 1 <= page <= 50 or type(size) is not int or not 1 <= size <= 24:
            raise ValueError("Invalid catalog page")
        def window():
            def search(slug):
                try:
                    return self._call(slug,lambda source:source.search_window(query.strip())[:MAX_SOURCE_WINDOW])
                except Exception:
                    return None
            # At most four calls, stable configured ordering; partial success
            # is useful and must not open another source's circuit.
            with ThreadPoolExecutor(max_workers=len(self.sources)) as pool:
                groups = list(pool.map(search,self.sources))
            if all(group is None for group in groups):
                raise RuntimeError("All connected sources unavailable")
            available = [group or [] for group in groups]
            return [group[i] for i in range(max(map(len,available),default=0))
                    for group in available if i < len(group)]
        items = self.snapshots.read((query.strip(),),window)
        start = (page-1)*size
        return page_envelope(items[start:start+size],page,size,start+size<len(items))

    def playback(self, identifier):
        if not isinstance(identifier,str) or not identifier.startswith("addon:"):
            return None
        parts = identifier.split(":",2)
        if len(parts)!=3 or parts[1] not in self.sources:
            return None
        return self._call(parts[1],lambda source:source.playback(identifier))

    def stats(self):
        return {slug:circuit.snapshot() for slug,circuit in self.circuits.items()}
