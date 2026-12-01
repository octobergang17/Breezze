import { test } from "node:test";
import assert from "node:assert/strict";
import { advanceSession, canSwitchMode, idleSession, nextMetadataIds } from "./playbackPipeline.ts";

const A = "dQw4w9WgXcQ", B = "RgKAFK5djSk", C = "jNQXAC9IVRw";
test("player is not marked playing when merely selected or ready", () => {
  const resolving = advanceSession(idleSession, { type: "SELECT", videoId: A, requestId: 1 });
  assert.equal(resolving.phase, "resolving");
  const ready = advanceSession(resolving, { type: "READY", requestId: 1 });
  assert.equal(ready.phase, "ready");
  assert.equal(advanceSession(ready, { type: "PLAYING", requestId: 1 }).phase, "playing");
});
test("old player events cannot modify a new session", () => {
  const a = advanceSession(idleSession, { type: "SELECT", videoId: A, requestId: 1 });
  const b = advanceSession(a, { type: "SELECT", videoId: B, requestId: 2 });
  assert.equal(advanceSession(b, { type: "PLAYING", requestId: 1 }), b);
  assert.equal(advanceSession(b, { type: "READY", requestId: 2 }).phase, "ready");
});
test("invalid IDs and nonmonotonic requests do not create sessions", () => {
  assert.equal(advanceSession(idleSession, { type: "SELECT", videoId: "../../etc", requestId: 1 }), idleSession);
  const a = advanceSession(idleSession, { type: "SELECT", videoId: A, requestId: 1 });
  assert.equal(advanceSession(a, { type: "SELECT", videoId: B, requestId: 1 }), a);
});
test("buffer, pause, seek and end have explicit transitions", () => {
  let s = advanceSession(idleSession, { type: "SELECT", videoId: A, requestId: 1 });
  s = advanceSession(s, { type: "READY", requestId: 1 });
  s = advanceSession(s, { type: "PLAYING", requestId: 1 });
  s = advanceSession(s, { type: "BUFFERING", requestId: 1 });
  assert.equal(s.phase, "buffering");
  s = advanceSession(s, { type: "PAUSED", requestId: 1 });
  assert.equal(s.phase, "paused");
  s = advanceSession(s, { type: "POSITION", requestId: 1, seconds: 140, durationSeconds: 90 });
  assert.equal(s.positionSeconds, 90);
  s = advanceSession(s, { type: "ENDED", requestId: 1 });
  assert.equal(s.phase, "ended");
});
test("restriction is blocked rather than silently playing", () => {
  const a = advanceSession(idleSession, { type: "SELECT", videoId: A, requestId: 1 });
  const b = advanceSession(a, { type: "BLOCKED", requestId: 1, message: "Region restriction" });
  assert.equal(b.phase, "blocked");
  assert.equal(advanceSession(b, { type: "PLAYING", requestId: 1 }).phase, "blocked");
});
test("look-ahead is metadata IDs only with no media URLs", () => {
  assert.deepEqual(nextMetadataIds([A, B, B, C], A, 3), [B, C]);
  assert.deepEqual(nextMetadataIds([A, B], C), []);
  assert.deepEqual(nextMetadataIds([A, B], A, 0), []);
});
test("audio mode requires verified native audio not just format descriptors", () => {
  const caps = { embeddedVideo: true, verifiedNativeAudio: false };
  assert.equal(canSwitchMode("video", caps), true);
  assert.equal(canSwitchMode("audio", caps), false);
  assert.equal(canSwitchMode("audio", { ...caps, verifiedNativeAudio: true }), true);
});

test("autoplay blocked invites a user-initiated play without declaring video failure", () => {
  let state = advanceSession(idleSession, { type: "SELECT", videoId: A, requestId: 1 });
  state = advanceSession(state, { type: "AUTOPLAY_BLOCKED", requestId: 1, message: "Tap play" });
  assert.equal(state.phase, "ready");
  assert.equal(state.message, "Tap play");
  assert.equal(advanceSession(state, { type: "PLAYING", requestId: 1 }).phase, "playing");
});

test("failed direct stream may switch transport and recover without misreporting play", () => {
  let s = advanceSession(idleSession, {type:"SELECT", videoId:A, requestId:1, mode:"audio"});
  s = advanceSession(s,{type:"ERROR", requestId:1, message:"Decode error"});
  assert.equal(s.phase,"error");
  const switched = advanceSession(s,{type:"SWITCH",requestId:1,mode:"video"});
  assert.equal(switched.phase,"resolving");
  assert.equal(switched.mode,"video");
  assert.equal(switched.message,null);
  assert.equal(advanceSession(switched,{type:"READY",requestId:1}).phase,"ready");
  assert.equal(advanceSession(switched,{type:"PLAYING",requestId:0}),switched);
});

test("repeat-one restarts the current media without inventing actual playback",()=>{
  let state=advanceSession(idleSession,{
    type:"SELECT",videoId:A,requestId:50,
  });
  state=advanceSession(state,{type:"READY",requestId:50});
  state=advanceSession(state,{type:"PLAYING",requestId:50});
  state=advanceSession(state,{type:"ENDED",requestId:50});
  assert.equal(state.phase,"ended");
  const ready=advanceSession(state,{type:"RESTART",requestId:50});
  assert.equal(ready.phase,"ready");
  assert.equal(ready.positionSeconds,0);
  assert.equal(advanceSession(ready,{type:"PLAYING",requestId:49}),ready);
  assert.equal(advanceSession(ready,{type:"PLAYING",requestId:50}).phase,"playing");
  assert.equal(advanceSession(ready,{type:"RESTART",requestId:50}),ready);
});

test("explicit user-imported local UUID uses the same real-event player state",()=>{
  const id="local:03b40d7b-994e-4425-8e9d-157f0d5a8c11";
  let s=advanceSession(idleSession,{type:"SELECT",videoId:id,requestId:404,mode:"audio"});
  assert.equal(s.phase,"resolving");
  assert.equal(s.mode,"audio");
  s=advanceSession(s,{type:"READY",requestId:404});
  assert.equal(s.phase,"ready");
  s=advanceSession(s,{type:"PLAYING",requestId:404});
  assert.equal(s.phase,"playing");
  assert.equal(advanceSession(s,{type:"PAUSED",requestId:404}).phase,"paused");
  assert.equal(advanceSession(idleSession,{
    type:"SELECT",videoId:"local:../provider",requestId:405,
  }).phase,"idle");
});

test("Archive catalog ID can be selected and only real events mark playback",()=>{
  const id="archive:artist-demo-live";
  let state=advanceSession(idleSession,{type:"SELECT",videoId:id,requestId:88});
  assert.equal(state.videoId,id);
  assert.equal(state.phase,"resolving");
  state=advanceSession(state,{type:"READY",requestId:88});
  assert.equal(state.phase,"ready");
  assert.equal(advanceSession(state,{type:"PLAYING",requestId:88}).phase,"playing");
  assert.equal(advanceSession(idleSession,{
    type:"SELECT",videoId:"archive:../secret",requestId:89,
  }).phase,"idle");
});
