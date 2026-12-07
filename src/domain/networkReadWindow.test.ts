// SPDX-License-Identifier: GPL-3.0-only
// Read-window test scenarios adapted from Convx NetworkReadWindowTest.kt
// (revision 00377fe3b6ff63dfaa8abb385c6035eb137a596f).
// Copyright Convx contributors. Modified 2026-12-07 for TypeScript.
import {test} from "node:test";
import assert from "node:assert/strict";
import {ReadWindow} from "./networkReadWindow.ts";

test("seek bounds reads to remaining file and requested range",()=>{
  const window=new ReadWindow(7,50,10);
  assert.equal(window.remaining,3);
  assert.equal(window.readLength(2),2);
  window.advance(2);
  assert.equal(window.position,9);
  assert.equal(window.readLength(8),1);
  window.advance(1);
  assert.equal(window.readLength(8),0);
});
test("EOF requires no remote read and beyond EOF fails",()=>{
  assert.equal(new ReadWindow(10,-1,10).readLength(64),0);
  assert.throws(()=>new ReadWindow(11,-1,10),RangeError);
});
test("read position never exceeds JavaScript safe integer bounds",()=>{
  const max=Number.MAX_SAFE_INTEGER;
  const window=new ReadWindow(max-10,max,max);
  assert.equal(window.remaining,10);
  window.advance(10);
  assert.equal(window.position,max);
  assert.throws(()=>window.advance(1),RangeError);
  const unknown=new ReadWindow(max-1,-1,-1);
  assert.equal(unknown.readLength(64),1);
  unknown.advance(1);
  assert.equal(unknown.readLength(64),0);
  assert.throws(()=>unknown.advance(1),RangeError);
});
test("unknown file size still respects requested bounds",()=>{
  const window=new ReadWindow(0,3,-1);
  assert.throws(()=>window.advance(4),RangeError);
  assert.equal(window.position,0);
  window.advance(2);
  assert.equal(window.readLength(3),1);
  assert.throws(()=>new ReadWindow(NaN,1,2),RangeError);
  assert.throws(()=>window.readLength(-1),RangeError);
  assert.throws(()=>window.advance(0.5),RangeError);
});
