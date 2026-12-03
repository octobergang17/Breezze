import {test} from "node:test";
import assert from "node:assert/strict";
import {createRequestCoalescer} from "./requestCoalescer.ts";

test("concurrent reads share work while subsequent reads remain fresh",async()=>{
  const get=createRequestCoalescer<number>();
  let calls=0;
  const start=async()=>++calls;
  assert.deepEqual(await Promise.all([get("a",start),get("a",start),get("other",start)]),[1,1,2]);
  assert.equal(await get("a",start),3);
});
test("one canceled caller does not cancel shared work",async()=>{
  const get=createRequestCoalescer<number>(), a=new AbortController();
  let upstream!:AbortSignal, finish!:(value:number)=>void;
  const start=(signal:AbortSignal)=>{upstream=signal;return new Promise<number>(r=>{finish=r;});};
  const first=get("a",start,a.signal), second=get("a",start);
  await Promise.resolve();
  a.abort();
  await assert.rejects(first,{name:"AbortError"});
  assert.equal(upstream.aborted,false);
  finish(42);
  assert.equal(await second,42);
});
test("last cancellation stops the request and does not poison the replacement",async()=>{
  const get=createRequestCoalescer<number>(), a=new AbortController(), b=new AbortController();
  let upstream!:AbortSignal;
  const start=(signal:AbortSignal)=>{upstream=signal; return new Promise<number>((_,reject)=>{
    signal.addEventListener("abort",()=>reject(signal.reason),{once:true});
  });};
  const first=get("a",start,a.signal), second=get("a",start,b.signal);
  await Promise.resolve();
  a.abort(); b.abort();
  await Promise.all([assert.rejects(first,{name:"AbortError"}),assert.rejects(second,{name:"AbortError"})]);
  assert.equal(upstream.aborted,true);
  assert.equal(await get("a",async()=>9),9);
});
test("failures are never cached and an already canceled read does not start",async()=>{
  const get=createRequestCoalescer<string>();
  const a=new AbortController();a.abort();
  await assert.rejects(get("a",async()=>assert.fail("started"),a.signal),{name:"AbortError"});
  await assert.rejects(get("a",async()=>{throw new Error("upstream");}),/upstream/);
  assert.equal(await get("a",async()=>"recovered"),"recovered");
});
