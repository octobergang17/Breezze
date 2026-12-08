"""LRCLIB provider adapted from Convx's BitChord LrcLib.kt (GPL-3.0-only).
Public metadata signature only; no credentials, no lyrics persistence.
"""
import json
import math
import unicodedata
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, build_opener
from .approved_addon import NoRedirect

BASE = "https://lrclib.net/api/get"
AGENT = "Breezze/1.0 (https://github.com/octobergang17/Breezze)"

def _identity(value):
    return " ".join(unicodedata.normalize("NFKC",value).casefold().split()) if isinstance(value,str) else ""

def lookup_lyrics(title, artist, duration, *, opener=None):
    if not all(isinstance(s,str) and 1 <= len(s.strip()) <= 200 and not any(ord(c)<32 for c in s) for s in (title,artist)):
        raise ValueError("Invalid lyrics signature")
    if not isinstance(duration,str) or not duration.isascii() or not duration.isdecimal() or len(duration)>4 or not 1 <= int(duration) <= 3600:
        raise ValueError("Invalid recording duration")
    seconds=int(duration)
    request=Request(BASE+"?"+urlencode({"track_name":title.strip(),"artist_name":artist.strip(),"duration":seconds}),
                    headers={"Accept":"application/json","User-Agent":AGENT})
    try:
        with (opener or build_opener(NoRedirect()).open)(request,timeout=5) as response:
            data=response.read(250001)
    except HTTPError as error:
        if error.code==404:
            return None
        # Let the independent circuit recognize rate limits and transient failures.
        if error.code in (429,503,504):
            failure=RuntimeError("Lyrics provider temporarily unavailable")
            failure.status_code=error.code
            raise failure from None
        raise
    if len(data)>250000:
        raise RuntimeError("Lyrics response exceeds limit")
    record=json.loads(data)
    if not isinstance(record,dict) or record.get("instrumental") is True:
        return None
    actual=record.get("duration")
    if (type(actual) not in (int,float) or not math.isfinite(actual) or abs(actual-seconds)>2 or
        _identity(record.get("trackName"))!=_identity(title) or _identity(record.get("artistName"))!=_identity(artist)):
        return None
    # Preserve only source-supplied text and line timing; never invent words/times.
    for key in ("syncedLyrics","plainLyrics"):
        lyrics=record.get(key)
        if isinstance(lyrics,str) and lyrics.strip() and len(lyrics)<=60000:
            return {"source":"LRCLIB","lyrics":lyrics,"hasTimestamps":key=="syncedLyrics"}
    return None
