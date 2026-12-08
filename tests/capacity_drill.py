"""Isolated HTTP capacity drill; 1,000 paced virtual users, no external provider."""
import asyncio
import json
import os
import statistics
import threading
from services.ytmusicapi_gateway.bounded_http import BoundedHTTPServer
from time import monotonic
from uuid import uuid4
from services.ytmusicapi_gateway.operations import RedisRequestBudget
from services.ytmusicapi_gateway.server import make_handler

class Source:
    def search(self, *args):
        return []

async def main():
    url = os.environ["BREEZZE_TEST_REDIS_URL"]
    key = "breezze:capacity:" + uuid4().hex
    # Test-only settings; production provider quota stays unchanged.
    budgets = [RedisRequestBudget(url, 6000, 600, namespace=key) for _ in range(2)]
    servers = [BoundedHTTPServer(("127.0.0.1", 0), make_handler(
        Source(), shared_budget=b, max_upstream=8)) for b in budgets]
    threads = [threading.Thread(target=s.serve_forever, daemon=True) for s in servers]
    for t in threads:
        t.start()
    active = peak = 0
    latencies, statuses = [], []
    semaphore = asyncio.Semaphore(64)
    async def request(port):
        async with semaphore:
            start = monotonic()
            writer = None
            try:
                reader, writer = await asyncio.open_connection("127.0.0.1", port)
                writer.write(f"GET /v1/search?q=synthetic HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n".encode())
                await writer.drain()
                raw = await reader.read()
                status = int(raw.split(b" ", 2)[1])
                body = raw.split(b"\r\n\r\n", 1)[1]
                if status == 200:
                    json.loads(body)
                statuses.append(status)
            except Exception:
                statuses.append(0)
            finally:
                latencies.append((monotonic()-start)*1000)
                if writer:
                    writer.close()
                    await writer.wait_closed()
    async def user(i):
        nonlocal active, peak
        active += 1
        peak = max(peak, active)
        try:
            # 50 new requests/sec, two calls per virtual session.
            await asyncio.sleep(i / 50)
            await asyncio.wait_for(request(servers[i % 2].server_port), timeout=10)
            await asyncio.sleep(20)
            await asyncio.wait_for(request(servers[(i+1) % 2].server_port), timeout=10)
        finally:
            active -= 1
    try:
        start = monotonic()
        await asyncio.gather(*(user(i) for i in range(1000)))
        p95 = sorted(latencies)[int(len(latencies)*0.95)-1]
        success = statuses.count(200)/len(statuses)
        report = {"virtual_users":1000, "peak_active_sessions":peak,
                  "requests":len(statuses), "success_rate":success,
                  "p95_ms":round(p95,2), "elapsed_seconds":round(monotonic()-start,2)}
        print(json.dumps(report), flush=True)
        assert peak == 1000 and len(statuses)==2000
        assert success >= 0.999, report
        assert p95 < 200, report
    finally:
        for s in servers:
            s.shutdown()
            s.server_close()
        for t in threads:
            t.join(3)
        budgets[0].client.delete(key)
        for b in budgets:
            b.client.close()

if __name__ == "__main__":
    asyncio.run(main())
