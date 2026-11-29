import assert from "node:assert/strict";
import { test } from "node:test";
import { rankRecommendations } from "./recommendations.ts";
const a = { id: "dQw4w9WgXcQ", title: "A real provider result", artist: "Artist A" };
const b = { id: "RgKAFK5djSk", title: "A different result", artist: "Artist B" };
const c = { id: "jNQXAC9IVRw", title: "Third result", artist: "Artist A" };
const d = { id: "aqz-KE-bpKQ", title: "Fourth result", artist: "Artist A" };
const now = Date.UTC(2026, 10, 29);
test("ranks only real provider candidates and excludes duplicates", () => {
  const result = rankRecommendations([a, a, b], [], [], { nowMs: now });
  assert.deepEqual(result.map(x => x.track.id), [a.id, b.id]);
});
test("favorite taste wins over neutral results", () => {
  const result = rankRecommendations([a, b], [b], [], { nowMs: now });
  assert.equal(result[0].track.id, b.id);
  assert.equal(result[0].reason, "favorite");
});
test("quick skip lowers affinity while replay raises it", () => {
  const signals = [
    { videoId: a.id, kind: "skip" as const, timestampMs: now },
    { videoId: b.id, kind: "replay" as const, timestampMs: now },
  ];
  assert.deepEqual(rankRecommendations([a, b], [], signals, { nowMs: now }).map(x => x.track.id), [b.id, a.id]);
});
test("old events fade with time", () => {
  const recent = rankRecommendations([a, b], [], [
    { videoId: b.id, kind: "replay", timestampMs: now - 100 },
  ], { nowMs: now });
  const old = rankRecommendations([a, b], [], [
    { videoId: b.id, kind: "replay", timestampMs: now - 1000 * 60 * 60 * 24 * 90 },
  ], { nowMs: now });
  assert.ok(recent[0].score > old[0].score);
});
test("diversity prevents a single artist dominating when choices exist", () => {
  const result = rankRecommendations([a, c, d, b], [], [], { nowMs: now, maxPerArtist: 2 });
  assert.deepEqual(result.map(x => x.track.id), [a.id, c.id, b.id, d.id]);
});
test("invalid IDs, bad dates and limits are ignored", () => {
  const bad = { ...a, id: "invalid!" };
  const result = rankRecommendations([bad, a], [], [
    { videoId: a.id, kind: "skip", timestampMs: Number.NaN },
  ], { nowMs: now, limit: 1 });
  assert.deepEqual(result.map(x => x.track.id), [a.id]);
  assert.deepEqual(rankRecommendations([a], [], [], { limit: 0 }), []);
});
test("unpersonalized cold-start preserves real provider order", () => {
  assert.deepEqual(rankRecommendations([b, a], [], [], { nowMs: now }).map(x => x.track.id), [b.id, a.id]);
});
