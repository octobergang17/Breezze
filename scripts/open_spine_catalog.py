"""Emit an explicit single-recording configuration for the reviewed native module.
This is not a commercial catalog or permission for other recordings.
"""
import hashlib
import json
from pathlib import Path

def config():
    path = Path(__file__).resolve().parents[1] / "services/ytmusicapi_gateway/spine_catalogs/incompetech_cc.js"
    return {
        "id":"incompetech-cc","protocol":"convx-spine-local","scope":"worldwide-full-stream",
        "baseUrl":"https://incompetech.com/music/royalty-free",
        "credit":"Monkeys Spinning Monkeys · Kevin MacLeod (incompetech.com) · CC BY 4.0",
        "sourceUrl":"https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1400011",
        "licenseUrl":"https://creativecommons.org/licenses/by/4.0/",
        "mediaHosts":["incompetech.com"],
        "moduleFile":str(path),"moduleSha256":hashlib.sha256(path.read_bytes()).hexdigest(),
        "recordingLinks":{"MdzF0rFOC9Y":"USUAN1400011"},
    }

if __name__ == "__main__":
    print(json.dumps(config()))
