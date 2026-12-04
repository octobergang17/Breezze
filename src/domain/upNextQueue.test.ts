import assert from "node:assert/strict";
import { test } from "node:test";
import { moveInQueue,removeFromUpNext,cycleRepeat,nextQueueTrack,shuffleUpcoming } from "./upNextQueue.ts";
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

test("repeat cycles and wraps only in repeat-all mode",()=>{
  assert.equal(cycleRepeat("off"),"all");
  assert.equal(cycleRepeat("all"),"one");
  assert.equal(cycleRepeat("one"),"off");
  assert.equal(nextQueueTrack(original,3,"off"),null);
  assert.equal(nextQueueTrack(original,3,"one"),null);
  assert.equal(nextQueueTrack(original,3,"all"),original[0]);
  assert.equal(nextQueueTrack(original,1,"all"),original[2]);
  assert.equal(nextQueueTrack(original,-1,"all"),null);
  assert.equal(nextQueueTrack([original[0]],0,"all"),original[0]);
});
test("shuffle preserves the selected song and previous tracks",()=>{
  const items=[...original,{id:"e"},{id:"f"}];
  const shuffled=shuffleUpcoming(items,1,()=>0);
  assert.deepEqual(shuffled.slice(0,2),items.slice(0,2));
  assert.deepEqual(shuffled.map(t=>t.id),["a","b","d","e","f","c"]);
  assert.deepEqual(items.map(t=>t.id),["a","b","c","d","e","f"]);
  assert.deepEqual(shuffleUpcoming(items,-1),items);
});
