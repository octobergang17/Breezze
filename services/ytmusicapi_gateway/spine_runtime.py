"""Restricted local port of the Convx Spine export contract.

Only operator-reviewed SHA-256-pinned source files are loaded. No remote code
installation, Python callbacks, filesystem bindings, credentials or arbitrary
network origins are exposed to JS. QuickJS is not an OS security boundary.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import re
from pathlib import Path
from time import monotonic
from urllib.parse import unquote, urljoin, urlsplit
from urllib.request import Request

from .recording_audio import public_https

_BOOT = r"""
var module = {exports:{}};
var exports = module.exports;
var __pending = [];
var __waiting = {};
var __sequence = 0;
var __result = null;
var __finished = false;
var __failed = false;
var console = Object.freeze({log(){}, warn(){}, error(){}, info(){}});
function fetch(url, options = {}) {
  return new Promise((resolve, reject) => {
    if (typeof url !== "string" || (options.method && options.method !== "GET") ||
        options.headers || options.body || options.credentials) {
      reject(new Error("Unsupported module request")); return;
    }
    if (__sequence >= 4) { reject(new Error("Module request budget exceeded")); return; }
    const id = ++__sequence;
    __waiting[id] = {resolve,reject};
    __pending.push({id,url});
  });
}
function __deliver(id, body) {
  const waiter = __waiting[id];
  if (!waiter) throw new Error("Unknown fetch request");
  delete __waiting[id];
  waiter.resolve({ok:true,status:200,json:async()=>JSON.parse(body),text:async()=>body});
}
function __start(name, args) {
  Promise.resolve().then(()=>module.exports[name](...args)).then(value=>{
    __result = typeof value==="string"?value:JSON.stringify(value);
    __finished = true;
  },()=>{__failed=true;__finished=true;});
}
"""

class SpineRuntime:
    def __init__(self, config, base, opener):
        self.base, self.opener = base.rstrip("/") + "/", opener
        digest, file = config.get("moduleSha256"), config.get("moduleFile")
        if not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest):
            raise ValueError("A pinned Spine module digest is required")
        if not isinstance(file, str) or not Path(file).is_absolute():
            raise ValueError("A local absolute Spine module path is required")
        with Path(file).open("rb") as source:
            raw = source.read(262145)
        if len(raw) > 262144 or not hmac.compare_digest(hashlib.sha256(raw).hexdigest(), digest):
            raise ValueError("Spine module digest or size mismatch")
        self.code = raw.decode("utf-8")
        import quickjs
        self.quickjs = quickjs

    def _fetch(self, value, remaining):
        if not isinstance(value, str) or len(value) > 2048 or value.startswith("//"):
            raise ValueError("Invalid Spine fetch URL")
        url = public_https(urljoin(self.base, value))
        parsed, base = urlsplit(url), urlsplit(self.base)
        path = unquote(parsed.path)
        if ((parsed.scheme, parsed.netloc) != (base.scheme, base.netloc) or
            not path.startswith(unquote(base.path)) or
            any(part in (".","..") for part in path.split("/")) or
            "\\" in path or "%" in path):
            raise ValueError("Spine fetch outside approved origin or path")
        request = Request(url, headers={"Accept":"application/json","User-Agent":"Breezze/1.0"})
        with self.opener(request, timeout=min(3, remaining)) as response:
            raw = response.read(524289)
        if len(raw) > 524288:
            raise ValueError("Spine response too large")
        text = raw.decode("utf-8")
        json.loads(text)
        return text

    def call(self, name, args):
        if name not in ("searchTracks", "getTrackStreamUrl"):
            raise ValueError("Unsupported Spine export")
        deadline = monotonic() + 6
        ctx = self.quickjs.Context()
        ctx.set_memory_limit(16 * 1024 * 1024)
        ctx.set_max_stack_size(512 * 1024)
        ctx.set_time_limit(0.25)
        try:
            ctx.eval(_BOOT)
            ctx.eval(self.code)
            if not ctx.eval('typeof module.exports.searchTracks === "function" && typeof module.exports.getTrackStreamUrl === "function"'):
                raise ValueError("Missing Spine exports")
            ctx.eval("__start(" + json.dumps(name) + "," + json.dumps(args, ensure_ascii=True) + ")")
            fetched = 0
            for _ in range(256):
                if monotonic() >= deadline:
                    break
                if ctx.eval("__finished"):
                    if ctx.eval("__failed"):
                        break
                    result = ctx.eval("__result")
                    if not isinstance(result, str) or len(result.encode("utf-8")) > 750000:
                        break
                    value = json.loads(result)
                    if not isinstance(value, dict) or value.get("error"):
                        break
                    return value
                pending = json.loads(ctx.eval("JSON.stringify(__pending.splice(0))"))
                for item in pending:
                    fetched += 1
                    remaining = deadline - monotonic()
                    if fetched > 4 or remaining <= 0 or type(item.get("id")) is not int:
                        raise ValueError("Spine request budget exceeded")
                    body = self._fetch(item.get("url"), remaining)
                    ctx.eval("__deliver(" + str(item["id"]) + "," + json.dumps(body, ensure_ascii=True) + ")")
                if not ctx.execute_pending_job() and not pending:
                    break
        except Exception:
            raise RuntimeError("Approved Spine module failed") from None
        raise RuntimeError("Approved Spine module returned no bounded result")
