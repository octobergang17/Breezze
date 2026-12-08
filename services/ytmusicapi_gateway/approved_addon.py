"""Operator-approved HTTP music source, adapted from BitChord AddonClient.kt.

GPL-3.0-only. Copyright BitChord contributors; adapted from revision
06b658585891248bb7dafa117000b22540a96673, AddonClient.kt and AddonModels.kt.
Only an explicitly authorized catalog may be configured. No downloaded code,
device impersonation, login bypass, media proxy or credentials from clients.
"""
from __future__ import annotations

import json
import re
from time import monotonic, time
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler

from .catalog_pages import page_envelope
from .recording_audio import public_https

_SLUG = re.compile(r"[a-z][a-z0-9-]{0,19}")
_TRACK = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:-]{0,119}")
_MIME = {"mp3":"audio/mpeg","flac":"audio/flac","m4a":"audio/mp4",
         "aac":"audio/mp4","ogg":"audio/ogg","opus":"audio/ogg",
         "wav":"audio/wav","webm":"audio/webm","mp4":"audio/mp4",
         "he-aac":"audio/mp4","vorbis":"audio/ogg"}
_MIMES = frozenset(_MIME.values())
_MANIFEST_FORMATS = frozenset(("hls", "m3u8", "application/x-mpegurl",
                               "application/vnd.apple.mpegurl", "dash", "mpd",
                               "application/dash+xml"))


def _bounded_number(value, maximum):
    """BitChord accepts numeric strings; avoid coercing booleans or composites.

    Only finite, positive values within the field's domain survive.
    """
    if isinstance(value, str):
        if not re.fullmatch(r"[0-9]{1,12}(?:\.[0-9]{1,6})?", value):
            return None
        value = float(value)
    if type(value) not in (int, float) or not 0 < value <= maximum:
        return None
    return value


def _bitrate_bps(answer):
    """Preserve explicit bps; legacy BitChord bitrate can be bps or kbps."""
    explicit = "bitrateBps" in answer
    value = _bounded_number(answer.get("bitrateBps") if explicit else answer.get("bitrate"), 20000000)
    if value is None:
        return None
    if not explicit and 0 < value <= 3000:
        value *= 1000
    return int(value) if 8000 <= value <= 20000000 else None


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
        self.protocol = config.get("protocol", "eclipse-http")
        if self.protocol not in ("eclipse-http", "convx-spine-http", "convx-spine-local"):
            raise ValueError("Unknown approved music source protocol")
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
        self._quality = "HIGH"
        self.preferred_quality = config.get("quality", "HIGH")
        if not isinstance(self.preferred_quality, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,40}", self.preferred_quality):
            raise ValueError("Invalid approved quality preference")
        # Artwork is permitted only on the configured media hosts or catalog host.
        self.artwork_hosts = self.hosts | {urlsplit(self.base).hostname}
        self.spine = None
        if self.protocol == "convx-spine-local":
            from .spine_runtime import SpineRuntime
            self.spine = SpineRuntime(config, self.base, self.opener)

    def _get(self, path, params=None):
        if self.spine is not None:
            if path == "/manifest.json":
                return {"id":self.slug,"resources":["search","stream"]}
            if path == "/search":
                return self.spine.call("searchTracks", [params["q"], 96, {"quality":params["quality"],"atmos":"off"}])
            if path.startswith("/stream/"):
                from urllib.parse import unquote
                identifier = self._identifier(unquote(path[len("/stream/"):]))
                return self.spine.call("getTrackStreamUrl", [identifier, params["quality"], {"quality":params["quality"],"atmos":"off"}])
            raise ValueError("Unsupported Spine operation")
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
        # Adapted from BitChord AddonClient.settingsFor / AddonModels artwork
        # (GPL-3.0, 06b658585891248bb7dafa117000b22540a96673).
        # Only the quality setting is negotiated; no arbitrary settings or auth.
        settings = manifest.get("settings", [])
        quality = next((x for x in settings[:64] if isinstance(x, dict) and x.get("key") == "quality"), None) if isinstance(settings, list) else None
        if quality is not None:
            raw = quality.get("options", [])
            options = [x["value"] for x in raw[:64] if isinstance(x, dict)
                       and isinstance(x.get("value"), str) and re.fullmatch(r"[A-Za-z0-9_-]{1,40}", x["value"])] if isinstance(raw, list) else []
            default = quality.get("default")
            if options:
                self._quality = next((x for x in options if x.casefold() == self.preferred_quality.casefold()),
                                     default if default in options else options[0])
            else:
                self._quality = self.preferred_quality
        else:
            self._quality = self.preferred_quality
        self._manifest_until = now + 60

    def _artwork(self, row):
        keys = ("albumCover", "artworkURL", "albumArtworkURL") if self.protocol in ("convx-spine-http", "convx-spine-local") else ("artworkURL", "albumArtworkURL")
        for key in keys:
            try:
                url = public_https(row.get(key))
            except ValueError:
                continue
            if urlsplit(url).hostname in self.artwork_hosts:
                return url
        return None

    def _identifier(self, value):
        if not isinstance(value,str) or not _TRACK.fullmatch(value) or ".." in value:
            raise ValueError("Invalid addon track ID")
        return value

    def search_window(self, query):
        """Normalize one bounded provider response, without dropping later pages."""
        if not isinstance(query,str) or not 1 <= len(query.strip()) <= 120:
            raise ValueError("Invalid addon query")
        self._admit()
        rows = self._get("/search", {"q":query.strip(),"quality":self._quality,"atmos":"off"}).get("tracks")
        if not isinstance(rows,list):
            raise RuntimeError("Invalid addon search")
        normalized = {}
        for row in rows[:600]:
            if not isinstance(row,dict):
                continue
            try:
                raw_id = row.get("id")
                # Preserve exact numeric IDs only when interoperable with JS.
                # String IDs remain byte-for-byte unchanged (including zeros).
                if type(raw_id) is int and 0 <= raw_id <= 9007199254740991:
                    raw_id = str(raw_id)
                ident = self._identifier(raw_id)
            except ValueError:
                continue
            title,artist = row.get("title"),row.get("artist")
            if not all(isinstance(x,str) and 1 <= len(x.strip()) <= 200 for x in (title,artist)):
                continue
            mix_hint = " ".join(str(row.get(k, ""))[:256] for k in ("audioMode", "audioModes", "audioQuality", "format", "codec", "fileCodec")).lower()
            if row.get("atmos", False) not in (False, 0, "0", "false") or re.search(r"atmos|360ra|dolby|eac3[_-]?joc|ec-?3", mix_hint):
                continue
            duration = _bounded_number(row.get("duration"), 86400)
            item = {"id":"addon:"+self.slug+":"+ident,"source":"addon","title":title.strip(),
                    "artist":artist.strip(),"artwork":self._artwork(row),"recordingKind":"song"}
            if duration is not None and duration >= 1:
                seconds = int(duration)
                item["duration"] = f"{seconds//60}:{seconds%60:02}"
            normalized.setdefault(item["id"],item)
        return list(normalized.values())

    def search_page(self, query, page, size):
        if type(page) is not int or not 1 <= page <= 50 or type(size) is not int or not 1 <= size <= 24:
            raise ValueError("Invalid addon page")
        items = self.search_window(query)
        start = (page-1)*size
        return page_envelope(items[start:start+size],page,size,start+size<len(items))

    @staticmethod
    def _spine_stream(answer, ident):
        """Map Convx ModuleStreamResponse to the shared progressive adapter.

        A trusted operator HTTP service exposes the Spine result contract;
        this does not install or execute Spine JS modules.
        """
        track = answer.get("track")
        if not isinstance(track, dict) or track.get("id") != ident:
            return None
        # Reject all conflicting, blocked or unrecognized transport declarations.
        if answer.get("streamType") not in (None, "", "file", "progressive"):
            return None
        if answer.get("url") is not None and answer.get("url") != answer.get("streamUrl"):
            return None
        if track.get("mimeType") and answer.get("mimeType") and track["mimeType"] != answer["mimeType"]:
            return None
        # Never allow nested metadata to hide flags on the outer envelope.
        for row in (answer, track):
            if (row.get("error") or row.get("encrypted", False) not in (False, 0, "0", "false") or
                row.get("atmos", False) not in (False, 0, "0", "false") or
                row.get("manifest") not in (None, "", "none") or
                row.get("mediaType") not in (None, "", "none", "audio") or
                row.get("streamType") not in (None, "", "file", "progressive")):
                return None
            hints = " ".join(str(row.get(k, ""))[:256] for k in
                             ("quality", "streamQuality", "audioQuality", "format", "audioMode", "audioModes", "codec", "fileCodec", "container", "containerFormat"))
            if re.search(r"atmos|dolby|360ra|eac3[_-]?joc|ec-?3", hints, re.I):
                return None
            if any(str(row.get(k, "")).strip().lower() in _MANIFEST_FORMATS
                   for k in ("format", "container", "containerFormat", "mimeType", "codec", "fileCodec")):
                return None
        # ModuleStreamTrack owns rendition metadata. Conflicting duplicate
        # codec, container or expiry values are rejected, not overwritten.
        result = dict(answer)
        for key in ("mimeType", "codec", "fileCodec", "format", "container", "containerFormat", "bitrate", "bitrateBps", "expiresAt"):
            if key in track and track[key] is not None and track[key] != "":
                if key in result and result[key] not in (None, "") and result[key] != track[key]:
                    return None
                result[key] = track[key]
        result["url"] = answer.get("streamUrl")
        return result

    def playback(self, identifier):
        prefix = "addon:"+self.slug+":"
        if not isinstance(identifier,str) or not identifier.startswith(prefix):
            return None
        ident = self._identifier(identifier[len(prefix):])
        self._admit()
        answer = self._get("/stream/"+quote(ident,safe=""),{"quality":self._quality,"atmos":"off"})
        # Some Eclipse responses echo a recording identity. If supplied,
        # it must agree with the exact requested ID, never silently relabel.
        for field in ("id", "trackId"):
            if field in answer:
                value = answer[field]
                if type(value) is int and 0 <= value <= 9007199254740991:
                    value = str(value)
                if value != ident:
                    return None
        if self.protocol in ("convx-spine-http", "convx-spine-local"):
            answer = self._spine_stream(answer, ident)
            if answer is None:
                return None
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
        # A manifest format or immersive flag must not be disguised by an
        # otherwise acceptable declared progressive MIME type.
        if (any(str(answer.get(key, "")).strip().lower() in _MANIFEST_FORMATS
                for key in ("format", "container", "containerFormat", "streamType")) or
            answer.get("atmos", False) not in (False, 0, "0", "false")):
            return None
        # Adapted from imported BitChord web addons/models.ts and media.ts.
        # Accept declared progressive codec aliases, not manifest transports.
        mix_hint = " ".join(str(answer.get(key, ""))[:256] for key in
                            ("quality", "streamQuality", "audioQuality", "format", "audioMode", "audioModes", "codec", "fileCodec", "container", "containerFormat"))
        if re.search(r"atmos|dolby|360ra|eac3[_-]?joc|ec-?3", mix_hint, re.I):
            return None
        declared = answer.get("mimeType")
        codec = str(answer.get("codec") or answer.get("fileCodec") or answer.get("format") or answer.get("container") or answer.get("containerFormat") or "").lower()
        mime = declared or _MIME.get(codec)
        if declared and codec in _MIME and _MIME[codec] != declared:
            return None
        if not isinstance(mime,str) or mime not in _MIMES:
            return None
        expires = answer.get("expiresAt")
        # Optional grant expiry uses the gateway's epoch-millisecond contract.
        # Do not guess units or retain an explicitly expired/invalid grant.
        if "expiresAt" in answer and (type(expires) is not int or
            not int(time() * 1000) < expires <= 9007199254740991):
            return None
        bitrate = _bitrate_bps(answer)
        return {"provider":"addon","videoId":identifier,"mode":"publisher_audio",
                "status":"APPROVED_ADDON_STREAM_ATTEMPT","streamVerified":False,
                "publisherAudio":{"url":url,"mimeType":mime,"credit":self.credit.strip(),
                    "sourceUrl":self.source_url,"licenseUrl":self.rights_url,
                    **({"bitrate":bitrate} if bitrate is not None else {}),
                    **({"expiresAt":expires} if expires is not None else {})},
                "offlineAuthorized":False}
