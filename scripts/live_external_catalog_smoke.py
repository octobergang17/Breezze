"""Opt-in provider smoke: real anonymous metadata and tiny stream range.

Never store media, emit signed URLs, generate access signatures, or report
audible playback from an HTTP response. Production promotion also needs
device-level playback and rights/attribution review.
"""
from urllib.parse import urlsplit
from urllib.request import Request, HTTPRedirectHandler, build_opener
from services.ytmusicapi_gateway.audius_public import PublicAudiusSource

# Explicit public hosts seen in provider infrastructure. Unrecognized node
# domains fail the smoke rather than widening network access automatically.
_ALLOWED_SUFFIXES = (
    "audius.co", "open-audio-validator.com", "figment.io", "theblueprint.xyz",
    "monophonic.digital", "staked.cloud", "audiusindex.org", "bdnodes.net",
    "jollyworld.xyz",
)


def trusted(url):
    parsed = urlsplit(url)
    host = parsed.hostname or ""
    return (parsed.scheme == "https" and parsed.username is None
            and parsed.password is None and parsed.port in (None, 443)
            and not parsed.fragment and any(host == suffix or host.endswith("." + suffix)
                                            for suffix in _ALLOWED_SUFFIXES))


class SafeRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not trusted(newurl):
            raise RuntimeError("Unrecognized external media redirect")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def main():
    adapter = PublicAudiusSource(timeout=8)
    result = adapter.search_page("instrumental", 1, 6)
    if not result["results"]:
        raise RuntimeError("No eligible anonymous recordings found")
    print("Live anonymous catalog search: passed")
    for track in result["results"][:3]:
        playback = adapter.playback(track["id"].split(":", 1)[1])
        if playback is None:
            continue
        url = playback["audio"]["url"]
        if not trusted(url):
            raise RuntimeError("Unrecognized stream endpoint")
        request = Request(url, headers={
            "Range": "bytes=0-1023",
            "User-Agent": "Breezze/1.0",
            "Accept": "audio/mpeg, audio/*",
        })
        with build_opener(SafeRedirect()).open(request, timeout=12) as response:
            content_type = response.headers.get_content_type()
            data = response.read(1024)
            status = response.status
        if status not in (200, 206) or content_type not in (
                "audio/mpeg", "audio/mp3", "application/octet-stream"):
            raise RuntimeError("Provider did not return an audio response")
        if len(data) < 16 or not (data.startswith(b"ID3") or
                                  (data[0] == 255 and data[1] & 224 == 224)):
            raise RuntimeError("Provider response is not recognizable MP3")
        print("Live public stream transport: passed (bounded bytes, not audible playback)")
        return
    raise RuntimeError("No selected recording remained streamable")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # Exception text can contain a signed media URL. Never print it.
        print("External provider smoke failed:", type(error).__name__)
        raise SystemExit(1) from None
