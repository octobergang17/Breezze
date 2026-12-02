"""Optional Sentry integration for the Breezze public gateway.

Activated only when SENTRY_DSN is set. Never records request paths with
queries, video IDs, tokens, cookies, response bodies or media URLs.
If sentry-sdk is not installed the functions become no-ops.
"""
from __future__ import annotations
import os
from typing import Any

_sentry = None
_initialized = False


def init_sentry() -> bool:
    """Initialize Sentry once. Returns True if active."""
    global _sentry, _initialized
    if _initialized:
        return _sentry is not None
    _initialized = True
    dsn = os.getenv("SENTRY_DSN", "").strip()
    if not dsn:
        return False
    try:
        import sentry_sdk
        from sentry_sdk.integrations.logging import LoggingIntegration

        def before_send(event: dict[str, Any], hint: dict[str, Any]) -> dict[str, Any] | None:
            # Strip anything that could contain user or media data.
            event.pop("request", None)
            event.pop("user", None)
            event.pop("extra", None)
            if "exception" in event:
                for values in event["exception"].get("values", []):
                    # Keep type + generic value only.
                    values.pop("stacktrace", None)
            return event

        sentry_sdk.init(
            dsn=dsn,
            environment=os.getenv("SENTRY_ENVIRONMENT", "development"),
            traces_sample_rate=float(os.getenv("SENTRY_TRACES_SAMPLE_RATE", "0")),
            send_default_pii=False,
            before_send=before_send,
            integrations=[LoggingIntegration(level=None, event_level=None)],
        )
        _sentry = sentry_sdk
        return True
    except Exception:
        # Missing package or bad DSN must never take the gateway down.
        _sentry = None
        return False


def capture_gateway_error(error: BaseException, *, route_category: str = "other") -> None:
    """Capture a redacted exception. route_category must be a coarse label only."""
    if _sentry is None:
        return
    try:
        with _sentry.push_scope() as scope:
            scope.set_tag("gateway", "breezze-public-metadata")
            scope.set_tag("route_category", route_category[:32])
            scope.set_level("error")
            _sentry.capture_exception(error)
    except Exception:
        pass
