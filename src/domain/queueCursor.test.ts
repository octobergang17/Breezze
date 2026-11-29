import assert from "node:assert/strict";
import { test } from "node:test";
import { nextQueueCursor, resolveQueueCursor } from "./queueCursor.ts";
const queue=[{id:"dQw4w9WgXcQ"},{id:"RgKAFK5djSk"},{id:"jNQXAC9IVRw"}];
test("paired video does not erase logical queue cursor",()=>{
  const cursor=nextQueueCursor(queue,"5qap5aO4i9A",queue[1].id,true);
  assert.equal(cursor,queue[1].id);
  assert.equal(resolveQueueCursor(queue,"5qap5aO4i9A",cursor),1);
  assert.equal(queue[resolveQueueCursor(queue,"5qap5aO4i9A",cursor)+1].id,queue[2].id);
});
test("manual Up Next selection advances the queue cursor",()=>{
  assert.equal(nextQueueCursor(queue,queue[2].id,queue[0].id,true),queue[2].id);
  assert.equal(resolveQueueCursor(queue,queue[2].id,queue[2].id),2);
});
test("new queue selection replaces previous cursor, no cross-profile leakage",()=>{
  assert.equal(nextQueueCursor(queue,queue[0].id,queue[2].id,false),queue[0].id);
  assert.equal(resolveQueueCursor(queue,null,null),-1);
  assert.equal(resolveQueueCursor([],queue[0].id,queue[0].id),-1);
});
