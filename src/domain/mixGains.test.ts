import assert from "node:assert/strict";
import { test } from "node:test";
import { mixGains } from "./mixGains.ts";

test("Automix preserves endpoints and constant combined squared gain", () => {
  assert.deepEqual(mixGains(0, 0.8), {outgoing: 0.8, incoming: 0});
  assert.deepEqual(mixGains(1, 0.8), {outgoing: 0, incoming: 0.8});
  for (let n = 0; n <= 100; n++) {
    const {outgoing, incoming} = mixGains(n / 100, 0.8);
    assert.ok(Math.abs(outgoing ** 2 + incoming ** 2 - 0.64) < 1e-12);
  }
});

test("Automix bounds invalid progress and volume and preserves mute", () => {
  assert.deepEqual(mixGains(-1, 2), {outgoing: 1, incoming: 0});
  assert.deepEqual(mixGains(2, 1), {outgoing: 0, incoming: 1});
  assert.deepEqual(mixGains(NaN, 1), {outgoing: 1, incoming: 0});
  for (const volume of [0, -1, NaN, Infinity])
    assert.deepEqual(mixGains(0.5, volume), {outgoing: 0, incoming: 0});
});
