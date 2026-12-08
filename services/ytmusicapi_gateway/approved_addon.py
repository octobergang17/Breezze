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
_IMMERSIVE = re.compile(r"atmos|dolby|eac3[_-]?joc|ec-?3|360ra", re.I)


def immersive_mix(row):
    # Port of BitChord AddonTrack.isDolbyAtmos, expanded for 360RA.
    modes = row.get("audioModes")
    fields = [row.get(key) for key in ("audioQuality", "audioMode", "format", "codec", "fileCodec", "mimeType", "quality", "streamQuality")]
    if isinstance(modes, list):
        fields.extend(modes[:16])
    return row.get("atmos") is True or any(_IMMERSIVE.search(value[:256]) for value in fields if isinstance(value, str))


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
        self.quality = config.get("quality", "HIGH")
        if not isinstance(self.quality, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,32}", self.quality):
            raise ValueError("Invalid configured quality")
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
        artwork_hosts = config.get("artworkHosts", [])
        if not isinstance(artwork_hosts, list) or len(artwork_hosts) > 16:
            raise ValueError("Invalid artwork host list")
        for host in artwork_hosts:
            if not isinstance(host, str) or not re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z]{2,63}", host):
                raise ValueError("Invalid artwork host")
            public_https("https://" + host)
        self.artwork_hosts = frozenset(artwork_hosts)
        self.opener = opener or build_opener(NoRedirect()).open
        self.clock = clock
        self._manifest_until = 0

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
        # BitChord declares supported quality values in its manifest settings.
        # Only an operator-selected tier is sent, never arbitrary client parameters.
        settings = manifest.get("settings")
        tiers = set()
        quality_declared = False
        if isinstance(settings, list):
            for setting in settings[:32]:
                if not isinstance(setting, dict) or setting.get("key") != "quality":
                    continue
                quality_declared = True
                options = setting.get("options")
                if isinstance(options, list):
                    for option in options[:32]:
                        value = option.get("value") if isinstance(option, dict) else None
                        if isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,32}", value):
                            tiers.add(value)
                break
        if (tiers and self.quality not in tiers) or (self.quality != "HIGH" and (not quality_declared or not tiers)):
            raise RuntimeError("Configured audio tier is not advertised by the catalog")
        self._manifest_until = now + 60

    def _identifier(self, value):
        if not isinstance(value,str) or not _TRACK.fullmatch(value) or ".." in value:
            raise ValueError("Invalid addon track ID")
        return value

    def _artwork(self, row):
        # Preserve source artwork in BitChord's track-first, album-second order.
        for key in ("artworkURL", "albumArtworkURL"):
            try:
                url = public_https(row.get(key))
            except ValueError:
                continue
            if urlsplit(url).hostname in self.artwork_hosts:
                return url
        return None

    def search_page(self, query, page, size):
        if not isinstance(query,str) or not 1 <= len(query.strip()) <= 120:
            raise ValueError("Invalid addon query")
        if type(page) is not int or not 1 <= page <= 50 or type(size) is not int or not 1 <= size <= 24:
            raise ValueError("Invalid addon page")
        self._admit()
        rows = self._get("/search", {"q":query.strip(),"quality":self.quality,"atmos":"off"}).get("tracks")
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
            if immersive_mix(row):
                continue
            duration = row.get("duration")
            item = {"id":"addon:"+self.slug+":"+ident,"source":"addon","title":title.strip(),
                    "artist":artist.strip(),"artwork":self._artwork(row),"recordingKind":"song"}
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
        answer = self._get("/stream/"+quote(ident,safe=""),{"quality":self.quality,"atmos":"off"})
        if (answer.get("error") or answer.get("encrypted",False) not in (False,0,"0","false") or
            answer.get("manifest","none") not in (None,"","none") or
            answer.get("mediaType","none") not in (None,"","none","audio") or
            immersive_mix(answer)):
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
