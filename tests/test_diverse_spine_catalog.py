import unittest
from scripts.diverse_spine_catalog import configs
from services.ytmusicapi_gateway.addon_registry import AddonRegistry

class DiverseSpineCatalogTests(unittest.TestCase):
    def test_distinct_catalog_recordings_keep_exact_identity_format_and_credit(self):
        registry = AddonRegistry(configs())
        cases = [
            ("Scheming Weasel", "addon:commons-wav:USUAN1100085", "Scheming Weasel (faster version)", "Kevin MacLeod", "audio/wav"),
            ("Broken Hands Improvisation", "addon:commons-guitarviol:broken-hands-improvisation", "Broken Hands Improvisation", "Thomas Brunkard", "audio/ogg"),
        ]
        for query, identifier, title, artist, mime in cases:
            with self.subTest(identifier=identifier):
                rows = registry.search_page(query, 1, 24)["results"]
                self.assertEqual([row["id"] for row in rows], [identifier])
                self.assertEqual((rows[0]["title"], rows[0]["artist"]), (title, artist))
                playback = registry.playback(identifier)
                self.assertEqual(playback["videoId"], identifier)
                master = playback["publisherAudio"]
                self.assertEqual(master["mimeType"], mime)
                self.assertIn(artist, master["credit"])
                self.assertEqual(master["licenseUrl"], "https://creativecommons.org/licenses/by/4.0/")
                self.assertFalse(playback["streamVerified"])
                self.assertFalse(playback["offlineAuthorized"])
        self.assertIsNone(registry.playback("addon:unknown:missing"))
