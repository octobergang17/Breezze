"""Search pagination, public snapshot singleflight, and duplicate artist loads."""
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import Mock
from urllib.parse import parse_qs, urlsplit

from services.ytmusicapi_gateway.catalog_pages import PublicCatalogSnapshot
from services.ytmusicapi_gateway.core import YTMusicSource
from services.ytmusicapi_gateway.open_audio import InternetArchiveAudioSource
from services.ytmusicapi_gateway.server import dispatch


class CatalogPageTests(TestCase):
    def setUp(self):
        self.matches = [{"title": f"Artist item {i}"} for i in range(65)]
        self.client = Mock()
        self.client.search.return_value = self.matches
        self.source = YTMusicSource(self.client)

    def test_pages_share_one_public_window_and_end_at_window_bound(self):
        pages = [dispatch(self.source, f"/v1/search?q=Breezze&filter=songs&page={p}&pageSize=24")
                 for p in (1, 2, 3, 4)]
        self.assertEqual([status for status, _ in pages], [200, 200, 200, 200])
        self.assertEqual([page["nextPage"] for _, page in pages], [2, 3, None, None])
        self.assertEqual([item for _, page in pages for item in page["results"]], self.matches[:60])
        self.client.search.assert_called_once_with("Breezze", filter="songs")

    def test_legacy_and_strict_bounds(self):
        self.assertEqual(dispatch(self.source, "/v1/search?q=Breezze"), (200, self.matches))
        for suffix in ("page=0", "page=51", "pageSize=25", "pageSize=", "page=1&page=2", "page=-1"):
            with self.subTest(suffix=suffix):
                self.assertEqual(dispatch(self.source, f"/v1/search?q=Breezze&{suffix}")[0], 400)
        self.client.search.assert_called_once()

    def test_search_filter_is_part_of_snapshot(self):
        for category in ("songs", "videos"):
            self.assertEqual(dispatch(self.source,
                             f"/v1/search?q=Breezze&page=1&filter={category}")[0], 200)
        self.assertEqual(self.client.search.call_count, 2)

    def test_artist_release_reuses_recent_detail(self):
        self.client.get_artist.return_value = {
            "songs": {"browseId": "PLabcdefghij"},
            "albums": {"browseId": "MPREabcd", "params": "abcdefgh"},
        }
        self.client.get_playlist.return_value = {"tracks": [self.matches[0]]}
        self.client.get_artist_albums.return_value = [self.matches[1]]
        self.assertEqual(dispatch(self.source, "/v1/artist/UCexample")[0], 200)
        for category, expected in (("songs", self.matches[0]), ("albums", self.matches[1])):
            self.assertEqual(dispatch(self.source, f"/v1/artist-releases/UCexample?kind={category}"),
                             (200, {"kind": category, "results": [expected]}))
        self.client.get_artist.assert_called_once_with("UCexample")

    def test_archive_paging_uses_provider_rows_and_keeps_license_filter(self):
        adapter = InternetArchiveAudioSource()
        raw = {"identifier": "valid-live-recording", "title": "Demo", "creator": "Artist",
               "licenseurl": "https://creativecommons.org/licenses/by/4.0/"}
        adapter._json = Mock(return_value={"response": {"numFound": 30, "docs": [
            raw, {**raw, "identifier":"bad-recording", "licenseurl":"https://example.com/copyright"},
        ]}})
        source = SimpleNamespace(audio_fallback=adapter)
        status, page = dispatch(source, "/v1/open-tracks/search?q=Demo&page=2&pageSize=4")
        self.assertEqual(status, 200)
        self.assertEqual((page["page"], page["pageSize"], page["nextPage"]), (2, 4, 3))
        self.assertEqual([t["id"] for t in page["results"]], ["archive:valid-live-recording"])
        upstream = parse_qs(urlsplit(adapter._json.call_args.args[0]).query)
        self.assertEqual(upstream["rows"], ["4"])
        self.assertEqual(upstream["page"], ["2"])


class SnapshotTests(TestCase):
    def test_joins_same_key_and_expires(self):
        now = [0]
        snapshot = PublicCatalogSnapshot(clock=lambda: now[0], ttl=2)
        entered, finish = Event(), Event()

        def upstream():
            entered.set()
            self.assertTrue(finish.wait(2))
            return ["song"]

        call = Mock(side_effect=upstream)
        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(snapshot.read, ("search", "songs", "Demo"), call)
            self.assertTrue(entered.wait(2))
            f2 = pool.submit(snapshot.read, ("search", "songs", "Demo"), call)
            finish.set()
            self.assertEqual(f1.result(timeout=2), ["song"])
            self.assertEqual(f2.result(timeout=2), ["song"])
        call.assert_called_once()
        self.assertTrue(all(isinstance(k, bytes) and b"Demo" not in k for k in snapshot._entries))
        now[0] = 3
        self.assertEqual(snapshot.read(("search", "songs", "Demo"), lambda: ["another"]), ["another"])

    def test_failed_calls_retry_and_lru_stays_bounded(self):
        snapshot = PublicCatalogSnapshot(capacity=1)
        with self.assertRaises(TimeoutError):
            snapshot.read(("search", "timeout"), Mock(side_effect=TimeoutError))
        self.assertEqual(snapshot.read(("search", "timeout"), lambda: ["retry"]), ["retry"])
        self.assertEqual(snapshot.read(("artist", "another"), lambda: {"name": "Another"}), {"name": "Another"})
        self.assertEqual(len(snapshot._entries), 1)
        self.assertEqual(snapshot.read(("search", "timeout"), lambda: ["miss"]), ["miss"])
