"""
Drives a real party over the wire, the way two phones would.

Checks normal AutoPlay queue updates, queue capacity and host-only controls.

Usage: python jam_probe.py SERVER
Creates rooms on the explicitly specified test server. The server sweeps the
rooms after everybody disconnects.
"""

import argparse
import asyncio
import json
import time
import uuid

import websockets
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


def post(url, body):
    req = Request(
        url,
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urlopen(req, timeout=30) as resp:
        return json.loads(resp.read())


def identity(name):
    return {
        "userId": f"probe-{uuid.uuid4().hex[:12]}",
        "deviceId": f"dev-{uuid.uuid4().hex[:12]}",
        "displayName": name,
    }


def track(n, from_autoplay=False):
    return {
        "videoId": f"vid{n:04d}",
        "title": f"Track {n}",
        "artist": "Probe",
        "durationMs": 180000,
        "fromAutoplay": from_autoplay,
    }


class Member:
    """One phone: its socket, and whatever the server has told it so far."""

    def __init__(self, code, token, you, base):
        self.code = code
        self.token = token
        self.you = you
        self.ws_url = base.replace("https://", "wss://").replace("http://", "ws://")
        self.ws = None
        self.state = None

    async def connect(self):
        self.ws = await websockets.connect(
            f"{self.ws_url}/ws/parties/{self.code}",
            additional_headers={"Authorization": f"Bearer {self.token}"},
        )
        try:
            welcome = await self.wait_for("welcome")
            self.state = welcome["party"]["playback"]
        except BaseException:
            await self.close()
            raise

    async def wait_for(self, kind, matches=lambda frame: True, *, allow_error=False):
        """Adapt Convx's bounded test-protocol waitFor to BitChord's wire frames."""
        async def receive():
            while True:
                frame = json.loads(await self.ws.recv())
                if frame["type"] == "error" and not allow_error:
                    raise RuntimeError(f"unexpected error waiting for {kind}: {frame['error']}")
                if frame["type"] == "error" or (frame["type"] == kind and matches(frame)):
                    return frame

        try:
            return await asyncio.wait_for(receive(), timeout=6)
        except asyncio.TimeoutError as exc:
            raise TimeoutError(f"no {kind} frame within six seconds") from exc

    async def drain_until_pong(self):
        # A matching pong is ordered after earlier broadcasts on the same socket.
        marker = time.time_ns() // 1_000_000
        await self.ws.send(json.dumps({"type": "ping", "clientMs": marker}))
        await self.wait_for("pong", lambda frame: frame["clientMs"] == marker)

    async def control(self, action, *, allow_error=False, **fields):
        await self.ws.send(json.dumps({"type": "control", "action": action, **fields}))
        # The server publishes activity after all queue and state broadcasts.
        reply = await self.wait_for(
            "activity", lambda frame: frame["action"] == action, allow_error=allow_error,
        )
        return [(reply["error"], reply["message"])] if reply["type"] == "error" else []

    async def sync_queue(self):
        await self.drain_until_pong()
        await self.ws.send(json.dumps({"type": "syncQueue"}))
        return (await self.wait_for("queue"))["queue"]

    async def close(self):
        if self.ws:
            await self.ws.close()


async def make_party(base, host_name="Host"):
    body = post(f"{base}/api/parties", identity(host_name))
    host = Member(body["code"], body["token"], body["you"], base)
    await host.connect()
    return host


async def join(base, code, name):
    body = post(f"{base}/api/parties/{code}/join", identity(name))
    guest = Member(body["code"], body["token"], body["you"], base)
    await guest.connect()
    return guest


def matches_queue(queue, index, numbers):
    return queue["index"] == index and [item["videoId"] for item in queue["items"]] == [
        track(i)["videoId"] for i in numbers
    ]


async def probe_normal(base, report):
    """The happy path, so a failure below means something other than the setup."""
    host = await make_party(base)
    try:
        await host.control(
            "setQueue",
            queue=[track(i) for i in range(5)],
            queueIndex=0,
        )
        errs = await host.control("queueAdd", tracks=[track(100 + i, True) for i in range(10)])
        q = await host.sync_queue()
        report("top-up with room to spare", not errs and matches_queue(q, 0, [*range(5), *range(100, 110)]),
               f"errors={errs} len={len(q['items'])}")
    finally:
        await host.close()


async def probe_queue_index_lost(base, report):
    """
    A queue whose current track is not in it -- what the app publishes whenever
    the playing item is a device file, since those are stripped from the list
    but the index is still looked up in the stripped copy.
    """
    host = await make_party(base)
    try:
        await host.control("setQueue", queue=[track(i) for i in range(20)], queueIndex=-1)
        q = await host.sync_queue()
        errs = await host.control("queueAdd", tracks=[track(200 + i, True) for i in range(10)])
        after = await host.sync_queue()
        report("top-up after queueIndex -1", not errs and matches_queue(q, -1, range(20)) and
               matches_queue(after, -1, [*range(20), *range(200, 205)]),
               f"errors={errs} before={len(q['items'])} after={len(after['items'])}")
    finally:
        await host.close()


async def probe_full_queue(base, report):
    """Preserve the queue and reject an AutoPlay top-up at capacity."""
    host = await make_party(base)
    try:
        await host.control("setQueue", queue=[track(i) for i in range(26)], queueIndex=0)
        errs = await host.control("queueAdd", allow_error=True, tracks=[track(300 + i, True) for i in range(10)])
        q = await host.sync_queue()
        report("full queue rejects an AutoPlay top-up", [code for code, _ in errs] == ["queue_full"] and
               matches_queue(q, 0, range(26)),
               f"errors={errs} len={len(q['items'])}")
    finally:
        await host.close()


async def probe_listener_supplier(base, report):
    """Keep host-only queue controls in effect during a host disconnect."""
    host = await make_party(base)
    guest = None
    try:
        guest = await join(base, host.code, "Listener")
        await host.control("setQueue", queue=[track(i) for i in range(3)], queueIndex=0)
        await host.control("setHostOnlyControl", enabled=True)
        # Disconnect the host while retaining its membership and control policy.
        await host.ws.close()
        status = await guest.wait_for("members", lambda frame: any(
            m["isHost"] and not m["connected"] for m in frame["members"]
        ))
        members = status["members"]
        host_connected = [m["connected"] for m in members if m["isHost"]]
        errs = await guest.control("queueAdd", allow_error=True, tracks=[track(400 + i, True) for i in range(5)])
        q = await guest.sync_queue()
        report("locked party rejects guest top-up while the host is offline",
               host_connected == [False] and [code for code, _ in errs] == ["host_only"] and
               matches_queue(q, 0, range(3)),
               f"errors={errs} hostConnected={host_connected}")
    finally:
        if guest:
            await guest.close()
        await host.close()


async def probe_autoplay_flag_on_join(base, report):
    """
    AutoPlay is party-wide. A joiner sends its own preference on the way in --
    does joining with it off turn it off for everybody?
    """
    body = post(f"{base}/api/parties", {**identity("Host"), "autoplayEnabled": True})
    host = Member(body["code"], body["token"], body["you"], base)
    await host.connect()
    guest = None
    try:
        before = (host.state or {}).get("autoplayEnabled")
        gbody = post(
            f"{base}/api/parties/{host.code}/join",
            {**identity("Listener"), "autoplayEnabled": False},
        )
        guest = Member(gbody["code"], gbody["token"], gbody["you"], base)
        await guest.connect()
        await host.drain_until_pong()
        await host.ws.send(json.dumps({"type": "sync"}))
        after = (await host.wait_for("state"))["playback"]["autoplayEnabled"]
        report("joining with AutoPlay off leaves the party's setting alone",
               before is True and after is True and guest.state["autoplayEnabled"] is True, f"before={before} after={after}")
    finally:
        if guest:
            await guest.close()
        await host.close()


async def main(base):
    base = base.rstrip("/")
    print(f"probing {base}\n")
    results = []

    def report(name, ok, detail):
        results.append((name, ok, detail))
        print(f"  [{'PASS' if ok else 'FAIL'}] {name}\n         {detail}")

    probes = (
        probe_normal,
        probe_queue_index_lost,
        probe_full_queue,
        probe_listener_supplier,
        probe_autoplay_flag_on_join,
    )
    for index, probe in enumerate(probes):
        try:
            await probe(base, report)
        except Exception as exc:  # a probe that cannot run says so rather than hiding
            report(probe.__name__, False, f"probe itself failed: {exc!r}")
        # The server allows two party creations a minute per IP.
        if index < len(probes) - 1:
            await asyncio.sleep(31)

    print("\n--- summary ---")
    for name, ok, detail in results:
        print(f"{'PASS' if ok else 'FAIL'}  {name}")
    return 0 if results and all(ok for _, ok, _ in results) else 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Exercise rooms on an explicitly selected Breezze test server.")
    parser.add_argument("server", help="HTTP or HTTPS base URL for the test server")
    args = parser.parse_args()
    url = urlsplit(args.server)
    if url.scheme not in ("http", "https") or not url.hostname or url.username or url.password or url.query or url.fragment:
        parser.error("server must be an HTTP or HTTPS base URL without credentials, a query or a fragment")
    raise SystemExit(asyncio.run(main(args.server)))
