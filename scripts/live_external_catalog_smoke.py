"""Opt-in provider smoke: real anonymous metadata and tiny stream range.

Never store media, emit signed URLs, generate access signatures, or report
audible playback from an HTTP response. Production promotion also needs
device-level playback and rights/attribution review.
"""
from urllib.error import HTTPError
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


class SmokeFailure(RuntimeError):
    """Only fixed diagnostic labels, never upstream exception strings."""


class SafeRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not trusted(newurl):
            raise SmokeFailure("UNRECOGNIZED_MEDIA_REDIRECT")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def main():
    adapter = PublicAudiusSource(timeout=8)
    candidates = []
    # A single small page may contain exclusively gated or unavailable tracks.
    # Bound the search without changing the eligibility rules.
    for page in range(1, 4):
        print(f"Stage: anonymous-search page={page}", flush=True)
        result = adapter.search_page("instrumental", page, 12)
        candidates.extend(result["results"])
        print(f"Eligible recordings on page: {len(result['results'])}", flush=True)
        if len(candidates) >= 3 or result.get("nextPage") is None:
            break
    if not candidates:
        raise SmokeFailure("NO_ELIGIBLE_ANONYMOUS_RECORDINGS")
    print("Live anonymous catalog search: passed", flush=True)
    for index, track in enumerate(candidates[:3], 1):
        print(f"Stage: revalidate-access candidate={index}", flush=True)
        playback = adapter.playback(track["id"].split(":", 1)[1])
        if playback is None:
            continue
        url = playback["audio"]["url"]
        if not trusted(url):
            raise SmokeFailure("UNRECOGNIZED_STREAM_ENDPOINT")
        request = Request(url, headers={
            "Range": "bytes=0-1023",
            "User-Agent": "Breezze/1.0",
            "Accept": "audio/mpeg, audio/*",
        })
        print(f"Stage: bounded-media-request candidate={index}", flush=True)
        with build_opener(SafeRedirect()).open(request, timeout=12) as response:
            content_type = response.headers.get_content_type()
            data = response.read(1024)
            status = response.status
        print(f"Media response: HTTP {status}; bytes={len(data)}", flush=True)
        if status not in (200, 206) or content_type not in (
                "audio/mpeg", "audio/mp3", "application/octet-stream"):
            raise SmokeFailure("NON_AUDIO_RESPONSE")
        if len(data) < 16 or not (data.startswith(b"ID3") or
                                  (data[0] == 255 and data[1] & 224 == 224)):
            raise SmokeFailure("UNRECOGNIZED_MP3_HEADER")
        print("Live public stream transport: passed (bounded bytes, not audible playback)")
        return
    raise SmokeFailure("NO_REVALIDATED_STREAMABLE_RECORDING")


if __name__ == "__main__":
    try:
        main()
    except SmokeFailure as error:
        # SmokeFailure is raised only with fixed, local diagnostic labels.
        print("External provider smoke failed:", error.args[0], flush=True)
        raise SystemExit(1) from None
    except HTTPError as error:
        print("External provider smoke failed: HTTP", error.code, flush=True)
        raise SystemExit(1) from None
    except Exception as error:
        # Exception text can contain a signed media URL. Never print it.
        print("External provider smoke failed:", type(error).__name__, flush=True)
        raise SystemExit(1) from None
