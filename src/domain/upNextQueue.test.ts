import assert from "node:assert/strict";
import { test } from "node:test";
import { moveInQueue,removeFromUpNext } from "./upNextQueue.ts";
const original=[{id:"a"},{id:"b"},{id:"c"},{id:"d"}];
test("reorder Up Next without mutating original data or losing song identity",()=>{
  const moved=moveInQueue(original,3,1);
  assert.deepEqual(moved.map(t=>t.id),["a","d","b","c"]);
  assert.deepEqual(original.map(t=>t.id),["a","b","c","d"]);
  assert.equal(moved.findIndex(x=>x.id==="b"),2);
  assert.deepEqual(moveInQueue(original,0,3).map(x=>x.id),["b","c","d","a"]);
});
test("invalid queue operations are no-ops, never throw or mutate",()=>{
  assert.deepEqual(moveInQueue(original,-1,2),original);
  assert.deepEqual(moveInQueue(original,0,99),original);
  assert.deepEqual(moveInQueue(original,NaN,1),original);
  assert.deepEqual(removeFromUpNext(original,-1,"a"),original);
});
test("current track cannot be removed accidentally, next song can",()=>{
  assert.deepEqual(removeFromUpNext(original,1,"b"),original);
  assert.deepEqual(removeFromUpNext(original,2,"b").map(x=>x.id),["a","b","d"]);
  assert.deepEqual(original.map(x=>x.id),["a","b","c","d"]);
});
