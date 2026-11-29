import os
import tempfile
import unittest
from pathlib import Path

from services.ytmusicapi_gateway.auth import load_ytmusic_client, oauth_config


class OAuthConfigTests(unittest.TestCase):
    def test_guest_works_without_any_credentials(self):
        calls = []
        def factory(*args, **kwargs):
            calls.append((args, kwargs))
            return "guest-client"
        self.assertIsNone(oauth_config({}))
        self.assertEqual(load_ytmusic_client({}, ytmusic_factory=factory), "guest-client")
        self.assertEqual(calls, [((), {})])

    def test_partial_oauth_configuration_fails_closed(self):
        for env in (
            {"BREEZZE_YTMUSIC_CLIENT_ID": "client"},
            {"BREEZZE_YTMUSIC_CLIENT_SECRET": "secret"},
            {"BREEZZE_YTMUSIC_OAUTH_FILE": "/tmp/does-not-exist.json"},
        ):
            with self.subTest(env_keys=list(env)), self.assertRaisesRegex(RuntimeError, "Incomplete"):
                oauth_config(env)

    def test_no_relative_or_missing_files(self):
        complete = {
            "BREEZZE_YTMUSIC_CLIENT_ID": "client",
            "BREEZZE_YTMUSIC_CLIENT_SECRET": "private",
        }
        with self.assertRaisesRegex(RuntimeError, "absolute"):
            oauth_config({**complete, "BREEZZE_YTMUSIC_OAUTH_FILE": "oauth.json"})
        with self.assertRaisesRegex(RuntimeError, "missing"):
            oauth_config({**complete, "BREEZZE_YTMUSIC_OAUTH_FILE": "/tmp/nonexistent-breezze-token.json"})

    def test_auth_uses_only_private_file_and_injected_factories(self):
        with tempfile.TemporaryDirectory() as folder:
            token = Path(folder) / "oauth.json"
            token.write_text('{"refresh_token":"fake-for-test"}')
            token.chmod(0o600)
            env = {
                "BREEZZE_YTMUSIC_CLIENT_ID": "test-client-id",
                "BREEZZE_YTMUSIC_CLIENT_SECRET": "test-client-secret",
                "BREEZZE_YTMUSIC_OAUTH_FILE": str(token),
            }
            calls = []
            def credentials_factory(**kwargs):
                self.assertEqual(kwargs, {
                    "client_id": "test-client-id", "client_secret": "test-client-secret",
                })
                return "test-oauth-credentials"
            def ytmusic_factory(*args, **kwargs):
                calls.append((args, kwargs))
                return "authenticated-client"
            client = load_ytmusic_client(
                env, ytmusic_factory=ytmusic_factory,
                credentials_factory=credentials_factory,
            )
            self.assertEqual(client, "authenticated-client")
            self.assertEqual(calls, [
                ((str(token),), {"oauth_credentials": "test-oauth-credentials"}),
            ])

    def test_secret_is_not_exposed_in_config_repr(self):
        with tempfile.TemporaryDirectory() as folder:
            token = Path(folder) / "oauth.json"
            token.write_text("{}")
            token.chmod(0o600)
            env = {
                "BREEZZE_YTMUSIC_CLIENT_ID": "test-id",
                "BREEZZE_YTMUSIC_CLIENT_SECRET": "private-do-not-leak",
                "BREEZZE_YTMUSIC_OAUTH_FILE": str(token),
            }
            config = oauth_config(env)
            self.assertIsNotNone(config)
            self.assertNotIn("private-do-not-leak", repr(config))

    @unittest.skipUnless(os.name == "posix", "POSIX owner-only file permissions")
    def test_insecure_file_permission_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            token = Path(folder) / "oauth.json"
            token.write_text("{}")
            token.chmod(0o644)
            with self.assertRaisesRegex(RuntimeError, "chmod 600"):
                oauth_config({
                    "BREEZZE_YTMUSIC_CLIENT_ID": "id",
                    "BREEZZE_YTMUSIC_CLIENT_SECRET": "secret",
                    "BREEZZE_YTMUSIC_OAUTH_FILE": str(token),
                })

    def test_symlinks_are_not_accepted_as_private_tokens(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "session.json"
            target.write_text("{}")
            target.chmod(0o600)
            link = Path(folder) / "shortcut.json"
            link.symlink_to(target)
            with self.assertRaisesRegex(RuntimeError, "symlink"):
                oauth_config({
                    "BREEZZE_YTMUSIC_CLIENT_ID": "id",
                    "BREEZZE_YTMUSIC_CLIENT_SECRET": "secret",
                    "BREEZZE_YTMUSIC_OAUTH_FILE": str(link),
                })


if __name__ == "__main__":
    unittest.main()
