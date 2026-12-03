import unittest
from unittest.mock import patch
from services.ytmusicapi_gateway import provider_ops, sentry_optional
from services.ytmusicapi_gateway.sentry_optional import sanitize_event

class ProviderOpsTests(unittest.TestCase):
    def test_missing_config_no_network(self):
        with patch.object(provider_ops, "request") as req:
            for name in provider_ops.REQUIRED:
                self.assertEqual(provider_ops.probe(name, {})["status"], "missing_configuration")
            req.assert_not_called()

    def test_no_implicit_email(self):
        env = {"RESEND_API_KEY": "secret", "BREEZZE_EMAIL_FROM": "a@example.com",
               "BREEZZE_TEST_EMAIL": "b@example.com"}
        with patch.object(provider_ops, "request") as req:
            self.assertEqual(provider_ops.probe("resend", env)["status"], "configured_not_verified")
            req.assert_not_called()
            req.return_value = {"id": "receipt"}
            self.assertEqual(provider_ops.probe("resend", env, send=True, run_id="test")["status"],
                             "accepted_not_delivery_verified")
            self.assertEqual(req.call_args.kwargs["headers"]["Idempotency-Key"], "breezze-smoke-test")

    def test_posthog_host_allowlist(self):
        with patch.object(provider_ops, "request") as req:
            result = provider_ops.probe("posthog", {"POSTHOG_PROJECT_TOKEN": "secret",
                       "POSTHOG_HOST": "https://example.com"}, send=True, run_id="test")
            self.assertEqual(result["status"], "probe_failed")
            req.assert_not_called()

    def test_clerk_failure_redacted(self):
        with patch.object(provider_ops, "request", side_effect=RuntimeError("secret")):
            self.assertEqual(provider_ops.probe("clerk", {"CLERK_SECRET_KEY": "secret"}),
                             {"status": "probe_failed"})

    def test_sentry_smoke_requires_a_correlatable_event_id(self):
        env = {"SENTRY_DSN": "fixture"}
        with patch.object(sentry_optional, "init_sentry", return_value=True), \
                patch.object(sentry_optional, "capture_gateway_error") as capture, \
                patch("sentry_sdk.flush") as flush:
            for missing in (None, "not-an-event-id"):
                capture.return_value = missing
                self.assertEqual(provider_ops.probe("sentry", env, send=True), {"status": "probe_failed"})
            flush.assert_not_called()
            capture.return_value = "a" * 32
            self.assertEqual(provider_ops.probe("sentry", env, send=True), {
                "status": "submitted_not_receipt_verified", "event_id": "a" * 32,
            })
            flush.assert_called_once_with(timeout=5)

    def test_sentry_redaction(self):
        event = {"request": {"url": "secret"}, "breadcrumbs": ["secret"],
                 "exception": {"values": [{"type": "RuntimeError", "value": "secret",
                                           "stacktrace": {"vars": "secret"}}]},
                 "user": {"email": "secret"}, "tags": {"token": "secret"}}
        result = sanitize_event(event)
        self.assertNotIn("secret", str(result))
        self.assertEqual(result["exception"]["values"][0]["type"], "RuntimeError")

if __name__ == "__main__":
    unittest.main()
