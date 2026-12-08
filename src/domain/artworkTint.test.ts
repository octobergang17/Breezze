import {test} from "node:test";
import assert from "node:assert/strict";
import {artworkTint} from "./artworkTint.ts";
test("samples two real artwork bands",()=>{
  assert.deepEqual(artworkTint(new Uint8ClampedArray([255,0,0,255,0,0,255,255]),1,2),["255,0,0","0,0,255"]);
});
test("transparent and near-black pixels do not create artificial color",()=>{
  assert.equal(artworkTint([0,0,0,255,255,0,0,0],1,2),null);
  assert.deepEqual(artworkTint([0,0,0,0,15,100,200,255],1,2),["15,100,200","15,100,200"]);
});
test("invalid and excessive image shapes fail closed",()=>{
  assert.equal(artworkTint([255,0,0,255],25,1),null);
  assert.equal(artworkTint([255,0,0,255],2,2),null);
  assert.equal(artworkTint([NaN,0,0,255],1,1),null);
});
