"""Explicit live QA fixtures from two independent rights-attributed recordings.

This configuration is for acceptance tests, not a general commercial catalog.
No media bytes or remotely installed modules are stored.
"""
import hashlib
import json
from pathlib import Path
from scripts.open_spine_catalog import config

ROOT = Path(__file__).resolve().parents[1] / "services/ytmusicapi_gateway/spine_catalogs"
RECORDINGS = [
    {
        "slug": "commons-wav",
        "credit": "Kevin MacLeod (incompetech.com) · Scheming Weasel (faster version) · CC BY 4.0",
        "source": "https://commons.wikimedia.org/wiki/File:Kevin_MacLeod_-_Scheming_Weasel_(faster).wav"
    },
    {
        "slug": "commons-guitarviol",
        "credit": "Thomas Brunkard · Broken Hands Improvisation · CC BY 4.0",
        "source": "https://commons.wikimedia.org/wiki/File:Broken_Hands_Improvisation.ogg"
    }
]

def configs():
    # The original reviewed source retains the existing dual-only admission
    # mapping. The new independent recordings need no invented YouTube IDs.
    result = [config()]
    for row in RECORDINGS:
        path = ROOT / (row["slug"] + ".js")
        result.append({
            "id": row["slug"], "protocol": "convx-spine-local",
            "scope": "worldwide-full-stream", "baseUrl": "https://commons.wikimedia.org/wiki",
            "credit": row["credit"], "sourceUrl": row["source"],
            "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
            "mediaHosts": ["upload.wikimedia.org"],
            "moduleFile": str(path), "moduleSha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        })
    return result

if __name__ == "__main__":
    print(json.dumps(configs()))
