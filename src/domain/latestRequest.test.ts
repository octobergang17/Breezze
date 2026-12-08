import assert from "node:assert/strict";
import { test } from "node:test";
import { LatestRequest } from "./latestRequest.ts";

const flush=()=>Promise.resolve().then(()=>Promise.resolve()).then(()=>Promise.resolve());
function deferred<T>(){
  let resolve!: (v:T)=>void;
  let reject!: (error:unknown)=>void;
  const promise = new Promise<T>((yes,no)=>{resolve=yes;reject=no;});
  return {promise,resolve,reject};
}
test("older artist response cannot overwrite a newer album detail",async()=>{
  const gate=new LatestRequest();
  const old=deferred<string>(),current=deferred<string>();
  const seen:string[]=[];
  const observed:{signal?:AbortSignal}={};
  gate.run(signal=>{observed.signal=signal;return old.promise;},x=>seen.push(x),
    ()=>seen.push("old failed"));
  await flush();
  gate.run(()=>current.promise,x=>seen.push(x),()=>seen.push("current failed"));
  assert.equal(observed.signal?.aborted,true);
  old.resolve("Stale artist");
  current.resolve("Actual album");
  await flush();
  assert.deepEqual(seen,["Actual album"]);
});
test("cancel on route or profile switch prevents stale display/errors",async()=>{
  const gate=new LatestRequest(),old=deferred<string>();
  const seen:string[]=[];
  gate.run(()=>old.promise,x=>seen.push(x),()=>seen.push("error"));
  await flush();
  gate.cancel();
  old.reject(new Error("late failure"));
  await flush();
  assert.deepEqual(seen,[]);
});
test("genuine current failure can render a retry action",async()=>{
  const gate=new LatestRequest(),old=deferred<string>();
  const seen:string[]=[];
  gate.run(()=>old.promise,x=>seen.push(x),()=>seen.push("retry"));
  await flush();
  old.reject(new Error("network"));
  await flush();
  assert.deepEqual(seen,["retry"]);
});

test("a legitimate null result reaches the current view; cancellation still suppresses work",async()=>{
  const gate=new LatestRequest(),seen:unknown[]=[];
  gate.run(async()=>null,value=>seen.push(value),error=>seen.push(error));
  await flush();
  assert.equal(seen.length,1);
  assert.equal(seen[0],null);
  let called=false;
  gate.run(async()=>{called=true;return null;},value=>seen.push(value),error=>seen.push(error));
  gate.cancel();
  await flush();
  assert.equal(called,false);
  assert.deepEqual(seen,[null]);
});
