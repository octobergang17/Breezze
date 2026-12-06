"""Intelligent provider routing and media resolution interfaces.

Breezze is storage-light: it does not host licensed media bytes.
This module defines the contracts for selecting a permitted provider and
resolving a playable recording. Implementations stay behind the public
metadata gateway and never expose signed private credentials.
"""
from __future__ import annotations
from dataclasses import dataclass, field
from enum import Enum
from typing import Protocol, Sequence


class ProviderCapability(str, Enum):
    METADATA = "metadata"
    PREVIEW = "preview"
    FULL_STREAM = "full_stream"
    OPEN_CATALOG = "open_catalog"  # e.g. Internet Archive / public domain


@dataclass(frozen=True)
class ProviderHealth:
    name: str
    available: bool
    latency_ms: float | None = None
    circuit_open: bool = False
    capabilities: frozenset[ProviderCapability] = field(default_factory=frozenset)


@dataclass(frozen=True)
class ResolvedRecording:
    """A playable reference, never the media bytes themselves."""
    provider: str
    recording_id: str
    title: str | None = None
    duration_ms: int | None = None
    stream_mode: str = "redirect"  # redirect | proxy-forbidden | publisher
    # Clients fetch media from the provider (or publisher) directly.
    # Breezze must not cache or re-host licensed streams.
    playback_hint: dict | None = None


class MediaProvider(Protocol):
    name: str

    def health(self) -> ProviderHealth:
        ...

    def resolve(self, query: str, *, prefer: Sequence[ProviderCapability] | None = None) -> ResolvedRecording | None:
        ...


class ProviderRouter:
    """Select the best available provider for a request.

    Routing rules (in order):
    1. Provider must be healthy and circuit closed.
    2. Provider must support every required capability.
    3. Prefer lower reported latency when multiple candidates remain.
    """

    def __init__(self, providers: Sequence[MediaProvider]):
        if not providers:
            raise ValueError("At least one media provider is required")
        self._providers = list(providers)
        names = [provider.name for provider in self._providers]
        if any(not isinstance(name, str) or not name.strip() for name in names):
            raise ValueError("Media provider names must be nonempty strings")
        if len(set(names)) != len(names):
            raise ValueError("Media provider names must be unique")

    @staticmethod
    def _health(provider: MediaProvider) -> ProviderHealth:
        """Treat operational probe failures as unavailable, not global failure."""
        try:
            health = provider.health()
            if health.name != provider.name:
                return ProviderHealth(name=provider.name, available=False)
            return health
        except (OSError, RuntimeError, ValueError):
            return ProviderHealth(name=provider.name, available=False)

    def candidates(self, *, require: Sequence[ProviderCapability] | None = None) -> list[ProviderHealth]:
        required = set(require or ())
        healthy: list[ProviderHealth] = []
        for p in self._providers:
            h = self._health(p)
            if not h.available or h.circuit_open:
                continue
            if required and not required.issubset(h.capabilities):
                continue
            healthy.append(h)
        healthy.sort(key=lambda x: (x.latency_ms is None, x.latency_ms or 0))
        return healthy

    def resolve(self, query: str, *, prefer: Sequence[ProviderCapability] | None = None) -> ResolvedRecording | None:
        """Try providers in preference order until one resolves the recording."""
        for health in self.candidates(require=prefer):
            for p in self._providers:
                if p.name != health.name:
                    continue
                try:
                    result = p.resolve(query, prefer=prefer)
                except (OSError, RuntimeError, ValueError):
                    # A provider outage or malformed upstream response must not
                    # prevent another eligible provider from resolving playback.
                    continue
                if result is not None and result.provider == p.name and result.recording_id.strip():
                    return result
        return None

    def snapshot(self) -> dict:
        return {
            "providers": [
                {
                    "name": h.name,
                    "available": h.available,
                    "latencyMs": h.latency_ms,
                    "circuitOpen": h.circuit_open,
                    "capabilities": sorted(c.value for c in h.capabilities),
                }
                for h in (self._health(p) for p in self._providers)
            ]
        }
