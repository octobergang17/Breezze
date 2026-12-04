import { test } from "node:test";
import assert from "node:assert/strict";
import { currentLyricIndex } from "./lyricTiming.ts";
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
