"""A developer's personal YouTube account must never seed public discovery."""
import unittest
from services.ytmusicapi_gateway.server import dispatch


class PublicSource:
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

    def test_private_playback_stays_separate_from_public_guest_video(self):
        public, private = PublicSource(), PrivateSource()
        status, actual = dispatch(public, "/v1/playback/abcdefghijk", playback_source=private)
        self.assertEqual(status, 200)
        self.assertEqual(actual["mode"], "private-player")
        status, actual = dispatch(public, "/v1/playback/abcdefghijk?guest=1", playback_source=private)
        self.assertEqual(status, 200)
        self.assertEqual(actual["mode"], "guest")

    def test_default_still_supports_guest_without_optional_private_client(self):
        status, actual = dispatch(PublicSource(), "/v1/playback/abcdefghijk")
        self.assertEqual(status, 200)
        self.assertEqual(actual["mode"], "public-player")


if __name__ == "__main__":
    unittest.main()
