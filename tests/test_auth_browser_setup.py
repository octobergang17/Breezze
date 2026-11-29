"""Diagnostics must never show confidential browser header values."""
import unittest

from services.ytmusicapi_gateway.auth_browser_setup import describe_setup_failure


class BrowserSetupDiagnosticTests(unittest.TestCase):
    def test_interrupted_setup_mentions_linux_eof(self):
        text = describe_setup_failure(KeyboardInterrupt())
        self.assertIn("Ctrl+D", text)

    def test_missing_cookie_name_is_safe(self):
        class YTMusicUserError(Exception):
            pass

        message = "The following entries are missing in your headers: cookie, x-goog-authuser"
        text = describe_setup_failure(YTMusicUserError(message))
        self.assertIn("cookie", text)
        self.assertIn("x-goog-authuser", text)
        self.assertIn("POST /browse", text)

    def test_generic_exception_never_exposes_secrets(self):
        secret = "SAPISID=do-not-ever-echo-credential"
        text = describe_setup_failure(RuntimeError(secret))
        self.assertNotIn(secret, text)
        self.assertIn("Ctrl+D", text)

    def test_other_user_error_suppresses_raw_response(self):
        class YTMusicUserError(Exception):
            pass

        secret = "SAPISID=secret-cookie-in-error"
        text = describe_setup_failure(YTMusicUserError(secret))
        self.assertNotIn(secret, text)
        self.assertIn("Request headers were rejected", text)


if __name__ == "__main__":
    unittest.main()
