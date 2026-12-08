"""Operator-approved HTTP music source, adapted from BitChord AddonClient.kt.

GPL-3.0-only. Copyright BitChord contributors; adapted from revision
06b658585891248bb7dafa117000b22540a96673, AddonClient.kt and AddonModels.kt.
Only an explicitly authorized catalog may be configured. No downloaded code,
device impersonation, login bypass, media proxy or credentials from clients.
"""
from __future__ import annotations

import json
import math
import re
from time import monotonic
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler

from .catalog_pages import page_envelope
from .recording_audio import public_https

_SLUG = re.compile(r"[a-z][a-z0-9-]{0,19}")
_TRACK = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:-]{0,119}")
_MIME = {"mp3":"audio/mpeg","flac":"audio/flac","m4a":"audio/mp4",
         "aac":"audio/mp4","ogg":"audio/ogg","opus":"audio/ogg",
         "wav":"audio/wav","webm":"audio/webm"}
_MIMES = frozenset(_MIME.values())


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class ApprovedAddon:
    """BitChord JSON wire protocol: manifest, search and exact-ID stream.

    The operator must have permission to offer the whole configured catalog.
    Server URLs and permitted media hostnames come exclusively from configuration.
    BitChord-only authentication, encrypted media and manifest transports are
    deliberately not supported by this progressive-audio adapter.
    """
    def __init__(self, config, *, opener=None, clock=monotonic):
        if not isinstance(config, dict) or config.get("scope") != "worldwide-full-stream":
            raise ValueError("An approved full-stream catalog is required")
        slug = config.get("id")
        if not isinstance(slug,str) or not _SLUG.fullmatch(slug):
            raise ValueError("Invalid addon ID")
        self.slug = slug
        self.base = public_https(config.get("baseUrl")).rstrip("/")
        if urlsplit(self.base).query:
            raise ValueError("Unexpected addon URL query")
        self.credit = config.get("credit")
        if not isinstance(self.credit,str) or not 1 <= len(self.credit.strip()) <= 240:
            raise ValueError("Missing catalog credit")
        self.source_url = public_https(config.get("sourceUrl"))
        self.rights_url = public_https(config.get("licenseUrl"))
        hosts = config.get("mediaHosts")
        if not isinstance(hosts,list) or not 1 <= len(hosts) <= 16:
            raise ValueError("Explicit media hosts required")
        for host in hosts:
            if not isinstance(host,str) or not re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z]{2,63}",host):
                raise ValueError("Invalid media host")
            public_https("https://"+host)
            if any(host == d or host.endswith("."+d) for d in
                   ("googlevideo.com","youtube.com","youtube-nocookie.com","youtu.be")):
                raise ValueError("Use authorized independent media hosts")
        self.hosts = frozenset(hosts)
        self.opener = opener or build_opener(NoRedirect()).open
        self.clock = clock
        self._manifest_until = 0
        self._params = {"quality":"HIGH", "atmos":"off"}
        quality = config.get("quality")
        if quality is not None and (not isinstance(quality,str) or not re.fullmatch(r"[A-Za-z0-9_.-]{1,40}",quality)):
            raise ValueError("Invalid operator quality preference")
        self.quality = quality

    def _get(self, path, params=None):
        url = self.base + path + ("?" + urlencode(params) if params else "")
        request = Request(url, headers={"Accept":"application/json","User-Agent":"Breezze/1.0"})
        with self.opener(request,timeout=5) as response:
            data = response.read(750001)
        if len(data)>750000:
            raise RuntimeError("Addon response exceeds limit")
        value = json.loads(data)
        if not isinstance(value,dict):
            raise RuntimeError("Invalid addon response")
        return value

    def _admit(self):
        now = self.clock()
        if self._manifest_until > now:
            return
        manifest = self._get("/manifest.json")
        if (manifest.get("id") != self.slug or
            not isinstance(manifest.get("resources"),list) or
            not all(x in manifest["resources"] for x in ("search","stream")) or
            manifest.get("bitchordAuth",False) not in (False,0,"0","false") or
            manifest.get("checkValidLossless",False) not in (False,0,"0","false")):
            raise RuntimeError("Addon is not compatible with the approved playback configuration")
        # BitChord AddonClient.settingsFor: match the declared wire values rather
        # than assuming every source recognizes the uppercase HIGH tier.
        # Only quality is negotiated here; arbitrary manifest defaults and
        # authentication settings are never forwarded. Atmos stays disabled.
        settings = manifest.get("settings")
        quality_setting = next((s for s in settings[:32] if isinstance(s,dict) and s.get("key")=="quality"),{}) if isinstance(settings,list) else {}
        raw_options = quality_setting.get("options")
        options = [o["value"] for o in raw_options[:32] if isinstance(o,dict) and isinstance(o.get("value"),str) and re.fullmatch(r"[A-Za-z0-9_.-]{1,40}",o["value"])] if isinstance(raw_options,list) else []
        if self.quality is not None:
            if options and self.quality not in options:
                raise RuntimeError("Operator quality is not declared by source")
            quality = self.quality
        else:
            quality = next((o for o in options if o.casefold()=="high"),None)
            default = quality_setting.get("default")
            if quality is None:
                quality = default if isinstance(default,str) and default in options else next(iter(options),"HIGH")
        self._params = {"quality":quality,"atmos":"off"}
        self._manifest_until = now + 60

    def _identifier(self, value):
        if not isinstance(value,str) or not _TRACK.fullmatch(value) or ".." in value:
            raise ValueError("Invalid addon track ID")
        return value

    def search_page(self, query, page, size):
        if not isinstance(query,str) or not 1 <= len(query.strip()) <= 120:
            raise ValueError("Invalid addon query")
        if type(page) is not int or not 1 <= page <= 50 or type(size) is not int or not 1 <= size <= 24:
            raise ValueError("Invalid addon page")
        self._admit()
        rows = self._get("/search", {"q":query.strip(),**self._params}).get("tracks")
        if not isinstance(rows,list):
            raise RuntimeError("Invalid addon search")
        normalized = {}
        for row in rows[:600]:
            if not isinstance(row,dict):
                continue
            try:
                ident = self._identifier(row.get("id"))
            except ValueError:
                continue
            title,artist = row.get("title"),row.get("artist")
            if not all(isinstance(x,str) and 1 <= len(x.strip()) <= 200 for x in (title,artist)):
                continue
            if row.get("atmos") is True or any(x in str(row.get("audioMode","")).lower() for x in ("atmos","360ra","dolby")):
                continue
            duration = row.get("duration")
            item = {"id":"addon:"+self.slug+":"+ident,"source":"addon","title":title.strip(),
                    "artist":artist.strip(),"artwork":None,"recordingKind":"song"}
            if type(duration) in (int,float) and math.isfinite(duration) and 0 < duration <= 86400:
                seconds = int(duration)
                item["duration"] = f"{seconds//60}:{seconds%60:02}"
            normalized.setdefault(item["id"],item)
        items = list(normalized.values())
        start = (page-1)*size
        return page_envelope(items[start:start+size],page,size,start+size<len(items))

    def playback(self, identifier):
        prefix = "addon:"+self.slug+":"
        if not isinstance(identifier,str) or not identifier.startswith(prefix):
            return None
        ident = self._identifier(identifier[len(prefix):])
        self._admit()
        answer = self._get("/stream/"+quote(ident,safe=""),self._params)
        if (answer.get("error") or answer.get("encrypted",False) not in (False,0,"0","false") or
            answer.get("manifest","none") not in (None,"","none") or
            answer.get("mediaType","none") not in (None,"","none","audio") or
            str(answer.get("audioMode","")).lower() in ("dolby_atmos","sony_360ra")):
            return None
        try:
            url = public_https(answer.get("url"))
        except ValueError:
            return None
        if urlsplit(url).hostname not in self.hosts:
            return None
        mime = answer.get("mimeType") or _MIME.get(str(answer.get("format","")).lower())
        if not isinstance(mime,str) or mime not in _MIMES:
            return None
        return {"provider":"addon","videoId":identifier,"mode":"publisher_audio",
                "status":"APPROVED_ADDON_STREAM_ATTEMPT","streamVerified":False,
                "publisherAudio":{"url":url,"mimeType":mime,"credit":self.credit.strip(),
                    "sourceUrl":self.source_url,"licenseUrl":self.rights_url},
                "offlineAuthorized":False}
