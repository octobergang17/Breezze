import assert from "node:assert/strict";
import { test } from "node:test";
import { clampPlayerVolume } from "./playerVolume.ts";
test("volume stays finite and within audible range",()=>{
  assert.equal(clampPlayerVolume(0),0);
  assert.equal(clampPlayerVolume(73.7),74);
  assert.equal(clampPlayerVolume(-30),0);
  assert.equal(clampPlayerVolume(999),100);
  assert.equal(clampPlayerVolume(Number.NaN),100);
  assert.equal(clampPlayerVolume(Number.POSITIVE_INFINITY),100);
});
