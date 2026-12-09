# 30 million audience capacity target

Planning assumption: 30 million total reachable/registered users, not 30 million simultaneous listeners. Concurrency and request rates below are engineering scenarios, not measured demand. A different concurrency target requires recalculation.

| Scenario | Concurrent listeners | Metadata/control RPS (1 call/30s/listener) | Audio delivery at 128 kbps |
|---|---:|---:|---:|
| 1% concurrent | 300,000 | 10,000 | 38.4 Gbps |
| 5% concurrent | 1,500,000 | 50,000 | 192 Gbps |
| 10% concurrent | 3,000,000 | 100,000 | 384 Gbps |
| 25% concurrent | 7,500,000 | 250,000 | 960 Gbps |

High-demand planning scenario (selected in the December 9 briefing): 7.5 million concurrent listeners at 320 kbps implies 2.4 Tbps of provider media delivery, or 1.08 PB per hour, excluding overhead and video. A threefold control-plane burst implies 750,000 requests/sec. These are design inputs, not capacity achieved. Provider-authorized direct delivery is essential; no public load generation or infrastructure changes are authorized by the model.

Plan for at least 3x short bursts, separately measure video bitrate and CDN overhead. Audio delivery is the authorized provider/CDN's responsibility; do not relay or store the full catalog through Breezze. Provider licenses and capacity agreements are independent prerequisites.

## Current measured boundary

The existing isolated drill exercises 1,000 paced virtual sessions, 2,000 requests, two loopback replicas and synthetic provider responses. It is not a public or commercial catalog benchmark. Shared gateway quota configuration currently has a 6,000/min maximum, i.e. 100 requests/sec across replicas sharing a namespace. The protected default is much smaller. Adding replicas does not raise that shared cap. Keep it intact until traffic policy and provider limits are deliberately designed.

## Implemented connection admission in this change

The active gateway now uses a bounded connection server (default 96, configuration range 4–256), with 15-second socket I/O timeout, bounded TCP backlog, best-effort 503 with Retry-After on saturation, and aggregate connection metrics. Existing per-account quota, shared quota, circuit breakers and ingress authorization stay unchanged. The existing 1,000-session drill uses the same server implementation. A socket saturation regression checks recovery without spawning unbounded request threads. This is a reliability prerequisite, not proof of target throughput.

## Production gates

- Separate edge request limits, authenticated-account limits and authorized upstream call budgets. Keep private responses out of shared cache.
- Deploy stateless regional gateways behind managed ingress and health checks; size replicas using measured CPU, memory, latency and actual provider quotas. Use shared public metadata cache/coalescing and bounded worker queues where appropriate.
- Scale Redis via measured shard capacity, avoid a single global hot key becoming the only admission path; preserve provider-wide contractual ceilings.
- Evaluate account storage, partitioning, per-user sync contention, privacy and recovery. Exercise real backups and multi-region restore.
- Test steps: 1k then 10k, 50k, 100k concurrent synthetic sessions, then target traffic shape in a dedicated approved environment. Include slow clients, burst traffic, cache misses, Redis outage, provider outage and reconnect storms. No unsolicited load against public services.
- Acceptance proposals: >=99.9% successful admitted valid requests, p95 <250 ms cached metadata, p95 <1s typical uncached metadata where upstream permits; report rejected traffic separately, error budgets and recovery times. No blanket green until full workload, commercial providers and physical devices are tested.
- Infrastructure sizing and any spending/plan change require user authorization. No deployment or plan upgrade in this change.
