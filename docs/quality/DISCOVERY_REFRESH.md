# Fast public discovery refresh

A cold Home, Explore, Charts or Moods request still fetches current public metadata. After the fresh TTL (45 seconds by default), the next valid request can use that last successful result immediately for up to another 120 seconds. The gateway queues a refresh of that cache key instead of making the listener wait for upstream. Once the refresh succeeds or the grace window expires, normal fresh or cold behavior resumes. A failed refresh does not extend the grace window.

Each gateway process runs at most one refresh at a time and holds at most eight queued or running keys. Repeated stale reads coalesce; failed or deferred keys cool down briefly. The worker uses the existing upstream concurrency limit and circuit breaker, and never waits for an upstream slot. If only one gateway upstream slot is configured, the worker is disabled. The queue is in memory and best effort; queued work is dropped at shutdown and the next request may regenerate it. It is not a durable job service or a cross-replica cache.

Only explicitly allowlisted public discovery metadata enters the cache or queue. Search terms, account data, listening history, playback URLs and media never enter either. Incoming requests still pass the configured rate limits and account checks, and HTTP cache headers remain `no-store`. The loopback gateway metrics report aggregate queue counts and cache stale hits without keys or payloads.

To verify deterministically: `python -m unittest discover -s tests -p 'test_discovery_jobs.py' -v`. The HTTP test blocks the refresh on purpose, proves a cached stale response and a foreground search still complete, and then confirms the newest metadata is visible after the worker succeeds.
