import unittest
from services.ytmusicapi_gateway.addon_registry import AddonRegistry


class FakeSource:
    def __init__(self, config):
        self.slug=config["id"]
        self.broken=config.get("broken",False)
        self.calls=[]
        self.count=config.get("count",24)
    def search_window(self, query):
        self.calls.append(("search",query))
        if self.broken:
            raise RuntimeError("Provider unavailable")
        return [{"id":f"addon:{self.slug}:{i}","title":f"Tone {i}","artist":"QA"} for i in range(self.count)]
    def playback(self, identifier):
        self.calls.append(("play",identifier))
        if self.broken:
            raise RuntimeError("Provider unavailable")
        return {"videoId":identifier,"mode":"publisher_audio"}


class AddonRegistryTests(unittest.TestCase):
    def test_parallel_catalogs_have_stable_pages_and_exact_playback_routing(self):
        registry=AddonRegistry([{"id":"a"},{"id":"b"}],factory=FakeSource)
        first=registry.search_page("tone",1,12)
        second=registry.search_page("tone",2,12)
        self.assertEqual(first["nextPage"],2)
        self.assertEqual([r["id"] for r in first["results"][:4]],["addon:a:0","addon:b:0","addon:a:1","addon:b:1"])
        self.assertEqual(second["results"][0]["id"],"addon:a:6")
        self.assertEqual(registry.sources["a"].calls,[("search","tone")])
        self.assertEqual(registry.playback("addon:b:5")["videoId"],"addon:b:5")
        self.assertEqual(registry.sources["b"].calls,[("search","tone"),("play","addon:b:5")])
        self.assertIsNone(registry.playback("addon:unknown:5"))
        self.assertEqual(registry.sources["a"].calls,[("search","tone")])

    def test_more_than_24_rows_are_paginated_without_repeat_searches(self):
        registry=AddonRegistry([{"id":"a","count":110},{"id":"b","count":50}],factory=FakeSource)
        rows=[]
        page=1
        while page is not None:
            result=registry.search_page("tone",page,24)
            rows.extend(row["id"] for row in result["results"])
            page=result["nextPage"]
        self.assertEqual(len(rows),146)
        self.assertEqual(len(set(rows)),146)
        self.assertEqual(rows[48:52],["addon:a:24","addon:b:24","addon:a:25","addon:b:25"])
        self.assertEqual(rows[-1],"addon:a:95")
        self.assertEqual(registry.sources["a"].calls,[("search","tone")])
        self.assertEqual(registry.sources["b"].calls,[("search","tone")])

    def test_broken_source_never_blocks_healthy_sibling(self):
        registry=AddonRegistry([{"id":"bad","broken":True},{"id":"good"}],factory=FakeSource)
        for i in range(6):
            page=registry.search_page("tone "+str(i),1,12)
            self.assertEqual(len(page["results"]),12)
            self.assertTrue(all(row["id"].startswith("addon:good:") for row in page["results"]))
        self.assertEqual(registry.stats()["bad"]["state"],"open")
        self.assertEqual(registry.stats()["good"]["state"],"closed")
        self.assertEqual(len(registry.sources["bad"].calls),5)
        self.assertEqual(registry.playback("addon:good:0")["videoId"],"addon:good:0")

    def test_linked_bit_chord_and_convx_sources_are_ordered_and_independent(self):
        from services.ytmusicapi_gateway.server import dispatch
        class LinkedSource(FakeSource):
            def playback(self, identifier):
                self.calls.append(("play",identifier))
                if self.broken:
                    raise RuntimeError("Provider unavailable")
                return {"videoId":identifier,"mode":"publisher_audio","publisherAudio":{
                    "url":f"https://{self.slug}.example/song.wav","mimeType":"audio/wav",
                    "credit":self.slug,"sourceUrl":f"https://{self.slug}.example/work",
                    "licenseUrl":f"https://{self.slug}.example/rights"}}
        catalog = "abcdefghijk"
        configs = [{"id":"bit","recordingLinks":{catalog:"42"}},
                   {"id":"convx","recordingLinks":{catalog:"other42"}}]
        registry = AddonRegistry(configs, factory=LinkedSource)
        status, result = dispatch(object(), "/v1/playback/"+catalog, external_source=registry)
        self.assertEqual(status, 200)
        self.assertEqual(result["videoId"], catalog)
        self.assertEqual(result["publisherAudio"]["credit"], "bit")
        self.assertEqual(result["publisherAudioOptions"][0]["credit"], "convx")
        self.assertFalse(result["streamVerified"])
        result = registry.playback("addon:convx:other42")
        self.assertEqual(result["videoId"], "addon:convx:other42")
        self.assertEqual(result["publisherAudio"]["credit"], "convx")
        registry.sources["bit"].broken = True
        result = registry.linked_playback(catalog)
        self.assertEqual(result["publisherAudio"]["credit"], "convx")
        registry.sources["convx"].broken = True
        self.assertEqual(registry.linked_playback(catalog)["status"], "LINKED_SOURCES_UNAVAILABLE")
        self.assertIsNone(registry.linked_playback("not-linked"))
        for bad in ({"bad":"42"}, {catalog:"../x"}, {catalog:42}, {catalog:"42","zyxwvutsrqp":"42"}):
            with self.assertRaises(ValueError):
                AddonRegistry([{"id":"bit","recordingLinks":bad}],factory=LinkedSource)

    def test_dual_only_cutover_blocks_legacy_audio_for_unmapped_tracks(self):
        from services.ytmusicapi_gateway.server import dispatch, make_handler
        catalog = "abcdefghijk"
        registry = AddonRegistry([{"id":"bit","recordingLinks":{catalog:"42"}}], factory=FakeSource)
        for query in ("", "?catalog=1", "?open-audio=1"):
            status, result = dispatch(object(), "/v1/playback/"+catalog+query, external_source=registry, dual_only=True)
            self.assertEqual(status, 200)
            self.assertEqual(result["status"], "LINKED_SOURCES_UNAVAILABLE")
            status, result = dispatch(object(), "/v1/playback/zyxwvutsrqp"+query, external_source=registry, dual_only=True)
            self.assertEqual(status, 200)
            self.assertEqual(result["status"], "DUAL_ENGINE_UNMAPPED")
        self.assertEqual(registry.sources["bit"].calls,[("play","addon:bit:42")]*3)
        with self.assertRaises(ValueError):
            make_handler(object(), dual_only=True)
        with self.assertRaises(ValueError):
            make_handler(object(), external_source=AddonRegistry([{"id":"bit"}],factory=FakeSource), dual_only=True)
        class VideoSource:
            def guest_playback(self, identifier):
                return {"videoId":identifier,"mode":"video"}
        status, result = dispatch(VideoSource(), "/v1/playback/"+catalog+"?guest=1", external_source=registry, dual_only=True)
        self.assertEqual((status,result["mode"]),(200,"video"))

    def test_duplicate_and_oversized_registries_rejected(self):
        with self.assertRaises(ValueError):
            AddonRegistry([{"id":"a"},{"id":"a"}],factory=FakeSource)
        with self.assertRaises(ValueError):
            AddonRegistry([{"id":str(i)} for i in range(5)],factory=FakeSource)
