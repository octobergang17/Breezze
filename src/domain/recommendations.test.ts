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

test("each user's history and follows reorder the same neutral public candidates differently", () => {
  const alice = rankRecommendations([a, b, c], [], [], {
    nowMs: now, history: [a], following: ["Artist A"],
  });
  const bob = rankRecommendations([a, b, c], [], [], {
    nowMs: now, history: [b], following: ["Artist B"],
  });
  assert.equal(alice[0].track.id, a.id);
  assert.equal(bob[0].track.id, b.id);
  assert.equal(alice[0].reason, "followed artist");
  assert.equal(bob[0].reason, "followed artist");
});

test("a fresh profile preserves public candidate order without artificial likes", () => {
  assert.deepEqual(rankRecommendations([b, a, c], [], [], {
    nowMs: now, history: [], following: [],
  }).map(x=>x.track.id), [b.id,a.id,c.id]);
});

test("a user skip suppresses previously favored track without affecting other profiles", () => {
  const skipSignals = Array.from({length:3}, () => ({
    videoId: a.id, kind: "skip" as const, timestampMs: now,
  }));
  const disliked = rankRecommendations([a, b], [a], skipSignals, {nowMs:now});
  const other = rankRecommendations([a, b], [a], [], {nowMs:now});
  assert.equal(disliked[0].track.id, b.id);
  assert.equal(other[0].track.id, a.id);
});


test("malformed recommendation signals and metadata cannot poison ranking scores",()=>{
  const corrupt=[null,{videoId:a.id,kind:"constructor",timestampMs:now},{videoId:a.id,kind:"__proto__",timestampMs:now},{videoId:a.id,kind:"skip",timestampMs:0}] as unknown as Parameters<typeof rankRecommendations>[2];
  const rows=rankRecommendations([a,b],[],corrupt,{nowMs:now});
  assert.deepEqual(rows.map(x=>x.track.id),[a.id,b.id]);assert.ok(rows.every(x=>Number.isFinite(x.score)));
  const malformed=[null,{...a,title:42},{...b,artist:null},c] as unknown as typeof a[];
  assert.deepEqual(rankRecommendations(malformed,[],[],{nowMs:now}).map(x=>x.track.id),[b.id,c.id]);
});

test("unknown credits and duplicate library rows cannot create false affinity",()=>{
  const unknown={...a,artist:"Unknown artist"},other={...b,artist:" unknown ARTIST "};
  const rows=rankRecommendations([other,c],[unknown],[],{nowMs:now,following:["","Various artists"]});
  assert.equal(rows[0].score,0);
  assert.equal(rows[0].reason,"provider discovery");
  const once=rankRecommendations([c],[a],[],{history:[a],nowMs:now});
  const repeated=rankRecommendations([c],[a,a,a],[],{history:[a,a,a],nowMs:now});
  assert.deepEqual(repeated,once);
  assert.equal(rankRecommendations([{...c,artist:"Ａrtist   A"}],[a],[],{nowMs:now})[0].reason,"familiar artist");
});
