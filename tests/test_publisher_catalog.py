import http.client
import json
import threading
import unittest
from datetime import datetime, timezone, timedelta
from http.server import ThreadingHTTPServer
from pathlib import Path
from services.ytmusicapi_gateway.recording_audio import RecordingGrant, load_recording_grants, search_publisher_recordings
from services.ytmusicapi_gateway.server import make_handler

REGISTRY=Path(__file__).resolve().parents[1]/"services/ytmusicapi_gateway/publisher_recordings.json"

class PublisherCatalogTests(unittest.TestCase):
    def test_real_configured_master_is_searchable_once_without_stream_urls(self):
        grants=load_recording_grants(str(REGISTRY))
        results=search_publisher_recordings(grants,"Kevin MacLeod Monkeys Spinning Monkeys")
        self.assertEqual(len(results),1)
        self.assertEqual(results[0]["title"],"Monkeys Spinning Monkeys")
        self.assertEqual(results[0]["artists"],[{"name":"Kevin MacLeod"}])
        self.assertIn(results[0]["videoId"],grants)
        self.assertNotIn("https:",json.dumps(results))
        self.assertEqual(search_publisher_recordings(grants,"unrelated recording"),[])

    def test_expired_and_undescribed_grants_are_not_discovered(self):
        fields=("https://label.example/song.mp3","audio/mpeg","Artist","https://label.example/work","https://label.example/rights")
        expired=RecordingGrant(*fields,datetime.now(timezone.utc)-timedelta(seconds=1),title="Song",artist="Artist")
        old=RecordingGrant(*fields,None)
        self.assertEqual(search_publisher_recordings({"abcdefghijk":expired,"12345678901":old},"Song"),[])
        live=RecordingGrant(*fields,None,title="Song",artist="Artist")
        self.assertEqual(len(search_publisher_recordings({"abcdefghijk":live,"12345678901":live},"song artist")),1)

    def test_independent_http_discovery_and_playback_while_upstream_fails(self):
        class FailingSource:
            calls=0
            def search(self,*args):
                self.calls+=1
                raise RuntimeError("Provider unavailable")
        source=FailingSource()
        handler=make_handler(source,recording_grants=load_recording_grants(str(REGISTRY)),max_upstream=1)
        server=ThreadingHTTPServer(("127.0.0.1",0),handler)
        thread=threading.Thread(target=server.serve_forever,daemon=True)
        thread.start()
        def get(path):
            conn=http.client.HTTPConnection("127.0.0.1",server.server_port,timeout=3)
            try:
                conn.request("GET",path)
                response=conn.getresponse()
                return response.status,json.loads(response.read())
            finally:
                conn.close()
        try:
            # Open the upstream circuit before using the independent source.
            for _ in range(5):
                self.assertEqual(get("/v1/search?q=music")[0],502)
            status,body=get("/v1/publisher-tracks/search?q=Kevin+MacLeod")
            self.assertEqual(status,200)
            self.assertEqual(body["catalog"],"publisher-authorized")
            self.assertEqual(len(body["recordings"]),1)
            status,playback=get("/v1/playback/"+body["recordings"][0]["videoId"])
            self.assertEqual(status,200)
            self.assertEqual(playback["mode"],"publisher_audio")
            self.assertEqual(playback["publisherAudio"]["mimeType"],"audio/mpeg")
            self.assertEqual(source.calls,5)
            self.assertEqual(get("/v1/publisher-tracks/search?q=a&q=b")[0],400)
        finally:
            server.shutdown()
            server.server_close()
            handler.close_discovery_jobs()
            thread.join(2)
