import { test } from "node:test";
import assert from "node:assert/strict";
import { PlaybackDiagnostics, type PlaybackRuntime } from "./playbackDiagnostics.ts";

test("only real player starts qualify; automatic selections don't become taps", () => {
  let now=0;
  const meter=new PlaybackDiagnostics("ios",()=>now);
  meter.begin(1,"ytmusic","tap");
  now=50;
  meter.observe(1,"READY");
  meter.observe(1,"BUFFERING");
  assert.equal(meter.snapshot().rows.length,0);
  now=200;
  meter.observe(1,"PLAYING");
  meter.observe(1,"PLAYING");
  meter.begin(2,"ytmusic");
  now=500;
  meter.observe(2,"PLAYING");
  const result=meter.snapshot();
  assert.equal(result.runtime,"ios");
  assert.equal(result.rows[0].starts,2);
  assert.equal(result.rows[0].tapSamples,1);
  assert.equal(result.rows[0].averageTapToStartMs,200);
  assert.equal(result.rows[0].bufferCount,0);
});

test("duration measures rebuffering only, not seeks, pause, repeated events or stale attempts", () => {
  let now=0;
  const meter=new PlaybackDiagnostics("web",()=>now);
  meter.begin(1,"local");
  meter.observe(1,"PLAYING");
  now=20;
  meter.observe(1,"BUFFERING");
  now=50;
  meter.observe(1,"BUFFERING");
  now=150;
  meter.observe(1,"PLAYING");
  meter.observe(1,"SEEKING");
  now=200;
  meter.observe(1,"BUFFERING");
  meter.observe(1,"PLAYING");
  meter.observe(1,"PAUSED");
  meter.observe(1,"BUFFERING");
  now=220;
  meter.observe(1,"PLAYING");
  now=250;
  meter.observe(1,"BUFFERING");
  now=270;
  meter.begin(2,"ytmusic");
  meter.observe(1,"BUFFERING");
  meter.observe(1,"ERROR");
  assert.equal(meter.snapshot().rows.length,1);
  const row=meter.snapshot().rows[0];
  assert.equal(row.bufferCount,2);
  assert.equal(row.bufferTotalMs,150);
  assert.equal(row.failures.media,0);
});

test("same-recording fallbacks preserve the original tap and classify only terminal failure", () => {
  let now=0;
  const meter=new PlaybackDiagnostics("android",()=>now);
  meter.begin(1,"ytmusic","tap");
  now=100;
  meter.continueAttempt(1,2);
  meter.fail(1,"resolve");
  meter.setProvider(2,"publisher");
  now=800;
  meter.observe(2,"PLAYING");
  meter.observe(2,"ERROR");
  meter.observe(2,"BLOCKED");
  const rows=meter.snapshot().rows;
  assert.equal(rows.length,1);
  assert.equal(rows[0].provider,"publisher");
  assert.equal(rows[0].averageTapToStartMs,800);
  assert.deepEqual(rows[0].failures,{resolve:0, media:1, blocked:0});
});

test("autoplay wait is not included in tap-to-start latency", () => {
  let now=0;
  const meter=new PlaybackDiagnostics("desktop",()=>now);
  meter.begin(1,"local","tap");
  now=100;
  meter.observe(1,"AUTOPLAY_BLOCKED");
  meter.observe(1,"AUTOPLAY_BLOCKED");
  now=15_000;
  meter.tap(1);
  now=15_250;
  meter.observe(1,"PLAYING");
  const row=meter.snapshot().rows[0];
  assert.equal(row.autoplayInterventions,1);
  assert.equal(row.averageTapToStartMs,250);
});

test("snapshots retain only coarse short-lived aggregates and are safely copied", () => {
  const meter=new PlaybackDiagnostics("private runtime" as PlaybackRuntime,()=>500);
  meter.begin(21853,"https://secret-track.invalid/private-id","tap");
  meter.fail(21853,"resolve");
  const snapshot=meter.snapshot();
  assert.equal(snapshot.runtime,"unknown");
  assert.equal(snapshot.rows[0].provider,"unknown");
  assert.doesNotMatch(JSON.stringify(snapshot),/21853|private|secret-track/);
  snapshot.rows[0].failures.resolve=99;
  assert.equal(meter.snapshot().rows[0].failures.resolve,1);
  meter.clear();
  assert.deepEqual(meter.snapshot().rows,[]);
});
