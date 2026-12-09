"""Isolated HTTP drill: 1,000 paced sessions plus a 160-request two-replica burst."""
import asyncio
import json
import os
import threading
from services.ytmusicapi_gateway.bounded_http import BoundedHTTPServer
from time import monotonic
from uuid import uuid4
from services.ytmusicapi_gateway.operations import RedisRequestBudget, create_gateway_redis_client
from services.ytmusicapi_gateway.server import make_handler

class Source:
    def search(self, *args):
        return []

async def main():
    url = os.environ["BREEZZE_TEST_REDIS_URL"]
    key = "breezze:capacity:" + uuid4().hex
    # Match the production per-replica admission ceiling and use one shared
    # Redis pool for global/account budgets within each replica.
    max_connections = 96
    clients = [create_gateway_redis_client(url, max_connections) for _ in range(2)]
    budgets = [RedisRequestBudget(url, 6000, 600, namespace=key, client=client)
               for client in clients]
    servers = [BoundedHTTPServer(("127.0.0.1", 0), make_handler(
        Source(), shared_budget=b, max_upstream=8), max_connections=max_connections)
        for b in budgets]
    threads = [threading.Thread(target=s.serve_forever, daemon=True) for s in servers]
    for t in threads:
        t.start()
    active = peak = 0
    latencies, statuses = [], []
    semaphore = asyncio.Semaphore(max_connections * 2)
    async def request(port, *, record=True):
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
                payload = json.loads(body)
                error = payload.get("error", "") if isinstance(payload, dict) else ""
                if status == 200 and not isinstance(payload, (dict, list)):
                    raise ValueError("Unexpected JSON response")
            except Exception:
                status, error = 0, "transport_error"
            finally:
                elapsed = (monotonic()-start)*1000
                if record:
                    statuses.append(status)
                    latencies.append(elapsed)
                if writer:
                    writer.close()
                    await writer.wait_closed()
            return status, error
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
        # Exercise a two-replica burst at 80 simultaneous connections per
        # replica: provider saturation is an explicit 503, but quota-pool and
        # HTTP admission failures are not acceptable at this tested load.
        burst = await asyncio.gather(*(
            request(servers[i % 2].server_port, record=False)
            for i in range(160)
        ))
        p95 = sorted(latencies)[int(len(latencies)*0.95)-1]
        success = statuses.count(200)/len(statuses)
        burst_errors = [(status, error) for status, error in burst
                        if status not in (200, 503)
                        or (status == 200 and error)
                        or (status == 503 and error != "Music gateway is busy. Retry shortly.")]
        report = {"virtual_users":1000, "peak_active_sessions":peak,
                  "requests":len(statuses), "success_rate":success,
                  "burst_requests":len(burst),
                  "burst_overload_responses":sum(status == 503 for status, _ in burst),
                  "p95_ms":round(p95,2), "elapsed_seconds":round(monotonic()-start,2)}
        print(json.dumps(report), flush=True)
        assert peak == 1000 and len(statuses)==2000
        assert success >= 0.999, report
        assert len(burst) == 160 and not burst_errors, (report, burst_errors)
        assert p95 < 200, report
    finally:
        for s in servers:
            s.shutdown()
            s.server_close()
        for t in threads:
            t.join(3)
        budgets[0].client.delete(key)
        for client in clients:
            client.close()

if __name__ == "__main__":
    asyncio.run(main())
