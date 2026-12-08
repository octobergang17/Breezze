import { test } from "node:test";
import assert from "node:assert/strict";
import { currentLyricIndex, lyricFollowProgress, lyricLineProgress } from "./lyricTiming.ts";
test("only the newest started lyric is highlighted, even without end timestamps",()=>{
  const lines=[{startMs:1000},{startMs:3000},{startMs:5000,endMs:6000}];
  assert.equal(currentLyricIndex(lines,0),-1);
  assert.equal(currentLyricIndex(lines,1000),0);
  assert.equal(currentLyricIndex(lines,3000),1);
  assert.equal(currentLyricIndex(lines,5500),2);
  assert.equal(currentLyricIndex(lines,6000),-1);
});
test("plain and malformed timestamps do not become synchronized lyrics",()=>{
  assert.equal(currentLyricIndex([{}, {startMs:NaN}],2000),-1);
  assert.equal(currentLyricIndex([{startMs:100}],NaN),-1);
});

test("continuous lyric follow interpolates using actual timestamps and clamps seeks",()=>{
  const lines=[{startMs:1000},{startMs:3000},{startMs:5000}];
  assert.equal(lyricFollowProgress(lines,0,1000),0);
  assert.equal(lyricFollowProgress(lines,0,2000),0.5);
  assert.equal(lyricFollowProgress(lines,0,4000),1);
  assert.equal(lyricFollowProgress(lines,0,500),0);
  assert.equal(lyricFollowProgress(lines,1,3500),0.25);
});
test("continuous follow avoids silent gaps, final lines and invalid timestamps",()=>{
  assert.equal(lyricFollowProgress([{startMs:1000,endMs:1500},{startMs:3000}],0,1250),0);
  assert.equal(lyricFollowProgress([{startMs:1000}],0,1250),0);
  assert.equal(lyricFollowProgress([{startMs:1000},{startMs:1000}],0,1250),0);
  assert.equal(lyricFollowProgress([{startMs:1000},{}],0,1250),0);
  assert.equal(lyricFollowProgress([{startMs:1000},{startMs:3000}],-1,1250),0);
  assert.equal(lyricFollowProgress([{startMs:1000},{startMs:3000}],0,NaN),0);
});

test("line progress uses real boundaries, including the next line when no end is supplied",()=>{
  const lines=[{startMs:1000,endMs:5000},{startMs:3000},{startMs:7000,endMs:9000}];
  assert.equal(lyricLineProgress(lines,0,1000),0);
  assert.equal(lyricLineProgress(lines,0,2000),0.5);
  assert.equal(lyricLineProgress(lines,1,5000),0.5);
  assert.equal(lyricLineProgress(lines,2,9000),1);
});
test("unknown, invalid and unbounded lyric intervals do not invent progress",()=>{
  assert.equal(lyricLineProgress([{startMs:1000}],0,2000),null);
  assert.equal(lyricLineProgress([{startMs:NaN}],0,2000),null);
  assert.equal(lyricLineProgress([{startMs:1000,endMs:1000}],0,1000),null);
  assert.equal(lyricLineProgress([{startMs:1000,endMs:2000}],0,900),null);
  assert.equal(lyricLineProgress([{startMs:1000,endMs:2000}],-1,1500),null);
  assert.equal(lyricLineProgress([{startMs:5000},{startMs:1000},{startMs:3000}],1,2000),0.5);
});

test("fractional lyric index never throws",()=>assert.equal(lyricLineProgress([{startMs:1},{startMs:2}],0.5,1),null));

test("negative provider timestamps never activate or interpolate lyrics",()=>{
  assert.equal(currentLyricIndex([{startMs:-1000},{startMs:5000}],0),-1);
  assert.equal(lyricFollowProgress([{startMs:-1000},{startMs:5000}],0,1000),0);
  assert.equal(lyricLineProgress([{startMs:-1000},{startMs:5000}],0,1000),null);
});
