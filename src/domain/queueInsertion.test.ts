import {test} from "node:test";
import assert from "node:assert/strict";
import {canInsert,insertTrack,appendCollection} from "./queueInsertion.ts";
const a={id:"a"},b={id:"b"},c={id:"c"},d={id:"d"},e={id:"e"};
const items=[a,b,c,d];
test("play next inserts immediately after current without changing history",()=>{
  assert.deepEqual(insertTrack(items,"b",e,true),[a,b,e,c,d]);
  assert.deepEqual(insertTrack(items,"b",d,true),[a,b,d,c]);
  assert.deepEqual(items,[a,b,c,d]);
});
test("append prevents duplicates, missing cursor, and overflowing queue",()=>{
  assert.deepEqual(insertTrack(items,"b",e,false),[a,b,c,d,e]);
  assert.equal(canInsert(items,"b",c,false),false);
  assert.equal(canInsert(items,"b",a,true),false);
  assert.equal(canInsert(items,"b",b,true),false);
  assert.equal(canInsert(items,null,e,true),false);
  assert.equal(canInsert(items,"b",e,false,4),false);
});

test("collection append deduplicates and respects queue capacity and cursor",()=>{
  assert.deepEqual(appendCollection(items,"b",[c,e,e],5),[a,b,c,d,e]);
  assert.deepEqual(appendCollection(items,"b",[e],4),items);
  assert.deepEqual(appendCollection(items,null,[e]),items);
});
