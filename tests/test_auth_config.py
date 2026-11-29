import os
import stat
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from services.ytmusicapi_gateway.auth_config import (
    BROWSER_FILE_ENV, CLIENT_ID_ENV, CLIENT_SECRET_ENV, FILE_ENV,
    browser_configuration, make_ytmusic_client, oauth_configuration,
)


class AuthConfigurationTests(unittest.TestCase):
    def test_guest_is_default_with_no_secret(self):
        called = []
        def factory(*args, **kwargs):
            called.append((args, kwargs))
            return {"guest": True}
        self.assertEqual(make_ytmusic_client({}, yt_factory=factory), {"guest": True})
        self.assertEqual(called, [((), {})])

    def test_partial_configuration_fails_closed_and_never_leaks_secret(self):
        secret = "DO-NOT-PRINT-THIS-SECRET"
        with self.assertRaises(ValueError) as caught:
            oauth_configuration({CLIENT_SECRET_ENV: secret})
        self.assertNotIn(secret, str(caught.exception))

    def test_oauth_client_accepts_private_file_and_injects_credentials(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "oauth.json"
            path.write_text('{"access_token":"sensitive"}', encoding="utf8")
            if os.name != "nt":
                path.chmod(0o600)
            created = []
            def make_creds(**kwargs):
                created.append(("oauth", tuple(sorted(kwargs))))
                return {"opaque": True}
            def make_yt(*args, **kwargs):
                created.append(("ytmusic", (args, kwargs)))
                return object()
            env = {FILE_ENV: str(path), CLIENT_ID_ENV:"my-client-id",
                   CLIENT_SECRET_ENV:"my-client-secret"}
            result = make_ytmusic_client(env, yt_factory=make_yt, oauth_factory=make_creds)
            self.assertIsNotNone(result)
            self.assertEqual(created[0][0], "oauth")
            self.assertEqual(created[1][0], "ytmusic")
            self.assertEqual(created[1][1][0], (str(path.resolve()),))
            self.assertEqual(created[1][1][1], {"oauth_credentials":{"opaque":True}})

    @unittest.skipIf(os.name == "nt", "POSIX permission semantics")
    def test_group_readable_oauth_file_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "oauth.json"
            path.write_text("{}", encoding="utf8")
            path.chmod(0o644)
            with self.assertRaisesRegex(ValueError, "chmod 600"):
                oauth_configuration({FILE_ENV: str(path), CLIENT_ID_ENV:"id",
                                    CLIENT_SECRET_ENV:"secret"})

    def test_browser_auth_uses_private_cookie_file_without_oauth(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "ytmusic-browser.json"
            path.write_text('{"Cookie":"SAPISID=example-for-test-only"}', encoding="utf8")
            if os.name != "nt":
                path.chmod(0o600)
            calls = []
            def make_yt(*args, **kwargs):
                calls.append((args, kwargs))
                return "browser-client"
            env = {BROWSER_FILE_ENV: str(path)}
            self.assertEqual(make_ytmusic_client(env, yt_factory=make_yt), "browser-client")
            self.assertEqual(calls, [((str(path.resolve()),), {})])
            self.assertEqual(browser_configuration(env), path.resolve())

    def test_browser_and_oauth_cannot_be_used_together(self):
        env = {BROWSER_FILE_ENV: "/private/browser.json", CLIENT_ID_ENV: "id"}
        with self.assertRaisesRegex(ValueError, "either private browser"):
            make_ytmusic_client(env, yt_factory=lambda *args, **kwargs: None)

    def test_browser_file_missing_or_invalid_fails_closed(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "ytmusic-browser.json"
            with self.assertRaisesRegex(ValueError, "unavailable"):
                browser_configuration({BROWSER_FILE_ENV: str(path)})
            path.write_text('{"not_a_cookie": "value"}', encoding="utf8")
            if os.name != "nt":
                path.chmod(0o600)
            with self.assertRaisesRegex(ValueError, "cookie header"):
                browser_configuration({BROWSER_FILE_ENV: str(path)})
            path.write_text("not json", encoding="utf8")
            with self.assertRaisesRegex(ValueError, "Invalid browser authentication JSON"):
                browser_configuration({BROWSER_FILE_ENV: str(path)})

    @unittest.skipIf(os.name == "nt", "POSIX permission semantics")
    def test_world_readable_browser_file_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "ytmusic-browser.json"
            path.write_text('{"cookie":"test"}', encoding="utf8")
            path.chmod(0o644)
            with self.assertRaisesRegex(ValueError, "chmod 600"):
                browser_configuration({BROWSER_FILE_ENV: str(path)})

    def test_browser_symlink_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / "auth-source.json"
            file.write_text('{"cookie":"test"}', encoding="utf8")
            link = Path(directory) / "auth-link.json"
            try:
                link.symlink_to(file)
            except (NotImplementedError, OSError):
                self.skipTest("Symlink creation unavailable")
            with self.assertRaisesRegex(ValueError, "symlink"):
                browser_configuration({BROWSER_FILE_ENV: str(link)})

    def test_missing_file_is_rejected_without_fallback_to_guest(self):
        with tempfile.TemporaryDirectory() as directory:
            env = {FILE_ENV: str(Path(directory) / "missing.json"),
                   CLIENT_ID_ENV: "id", CLIENT_SECRET_ENV:"secret"}
            with self.assertRaisesRegex(ValueError, "unavailable"):
                make_ytmusic_client(env, yt_factory=lambda *a, **kw: None)

    def test_no_auth_environment_is_not_read_from_frontend(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertIsNone(oauth_configuration())


if __name__ == "__main__":
    unittest.main()
