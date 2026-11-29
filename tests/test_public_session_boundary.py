"""A developer's personal YouTube account must never seed public discovery."""
import http.client
import threading
import unittest
from http.server import ThreadingHTTPServer
from services.ytmusicapi_gateway.server import dispatch, make_handler


class PublicSource:
    direct_audio = False
    def search(self, *args): return [{"id": "public-search"}]
    def home(self, *args): return [{"title": "Public home"}]
    def charts(self, *args): return {"public": True}
    def explore(self): return {"public": True}
    def artist(self, *args): return {"public": True}
    def playlist(self, *args): return {"public": True}
    def queue(self, *args): return {"public": True}
    def album(self, *args): return {"public": True}
    def lyrics(self, *args): return {"public": True}
    def related(self, *args): return {"public": True}
    def credits(self, *args): return {"public": True}
    def guest_playback(self, *args): return {"mode": "guest"}
    def playback(self, *args): return {"mode": "public-player"}


class PrivateSource:
    def __getattribute__(self, name):
        if name == "playback":
            return lambda video: {"mode": "private-player"}
        if name.startswith("__"):
            return object.__getattribute__(self, name)
        raise AssertionError("Public request accessed private account: " + name)


class PrivateSessionIsolationTests(unittest.TestCase):
    def test_home_search_and_charts_do_not_access_private_account(self):
        public, private = PublicSource(), PrivateSource()
        for target in ["/v1/home", "/v1/search?q=music",
                       "/v1/charts?country=ZZ", "/v1/explore",
                       "/v1/artist/UCwhatever", "/v1/playlist/PLwhatever",
                       "/v1/queue/abcdefghijk"]:
            status, value = dispatch(public, target, playback_source=private)
            self.assertEqual(status, 200, target)
            if isinstance(value, dict):
                self.assertNotEqual(value.get("mode"), "private-player")
            else:
                self.assertIsInstance(value, list)

    def test_private_player_never_accessible_from_any_http_playback_route(self):
        public, private = PublicSource(), PrivateSource()
        for path in ("/v1/playback/abcdefghijk",
                     "/v1/playback/abcdefghijk?guest=1"):
            status, actual = dispatch(public, path, playback_source=private)
            self.assertEqual(status, 200)
            self.assertNotEqual(actual["mode"], "private-player")
        self.assertEqual(dispatch(public, "/v1/playback/abcdefghijk",
                                  playback_source=private)[1]["mode"], "guest")

    def test_default_still_supports_guest_without_optional_private_client(self):
        status, actual = dispatch(PublicSource(), "/v1/playback/abcdefghijk")
        self.assertEqual(status, 200)
        self.assertEqual(actual["mode"], "guest")


    def test_explicit_public_direct_experiment_cannot_access_private_player(self):
        class ExperimentalPublicSource(PublicSource):
            direct_audio = True
        public, private = ExperimentalPublicSource(), PrivateSource()
        status, response = dispatch(public, "/v1/playback/abcdefghijk",
                                    playback_source=private)
        self.assertEqual(status, 200)
        self.assertEqual(response["mode"], "public-player")
        status, response = dispatch(public, "/v1/playback/abcdefghijk?guest=1",
                                    playback_source=private)
        self.assertEqual(status, 200)
        self.assertEqual(response["mode"], "guest")

    def test_loopback_server_rejects_rebinding_and_cross_site_requests(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(
            PublicSource(), playback_source=PrivateSource()))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        def get(path, headers=None):
            conn = http.client.HTTPConnection("127.0.0.1", server.server_port,
                                              timeout=2)
            try:
                conn.request("GET", path, headers=headers or {})
                response = conn.getresponse()
                body = response.read().decode("utf-8")
                return response.status, body
            finally:
                conn.close()
        try:
            good, body = get("/v1/playback/abcdefghijk")
            self.assertEqual(good, 200)
            self.assertIn('"guest"', body)
            self.assertNotIn("private-player", body)
            status, body = get("/v1/playback/abcdefghijk",
                               {"Host": "attacker.example:8765"})
            self.assertEqual(status, 403)
            self.assertNotIn("private-player", body)
            status, _ = get("/v1/playback/abcdefghijk",
                            {"Origin": "https://attacker.example"})
            self.assertEqual(status, 403)
            status, _ = get("/v1/playback/abcdefghijk",
                            {"Sec-Fetch-Site": "cross-site"})
            self.assertEqual(status, 403)
            status, body = get("/health",
                               {"Origin": "http://127.0.0.1:5173"})
            self.assertEqual(status, 200)
            self.assertIn("public-only", body)
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)

if __name__ == "__main__":
    unittest.main()
