import {test} from "node:test";
import assert from "node:assert/strict";
import {manualUpcoming,withManualQueue,insertManual,shuffleContext} from "./manualQueue.ts";
import {shuffleUpcoming} from "./upNextQueue.ts";
const [a,b,c,d,e,f]=["a","b","c","d","e","f"].map(id=>({id}));
test("manual tracks survive context switch, provider refresh and radio without duplicate IDs",()=>{
 const hand=manualUpcoming([a,b,c,d],a.id,new Set(["b","d"]));
 assert.deepEqual(withManualQueue([c,e,b,f],e,hand),[c,e,b,d,f]);
 assert.deepEqual(withManualQueue([e,b,d,f],e,hand),[e,b,d,f]);
 assert.deepEqual(withManualQueue([c,e,f],e,hand,3),[e,b,d]);
});
test("manual additions stay ahead of context, and Play Next moves a context track",()=>{
 const hand=new Set(["b"]);
 assert.deepEqual(insertManual([a,b,c,d],a.id,[e],hand,false),[a,b,e,c,d]);
 assert.deepEqual(insertManual([a,b,c,d],a.id,[d],hand,true),[a,d,b,c]);
 assert.deepEqual(insertManual([a,b,c,d],a.id,[e,f],hand,false,5),[a,b,e,c,d]);
});
test("shuffle never rearranges manually queued songs or listening history",()=>{
 assert.deepEqual(shuffleContext([a,b,c,d,e,f],1,new Set(["d","f"]),(tracks,index)=>shuffleUpcoming(tracks,index,()=>0)),[a,b,d,f,e,c]);
 assert.deepEqual(manualUpcoming([a,b,c],b.id,new Set(["a","c"])),[c]);
});

test("a mixed Play Next batch preserves requested order and never moves played history",()=>{
  assert.deepEqual(insertManual([a,b,c,d],a.id,[d,e,c,d,f],new Set(),true),[a,d,e,c,f,b]);
  assert.deepEqual(insertManual([a,b,c,d],b.id,[a,d,c],new Set(),true),[a,b,d,c]);
  assert.deepEqual(insertManual([a,b,c,d],a.id,[b,e,d],new Set(),true,4),[a,b,d,c]);
});
test("duplicate provider history cannot duplicate the queue or crowd out upcoming tracks",()=>{
  assert.deepEqual(withManualQueue([a,a,c,c,e,f],e,[d],5),[a,c,e,d,f]);
});
