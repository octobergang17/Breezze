import {test} from "node:test";
import assert from "node:assert/strict";
import {catalogDurationSeconds,recordingDurationMatches} from "./catalogDuration.ts";
test("known provider durations parse without guessing missing or malformed values",()=>{
  assert.equal(catalogDurationSeconds("3:30"),210);
  assert.equal(catalogDurationSeconds("1:02:03"),3723);
  assert.equal(catalogDurationSeconds("1440:00"),86400);
  for(const value of [undefined,null,"0:00","3:99","unknown","1441:00","-1:00",210])
    assert.equal(catalogDurationSeconds(value),undefined);
});
test("reject previews, different editions and unknown or live media durations",()=>{
  assert.equal(recordingDurationMatches(210,210.7),true);
  assert.equal(recordingDurationMatches(210,30),false);
  assert.equal(recordingDurationMatches(210,215),false);
  assert.equal(recordingDurationMatches(5,5),true);
  assert.equal(recordingDurationMatches(5,3),false);
  for(const actual of [NaN,Infinity,0,-1])assert.equal(recordingDurationMatches(210,actual),false);
});
