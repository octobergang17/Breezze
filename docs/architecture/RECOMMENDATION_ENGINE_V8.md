# Breezze V8 — local-first recommendation engine

**Implementation baseline:** deterministic local metadata ranking in `src/domain/recommendations.ts`, with contract tests. This is an initial explainable algorithm, not a claimed ML model and not a replica of Google, Apple or Spotify's private recommenders.

## Runtime

```mermaid
flowchart LR
  USER[User opt-in events: like, skip, replay, complete]
  HISTORY[Private history and favorites metadata]
  HOME[Live candidates from ytmusicapi shelves, queue and search]
  SCORER[Local deterministic affinity scorer]
  DIVERSE[Artist diversity + duplicate filter]
  UI[Ranked Breezze shelves and suggestions]
  USER --> SCORER
  HISTORY --> SCORER
  HOME --> SCORER --> DIVERSE --> UI
```

Use *only authentic candidates returned by the current sole ytmusicapi source*. Scoring may change order but never invent new YouTube IDs, songs, artwork or streaming rights. On-device events: playback started, completed, replayed, liked, playlist added, skipped, with user-provided timestamps and no audio bytes. Weights and ranking are transparent; time-decay prevents ancient sessions from dominating recommendations. Likes and repeated listens reinforce related artists, while quick skips reduce affinity. Diversity limits repeated artists in a small feed.

## Three-stage roadmap

1. **P1:** local taste signals, favorites and recent history; metadata-only canonical IDs; deterministic score, event deduplication and stable ranking, explicit clear-history and opt-in. Build this now.
2. **P2:** artist and song radio seeds from `get_watch_playlist`; mood/genre chips; queue reshuffling, lightweight exploration; user-tunable filters and explainable recommendations. Test with actual provider metadata.
3. **P3:** content-based embeddings or collaborative filtering only if there is sufficient consented data, licensing and scale. Do not scrape copyrighted lyrics/waveforms or user histories from other companies. A Kafka cluster and distributed vector search are **not** foundational requirements.

## Signals and safeguards

- Like: strong positive. Replay or completion: moderate positive. Skip early: negative. Search/add playlist: optional positive. **Do not infer a user's mood, identity or demographics** from limited data.
- The user's local `favorites` and `history` are already stored as track-ID metadata. New event tracking should be explicitly opt-in before any analytics or account sync.
- Restrict local event count and TTL; sensitive/private history never shared across accounts. A fresh user must see real editor's picks / provider home rows, not imaginary collaborative-filtering output.
- Maintain deterministic tests: positive signals outrank neutral, negative signals lower scores, no duplicate IDs, artist diversity and stable ties.
- Display "Because you liked ..." only when supported by an actual local signal and accessible metadata.
- **No waveform CNN, NLP catalog scraping or reinforcement-learning claim** until a genuine trained/validated model exists.

## Recommendation acceptance

Candidate pool comes only from live provider responses; no fabricated sources. UI remains responsive for ~100 candidates, repeatable for a fixed clock and same inputs. Benchmark low-end phones; track reason labels, avoid exposing raw user histories to backend logs. Handle missing artist metadata and deleted tracks safely.
