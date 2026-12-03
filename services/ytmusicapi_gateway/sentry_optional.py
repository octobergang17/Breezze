"""Opt-in, metadata-free gateway exception reporting."""
from __future__ import annotations
import os
from typing import Any

_sentry = None
_initialized = False

def sanitize_event(event: dict[str, Any], hint=None) -> dict[str, Any]:
    # Allowlist rather than trying to find every possible secret in an exception.
    result = {k: event[k] for k in ("event_id", "timestamp", "platform", "level",
              "environment", "release") if k in event}
    values = event.get("exception", {}).get("values", [])
    result["exception"] = {"values": [{"type": str(v.get("type", "Exception"))[:80],
        "value": "Redacted gateway exception"} for v in values if isinstance(v, dict)]}
    result["tags"] = {"gateway": "breezze-public-metadata"}
    return result

def init_sentry() -> bool:
    global _sentry, _initialized
    if _initialized:
        return _sentry is not None
    _initialized = True
    dsn = os.getenv("SENTRY_DSN", "").strip()
    if not dsn:
        return False
    try:
        import sentry_sdk
        sentry_sdk.init(dsn=dsn, environment=os.getenv("SENTRY_ENVIRONMENT", "development"),
            traces_sample_rate=0, send_default_pii=False, before_send=sanitize_event,
            default_integrations=False, auto_enabling_integrations=False,
            max_breadcrumbs=0, include_local_variables=False)
        _sentry = sentry_sdk
        return True
    except Exception:
        _sentry = None
        return False

def capture_gateway_error(error: BaseException, *, route_category: str = "other") -> str | None:
    if _sentry is None:
        return None
    try:
        return _sentry.capture_exception(error)
    except Exception:
        return None
