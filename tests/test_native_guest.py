"""Regression tests for Breezze's independent public music discovery engine."""
import unittest
from io import BytesIO
from unittest.mock import patch

from services.ytmusicapi_gateway.native_guest import (
    GuestDiscoveryUnavailable, NativeFirstPublicClient, NativeGuestDiscovery,
    parse_search, parse_suggestions, parse_home, parse_artist, parse_watch_queue,
    parse_explore, parse_mood_categories, parse_mood_playlists, parse_charts,
)
from services.ytmusicapi_gateway.core import YTMusicSource
from services.ytmusicapi_gateway.server import dispatch

VID = "dQw4w9WgXcQ"
NEXT_ID = "aBcDeFgHiJ0"
BOOT = ('{"INNERTUBE_API_KEY":"AIzaSyExamplePublicKey1234567890",'
        '"INNERTUBE_CLIENT_VERSION":"1.20261120.00.00"}')


def song_result():
    return {"musicResponsiveListItemRenderer": {
        "flexColumns": [
            {"musicResponsiveListItemFlexColumnRenderer": {"text": {"runs": [
                {"text": "Actual upstream song", "navigationEndpoint": {
                    "watchEndpoint": {"videoId": VID}}}
            ]}}},
            {"musicResponsiveListItemFlexColumnRenderer": {"text": {"runs": [
                {"text": "Actual Artist", "navigationEndpoint": {
                    "browseEndpoint": {"browseId": "UCartist12345"}}}
            ]}}},
        ],
        "thumbnail": {"musicThumbnailRenderer": {"thumbnail": {"thumbnails": [
            {"url": "https://i.ytimg.com/vi/dQw4w9WgXcQ/default.jpg"}
        ]}}},
    }}


def artist_result():
    return {"musicTwoRowItemRenderer": {
        "title": {"runs": [{"text": "Artist Profile", "navigationEndpoint": {
            "browseEndpoint": {"browseId": "UCArtist987654321",
                "browseEndpointContextSupportedConfigs": {
                    "browseEndpointContextMusicConfig": {
                        "pageType": "MUSIC_PAGE_TYPE_ARTIST"}}}}}]},
    }}


class Legacy:
    def __init__(self):
        self.calls = []
    def search(self, q, **kwargs):
        self.calls.append(("search", q, kwargs))
        return [{"videoId": VID, "title": "Legacy anonymous"}]
    def get_search_suggestions(self, q):
        self.calls.append(("suggestions", q))
        return [q]
    def get_playlist(self, playlistId, limit):
        self.calls.append(("playlist", playlistId, limit))
        return {"title": "Public fallback playlist", "tracks": []}
    def get_album(self, browseId):
        self.calls.append(("album", browseId))
        return {"title": "Public fallback album", "tracks": []}
    def get_home(self, limit):
        self.calls.append(("home", limit))
        return [{"title": "Fallback public Home", "contents": []}]
    def get_explore(self):
        self.calls.append(("explore",))
        return {"new_videos": [], "new_releases": []}
    def get_mood_categories(self):
        self.calls.append(("moods",))
        return {"Moods": [{"title": "Public mood", "params": "ABCDEF"}]}
    def get_mood_playlists(self, params):
        self.calls.append(("mood_playlists", params))
        return [{"title": "Public playlist", "playlistId": "PL0123456789ABCDE"}]
    def get_charts(self, country="ZZ"):
        self.calls.append(("charts", country))
        return {"daily": [{"playlistId": "PL0123456789ABCDE", "title": "Public chart"}]}
    def get_song_related(self, browseId):
        self.calls.append(("related", browseId))
        return [{"title": "Public related", "contents": []}]
    def get_artist_albums(self, channelId, params, limit):
        self.calls.append(("artist_albums", channelId, params, limit))
        return [{"title": "Public release", "browseId": "MPREb_album123456"}]
    def get_artist(self, browseId):
        self.calls.append(("artist", browseId))
        return {"name": "Fallback public artist", "songs": {"results": []}}
    def get_watch_playlist(self, videoId, limit, radio=False):
        self.calls.append(("queue", videoId, limit, radio))
        return {"tracks": [{"videoId": videoId, "title": "Fallback next track"}]}
    def get_song(self, video):
        raise AssertionError("Never request player streams for public guest search")


class NativeGuestTests(unittest.TestCase):
    def test_search_from_real_renderer_shapes(self):
        payload = {"contents": {"tabbedSearchResultsRenderer": {"tabs": [
            {"tabRenderer": {"content": {"sectionListRenderer": {"contents": [
                {"musicShelfRenderer": {"contents": [
                    song_result(), song_result(), artist_result()
                ]}}
            ]}}}}
        ]}}}
        songs = parse_search(payload, "songs")
        self.assertEqual(len(songs), 1)
        self.assertEqual(songs[0]["videoId"], VID)
        self.assertEqual(songs[0]["title"], "Actual upstream song")
        self.assertEqual(songs[0]["artists"], [{"name": "Actual Artist"}])
        self.assertTrue(songs[0]["thumbnails"])
        artists = parse_search(payload, "artists")
        self.assertEqual(len(artists), 1)
        self.assertEqual(artists[0]["browseId"], "UCArtist987654321")
        self.assertNotIn("videoId", artists[0])
        self.assertEqual(parse_search(payload, "playlists"), [])

    def test_unknown_or_dangerous_ids_never_become_tracks(self):
        invalid = song_result()
        invalid["musicResponsiveListItemRenderer"]["flexColumns"][0][
            "musicResponsiveListItemFlexColumnRenderer"]["text"]["runs"][0][
            "navigationEndpoint"]["watchEndpoint"]["videoId"] = "../../passwd"
        self.assertEqual(parse_search({"contents": [invalid]}, "songs"), [])

    def test_suggestions_only_provider_strings_and_deduplicated(self):
        fixture = {"contents": [
            {"searchSuggestionRenderer": {"suggestion": {"runs": [{"text": "Live Music"}]}}},
            {"searchSuggestionRenderer": {"suggestion": {"runs": [{"text": "live music"}]}}},
            {"searchSuggestionRenderer": {"suggestion": {"runs": [{"text": "Another Artist"}]}}},
        ]}
        self.assertEqual(parse_suggestions(fixture), ["Live Music", "Another Artist"])

    def test_native_guest_has_no_personal_credentials(self):
        calls = []
        def exchange(endpoint, payload, key, version):
            calls.append((endpoint, payload, key, version))
            if endpoint == "search":
                return {"contents": [song_result()]}
            return {"contents": [{"searchSuggestionRenderer": {
                "suggestion": {"runs": [{"text": "Actual Music"}]}}}]}
        provider = NativeGuestDiscovery(fetch_home=lambda: BOOT, send_json=exchange)
        legacy = Legacy()
        client = NativeFirstPublicClient(provider, legacy)
        self.assertEqual(client.search("  test music ", filter="songs")[0]["videoId"], VID)
        self.assertEqual(client.get_search_suggestions("mus"), ["Actual Music"])
        self.assertEqual(legacy.calls, [])
        self.assertEqual(len(calls), 2)
        self.assertEqual(calls[0][0], "search")
        self.assertEqual(calls[0][1]["query"], "test music")
        self.assertEqual(calls[0][1]["context"]["client"]["clientName"], "WEB_REMIX")
        self.assertFalse(any("authorization" in str(call).lower() or
                             "cookie" in str(call).lower() for call in calls))

        # The gateway still serves a guest iframe directly, without get_song.
        status, player = dispatch(YTMusicSource(client), "/v1/playback/" + VID)
        self.assertEqual(status, 200)
        self.assertEqual(player["status"], "GUEST_PUBLIC_UNVERIFIED")
        self.assertFalse(player["streamVerified"])

    def test_default_native_config_has_no_bootstrap_request(self):
        from services.ytmusicapi_gateway.native_guest import PUBLIC_CLIENT_KEY
        seen = []
        def transport(endpoint, payload, key, version):
            seen.append((endpoint, key, version))
            return {"contents": [song_result()]}
        guest = NativeGuestDiscovery(send_json=transport)
        self.assertEqual(guest.search("music", filter="songs")[0]["videoId"], VID)
        self.assertEqual(len(seen), 1)
        self.assertEqual(seen[0][1], PUBLIC_CLIENT_KEY)
        self.assertRegex(seen[0][2], r"^1\.20[0-9]{6}\.01\.00$")

    def test_bootstrap_is_cached_and_does_not_need_login(self):
        counts = {"home": 0}
        def bootstrap():
            counts["home"] += 1
            return BOOT
        provider = NativeGuestDiscovery(
            fetch_home=bootstrap,
            send_json=lambda endpoint, payload, key, version: {"contents": []})
        provider.search("song")
        provider.search("other")
        self.assertEqual(counts["home"], 1)

    def test_public_provider_fails_over_only_on_temporary_failure(self):
        legacy = Legacy()
        broken = NativeGuestDiscovery(fetch_home=lambda: "<html>Sign in</html>")
        client = NativeFirstPublicClient(broken, legacy)
        self.assertEqual(client.search("music", filter="songs")[0]["title"],
                         "Legacy anonymous")
        self.assertEqual(legacy.calls[0], ("search", "music", {"filter": "songs"}))
        self.assertEqual(client.get_search_suggestions("hello"), ["hello"])
        with self.assertRaises(ValueError):
            client.search("", filter="songs")
        self.assertEqual(len(legacy.calls), 2)

    def test_broken_upstream_body_does_not_trigger_fake_results(self):
        for bad in (None, [], {"error": {"message": "LOGIN_REQUIRED"}}):
            with self.subTest(bad=bad):
                with self.assertRaises(GuestDiscoveryUnavailable):
                    parse_search(bad)
                with self.assertRaises(GuestDiscoveryUnavailable):
                    parse_suggestions(bad)

    def test_query_validation_and_no_arbitrary_backend_urls(self):
        guest = NativeGuestDiscovery(fetch_home=lambda: BOOT,
                                     send_json=lambda *args: {})
        for query in ("", " ", "x" * 161):
            with self.assertRaises(ValueError):
                guest.search(query)
        with self.assertRaises(ValueError):
            guest.search("valid", filter="untrusted")
        with self.assertRaises(ValueError):
            guest.get_search_suggestions("")

    def test_native_public_playlist_and_album_without_login(self):
        requests = []
        response = {"header": {"musicDetailHeaderRenderer": {
            "title": {"runs": [{"text": "Upstream Playlist"}]},
            "thumbnail": {"thumbnails": [{"url": "https://i.ytimg.com/thumb.jpg"}]},
        }}, "contents": [song_result()]}
        def exchange(endpoint, payload, key, version):
            requests.append((endpoint, payload))
            return response
        guest = NativeGuestDiscovery(fetch_home=lambda: BOOT, send_json=exchange)
        legacy = Legacy()
        client = NativeFirstPublicClient(guest, legacy)
        playlist = client.get_playlist("PL0123456789ABCDE", limit=20)
        self.assertEqual(playlist["title"], "Upstream Playlist")
        self.assertEqual(playlist["tracks"][0]["videoId"], VID)
        self.assertEqual(requests[0][0], "browse")
        self.assertEqual(requests[0][1]["browseId"], "VLPL0123456789ABCDE")
        album = client.get_album("MPREb_album123456")
        self.assertEqual(album["title"], "Upstream Playlist")
        self.assertEqual(album["tracks"][0]["videoId"], VID)
        self.assertEqual(requests[1][1]["browseId"], "MPREb_album123456")
        self.assertEqual(legacy.calls, [])

    def test_native_browse_falls_back_if_no_supported_renderers(self):
        guest = NativeGuestDiscovery(fetch_home=lambda: BOOT,
                                     send_json=lambda *args: {"contents": []})
        legacy = Legacy()
        client = NativeFirstPublicClient(guest, legacy)
        self.assertEqual(client.get_playlist("PL0123456789ABCDE")["title"],
                         "Public fallback playlist")
        self.assertEqual(client.get_album("MPREb_album123456")["title"],
                         "Public fallback album")
        self.assertEqual([entry[0] for entry in legacy.calls],
                         ["playlist", "album"])

    def test_native_playlist_rejects_malformed_ids(self):
        guest = NativeGuestDiscovery(fetch_home=lambda: BOOT,
                                     send_json=lambda *args: {})
        for bad in ("..%2F", "PL", "https://music.youtube.com"):
            with self.assertRaises(ValueError):
                guest.get_playlist(bad)
        with self.assertRaises(ValueError):
            guest.get_album("../../private")

    def test_native_public_home_artist_and_radio(self):
        home = {"contents": {"sectionListRenderer": {"contents": [
            {"musicCarouselShelfRenderer": {
                "header": {"musicCarouselShelfBasicHeaderRenderer": {"title": {
                    "runs": [{"text": "Recommended tracks"}]}}},
                "contents": [song_result(), artist_result()],
            }}
        ]}}}
        artist = {"header": {"musicImmersiveHeaderRenderer": {
            "title": {"runs": [{"text": "Real public artist"}]},
            "thumbnail": {"thumbnails": [{"url": "https://i.ytimg.com/artist.jpg"}]},
        }}, "contents": [
            {"musicShelfRenderer": {
                "title": {"runs": [{"text": "Popular songs"}]},
                "contents": [song_result()],
            }},
            {"musicCarouselShelfRenderer": {
                "header": {"musicCarouselShelfBasicHeaderRenderer": {"title": {
                    "runs": [{"text": "Albums"}]}}},
                "contents": [artist_result()],
            }},
        ]}
        queue = {"contents": {"singleColumnMusicWatchNextResultsRenderer": {
            "tabbedRenderer": {"contents": [
                {"playlistPanelVideoRenderer": {
                    "title": {"runs": [{"text": "Actual queue song"}]},
                    "videoId": VID,
                    "longBylineText": {"runs": [{"text": "Artist"}]},
                }},
                {"playlistPanelVideoRenderer": {
                    "title": {"runs": [{"text": "Actual next song"}]},
                    "videoId": NEXT_ID,
                    "longBylineText": {"runs": [{"text": "Other Artist"}]},
                }},
            ]}}}}
        self.assertEqual([item["videoId"] for item in parse_search(queue) if "videoId" in item],
                         [VID, NEXT_ID])
        seen = []
        def exchange(endpoint, payload, key, version):
            seen.append((endpoint, payload))
            if endpoint == "browse":
                return home if payload["browseId"] == "FEmusic_home" else artist
            if endpoint == "next":
                return queue
            raise AssertionError("Unexpected upstream route")
        guest = NativeGuestDiscovery(fetch_home=lambda: BOOT, send_json=exchange)
        legacy = Legacy()
        client = NativeFirstPublicClient(guest, legacy)
        shelves = client.get_home(limit=5)
        self.assertEqual(shelves[0]["title"], "Recommended tracks")
        self.assertEqual(shelves[0]["contents"][0]["videoId"], VID)
        profile = client.get_artist("UCArtist987654321")
        self.assertEqual(profile["name"], "Real public artist")
        self.assertEqual(profile["songs"]["results"][0]["videoId"], VID)
        self.assertEqual(client.get_watch_playlist(VID)["tracks"][0]["videoId"], VID)
        self.assertEqual(client.get_watch_playlist(VID, limit=50, radio=True)["tracks"][0]["videoId"], VID)
        self.assertEqual(seen[-1][1]["playlistId"], "RDAMVM" + VID)
        self.assertEqual(seen[-1][1]["params"], "wAEB")
        self.assertTrue(seen[-1][1]["enablePersistentPlaylistPanel"])
        self.assertTrue(seen[-1][1]["isAudioOnly"])
        self.assertEqual(seen[-1][1]["tunerSettingValue"], "AUTOMIX_SETTING_NORMAL")
        self.assertNotIn("watchEndpointMusicSupportedConfigs", seen[-1][1])
        self.assertIn("watchEndpointMusicSupportedConfigs", seen[-2][1])
        self.assertEqual(legacy.calls, [])

    def test_native_public_home_artist_queue_fallback_and_validation(self):
        guest = NativeGuestDiscovery(fetch_home=lambda: BOOT,
                                     send_json=lambda *args: {"contents": []})
        legacy = Legacy()
        client = NativeFirstPublicClient(guest, legacy)
        self.assertEqual(client.get_home(limit=5)[0]["title"], "Fallback public Home")
        self.assertEqual(client.get_artist("UCArtist987654321")["name"],
                         "Fallback public artist")
        self.assertEqual(client.get_watch_playlist(VID)["tracks"][0]["videoId"], VID)
        self.assertEqual(client.get_watch_playlist(VID, radio=True)["tracks"][0]["videoId"], VID)
        self.assertEqual([x[0] for x in legacy.calls],
                         ["home", "artist", "queue", "queue"])
        for bad in ("bad", "../../z", ""):
            with self.assertRaises(ValueError):
                guest.get_watch_playlist(bad)
        with self.assertRaises(ValueError):
            guest.get_home(limit=1000)
        with self.assertRaises(ValueError):
            guest.get_artist("../../secret")

    def test_filtered_search_empty_native_retries_existing_public_adapter(self):
        guest = NativeGuestDiscovery(fetch_home=lambda: BOOT,
                                     send_json=lambda *args: {"contents": [song_result()]})
        legacy = Legacy()
        client = NativeFirstPublicClient(guest, legacy)
        self.assertEqual(client.search("Some artist", filter="artists")[0]["title"],
                         "Legacy anonymous")
        self.assertEqual(legacy.calls, [("search", "Some artist", {"filter": "artists"})])

    def test_native_renders_do_not_invent_missing_ids(self):
        empty = {"contents": [{"musicShelfRenderer": {
            "title": {"runs": [{"text": "Tracks"}]},
            "contents": [{"musicResponsiveListItemRenderer": {
                "flexColumns": [{"musicResponsiveListItemFlexColumnRenderer": {
                    "text": {"runs": [{"text": "Fake Song"}]}}}]
            }}],
        }}]}
        with self.assertRaises(GuestDiscoveryUnavailable):
            parse_home(empty)
        with self.assertRaises(GuestDiscoveryUnavailable):
            parse_watch_queue(empty, VID)
        with self.assertRaises(GuestDiscoveryUnavailable):
            parse_artist(empty, "UCArtist987654321")

    def test_partial_queue_is_never_claimed_as_full_radio(self):
        bad = {"contents": [{"playlistPanelVideoRenderer": {
            "title": {"runs": [{"text": "Current only"}]}, "videoId": VID,
        }}]}
        self.assertRaises(GuestDiscoveryUnavailable, parse_watch_queue, bad, VID)
        legacy = Legacy()
        native = NativeGuestDiscovery(
            fetch_home=lambda: BOOT, send_json=lambda *args: bad)
        client = NativeFirstPublicClient(native, legacy)
        self.assertEqual(client.get_watch_playlist(VID, radio=True)["tracks"][0]["videoId"], VID)
        self.assertEqual(legacy.calls[-1], ("queue", VID, 25, True))

    def test_explore_only_labels_actual_provider_sections(self):
        page = {"contents": [
            {"musicCarouselShelfRenderer": {
                "header": {"musicCarouselShelfBasicHeaderRenderer": {"title": {
                    "runs": [{"text": "Top songs"}]}}},
                "contents": [song_result()],
            }},
        ]}
        explore = parse_explore(page)
        self.assertEqual(explore["top_songs"]["items"][0]["videoId"], VID)
        self.assertEqual(explore["new_releases"], [])
        self.assertEqual(explore["new_videos"], [])
        with self.assertRaises(GuestDiscoveryUnavailable):
            parse_explore({"contents": []})

    def test_native_moods_and_public_playlists(self):
        mood = {"contents": [{"musicCarouselShelfRenderer": {
            "header": {"musicCarouselShelfBasicHeaderRenderer": {
                "title": {"runs": [{"text": "Energize"}]}}},
            "contents": [{"musicNavigationButtonRenderer": {
                "buttonText": {"runs": [{"text": "Workout"}]},
                "clickCommand": {"browseEndpoint": {"params": "EgWKAQIIAWo"}}
            }}],
        }}]}
        playlist = {"contents": [{"musicTwoRowItemRenderer": {
            "title": {"runs": [{"text": "Real workout playlist",
                               "navigationEndpoint": {"browseEndpoint": {
                                   "browseId": "VLPL0123456789ABCDE"}}}]},
        }}]}
        self.assertEqual(parse_mood_categories(mood)["Energize"][0]["title"], "Workout")
        self.assertEqual(parse_mood_playlists(playlist)[0]["playlistId"], "PL0123456789ABCDE")
        reqs = []
        def provider(endpoint, body, key, version):
            reqs.append(body)
            return playlist if body.get("params") else mood
        native = NativeGuestDiscovery(fetch_home=lambda: BOOT, send_json=provider)
        legacy = Legacy()
        client = NativeFirstPublicClient(native, legacy)
        self.assertEqual(client.get_mood_categories()["Energize"][0]["title"], "Workout")
        self.assertEqual(client.get_mood_playlists("EgWKAQIIAWo")[0]["playlistId"],
                         "PL0123456789ABCDE")
        self.assertEqual(reqs[0]["browseId"], "FEmusic_moods_and_genres")
        self.assertEqual(reqs[-1]["params"], "EgWKAQIIAWo")
        self.assertEqual(reqs[-1]["browseId"], "FEmusic_moods_and_genres_category")
        self.assertEqual(legacy.calls, [])

    def test_explore_and_moods_public_fallback(self):
        guest = NativeGuestDiscovery(fetch_home=lambda: BOOT,
                                     send_json=lambda *args: {"contents": []})
        legacy = Legacy()
        client = NativeFirstPublicClient(guest, legacy)
        self.assertEqual(client.get_explore()["new_videos"], [])
        self.assertTrue(client.get_mood_categories()["Moods"])
        self.assertTrue(client.get_mood_playlists("EgWKAQIIAWo"))
        self.assertEqual([item[0] for item in legacy.calls],
                         ["explore", "moods", "mood_playlists"])
        with self.assertRaises(ValueError):
            guest.get_mood_playlists("../unsafe")

    def test_large_home_feed_preserves_real_fallback_shelves(self):
        page = {"contents": [{"musicCarouselShelfRenderer": {
            "header": {"musicCarouselShelfBasicHeaderRenderer": {"title": {
                "runs": [{"text": "New music"}]}}},
            "contents": [song_result()],
        }}]}
        legacy = Legacy()
        native = NativeGuestDiscovery(fetch_home=lambda: BOOT,
                                      send_json=lambda *args: page)
        shelves = NativeFirstPublicClient(native, legacy).get_home(limit=10)
        self.assertEqual([x["title"] for x in shelves],
                         ["New music", "Fallback public Home"])
        self.assertEqual(legacy.calls, [("home", 10)])

    def test_native_charts_related_and_artist_releases(self):
        playlist_card = {"musicTwoRowItemRenderer": {
            "title": {"runs": [{"text": "Daily Top Playlist",
                               "navigationEndpoint": {"browseEndpoint": {
                                   "browseId": "VLPL0123456789ABCDE"}}}]},
        }}
        release_card = {"musicTwoRowItemRenderer": {
            "title": {"runs": [{"text": "Actual release",
                               "navigationEndpoint": {"browseEndpoint": {
                                   "browseId": "MPREb_album123456",
                                   "browseEndpointContextSupportedConfigs": {
                                       "browseEndpointContextMusicConfig": {
                                           "pageType": "MUSIC_PAGE_TYPE_ALBUM"}}}}}]},
        }}
        chart_page = {"contents": [{"musicCarouselShelfRenderer": {
            "header": {"musicCarouselShelfBasicHeaderRenderer": {
                "title": {"runs": [{"text": "Daily Charts"}]}}},
            "contents": [playlist_card],
        }}]}
        related_page = {"contents": [{"musicCarouselShelfRenderer": {
            "header": {"musicCarouselShelfBasicHeaderRenderer": {
                "title": {"runs": [{"text": "Similar songs"}]}}},
            "contents": [song_result()],
        }}]}
        releases_page = {"contents": [release_card]}
        assert parse_charts(chart_page)["daily"][0]["playlistId"] == "PL0123456789ABCDE"
        seen = []
        def exchange(endpoint, payload, key, version):
            seen.append(payload)
            if payload.get("browseId") == "FEmusic_charts":
                return chart_page
            if payload.get("browseId") == "MPSRelated":
                return related_page
            return releases_page
        guest = NativeGuestDiscovery(fetch_home=lambda: BOOT, send_json=exchange)
        legacy = Legacy()
        source = NativeFirstPublicClient(guest, legacy)
        self.assertEqual(source.get_charts("TZ")["daily"][0]["playlistId"],
                         "PL0123456789ABCDE")
        self.assertEqual(seen[0]["context"]["client"]["gl"], "TZ")
        self.assertEqual(source.get_song_related("MPSRelated")[0]["title"],
                         "Similar songs")
        releases = source.get_artist_albums("UCArtist987654321", "ABC_DEF", limit=20)
        self.assertEqual(releases[0]["browseId"], "MPREb_album123456")
        self.assertEqual(seen[-1]["params"], "ABC_DEF")
        self.assertEqual(legacy.calls, [])

    def test_charts_related_and_releases_fallback(self):
        guest = NativeGuestDiscovery(fetch_home=lambda: BOOT,
                                     send_json=lambda *args: {"contents": []})
        legacy = Legacy()
        client = NativeFirstPublicClient(guest, legacy)
        self.assertEqual(client.get_charts("TZ")["daily"][0]["title"], "Public chart")
        self.assertEqual(client.get_song_related("MPSRelated")[0]["title"], "Public related")
        self.assertEqual(client.get_artist_albums("UCArtist987654321", "ABC_DEF")[0]["title"],
                         "Public release")
        self.assertEqual([x[0] for x in legacy.calls],
                         ["charts", "related", "artist_albums"])
        with self.assertRaises(ValueError):
            guest.get_charts("Tz")
        with self.assertRaises(ValueError):
            guest.get_artist_albums("UCArtist987654321", "?bad")

    def test_public_watch_queue_preserves_provider_lyrics_and_related_tabs(self):
        queue = {"contents": [
            {"playlistPanelVideoRenderer": {"title": {"runs": [{"text": "First"}]},
                                            "videoId": VID}},
            {"playlistPanelVideoRenderer": {"title": {"runs": [{"text": "Second"}]},
                                            "videoId": NEXT_ID}},
        ], "tabs": [
            {"tabRenderer": {"endpoint": {"browseEndpoint": {
                "browseId": "MPLYt12345",
                "browseEndpointContextSupportedConfigs": {
                    "browseEndpointContextMusicConfig": {
                        "pageType": "MUSIC_PAGE_TYPE_TRACK_LYRICS"}}}}}},
            {"tabRenderer": {"endpoint": {"browseEndpoint": {
                "browseId": "MPSrelated123",
                "browseEndpointContextSupportedConfigs": {
                    "browseEndpointContextMusicConfig": {
                        "pageType": "MUSIC_PAGE_TYPE_TRACK_RELATED"}}}}}},
        ]}
        result = parse_watch_queue(queue, VID)
        self.assertEqual([item["videoId"] for item in result["tracks"]], [VID, NEXT_ID])
        self.assertEqual(result["lyrics"], "MPLYt12345")
        self.assertEqual(result["related"], "MPSrelated123")

    def test_native_artist_preserves_real_see_all_browse_and_params(self):
        from services.ytmusicapi_gateway.native_guest import parse_artist
        song = song_result()
        page = {
            "header": {"musicImmersiveHeaderRenderer": {
                "title": {"runs": [{"text": "Real Artist"}]},
            }},
            "contents": [
                {"musicShelfRenderer": {
                    "title": {"runs": [{"text": "Songs",
                                        "navigationEndpoint": {"browseEndpoint": {
                                            "browseId": "VLPL0123456789ABCDE"}}}]},
                    "contents": [song],
                }},
                {"musicCarouselShelfRenderer": {
                    "header": {"musicCarouselShelfBasicHeaderRenderer": {
                        "title": {"runs": [{"text": "Albums",
                                            "navigationEndpoint": {"browseEndpoint": {
                                                "browseId": "UCArtist987654321",
                                                "params": "EgZhbGJ1bXM"}}}]}}},
                    "contents": [{"musicTwoRowItemRenderer": {
                        "title": {"runs": [{"text": "Public Album",
                                            "navigationEndpoint": {"browseEndpoint": {
                                                "browseId": "MPREb_album123456"}}}]},
                    }}],
                }},
            ],
        }
        result = parse_artist(page, "UCArtist987654321")
        self.assertEqual(result["songs"]["browseId"], "VLPL0123456789ABCDE")
        self.assertEqual(result["albums"]["browseId"], "UCArtist987654321")
        self.assertEqual(result["albums"]["params"], "EgZhbGJ1bXM")
        self.assertEqual(result["albums"]["results"][0]["browseId"], "MPREb_album123456")
        self.assertNotIn("params", result["songs"])

    def test_large_public_mood_response_has_endpoint_specific_byte_ceiling(self):
        from services.ytmusicapi_gateway.native_guest import (
            MAX_BYTES, MAX_MOOD_BYTES, NativeGuestDiscovery,
        )
        self.assertEqual(MAX_BYTES, 2_000_000)
        self.assertEqual(MAX_MOOD_BYTES, 8_000_000)
        # The public category may have hundreds of cards. All other queries
        # retain the stricter 2 MB defensive response-size boundary.
        body = b'{"publicEntries":"' + b"x" * 2_300_000 + b'"}'
        with patch("services.ytmusicapi_gateway.native_guest.urlopen",
                   side_effect=lambda request, timeout: BytesIO(body)):
            mood = NativeGuestDiscovery._post_json(
                "browse", {"browseId": "FEmusic_moods_and_genres_category",
                           "params": "EgWKAQIIAWo"},
                "public-key", "1.20261130.01.00")
            self.assertEqual(len(mood["publicEntries"]), 2_300_000)
            with self.assertRaises(GuestDiscoveryUnavailable):
                NativeGuestDiscovery._post_json(
                    "search", {"query": "music"},
                    "public-key", "1.20261130.01.00")
            with self.assertRaises(GuestDiscoveryUnavailable):
                NativeGuestDiscovery._post_json(
                    "browse", {"browseId": "FEmusic_home"},
                    "public-key", "1.20261130.01.00")

    def test_native_search_uses_distinct_public_provider_category_filters(self):
        from services.ytmusicapi_gateway.native_guest import PUBLIC_SEARCH_PARAMS
        requests = []
        def exchange(endpoint, payload, key, version):
            requests.append(payload)
            return {"contents": [song_result()]}
        native = NativeGuestDiscovery(send_json=exchange)
        for kind in ("songs", "videos", "artists", "albums", "playlists"):
            native.search("afrobeats", filter=kind)
            self.assertEqual(requests[-1]["params"], PUBLIC_SEARCH_PARAMS[kind])
            self.assertEqual(requests[-1]["query"], "afrobeats")
        self.assertEqual(len(set(PUBLIC_SEARCH_PARAMS.values())), 5)
        native.search("afrobeats")
        self.assertNotIn("params", requests[-1])
        self.assertEqual(len(requests), 6)

    def test_status_error_never_leaks_session_data(self):
        class BadLegacy(Legacy):
            def search(self, q, **kwargs):
                raise RuntimeError("token=privileged-session")
        client = NativeFirstPublicClient(
            NativeGuestDiscovery(fetch_home=lambda: "outdated"), BadLegacy())
        code, result = dispatch(YTMusicSource(client), "/v1/search?q=song")
        self.assertEqual(code, 502)
        self.assertNotIn("privileged-session", str(result))


if __name__ == "__main__":
    unittest.main()
