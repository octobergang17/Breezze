import assert from "node:assert/strict";
import {test} from "node:test";
import {MediaProgressWatchdog} from "./mediaProgressWatchdog.ts";

function harness(){
  const pending=new Set<()=>void>();
  let failures=0;
  const watchdog=new MediaProgressWatchdog(()=>{failures++;},callback=>{
    pending.add(callback);
    return ()=>{pending.delete(callback);};
  });
  return {watchdog,pending,failures:()=>failures,expire:()=>{
    for(const callback of [...pending]){pending.delete(callback);callback();}
  }};
}

test("real progress cancels stale deadlines and keeps a new deadline for silent stalls",()=>{
  const h=harness();
  h.watchdog.arm(0);
  const old=[...h.pending][0];
  h.watchdog.observe(0.2);
  assert.equal(h.pending.has(old),false);
  assert.equal(h.pending.size,1);
  assert.equal(h.failures(),0);
  h.expire();
  assert.equal(h.failures(),1);
  h.watchdog.arm(0.2);
  assert.equal(h.pending.size,0,"an expired candidate must not emit repeated errors");
});

test("duplicate events, repeated waiting, and invalid times cannot postpone a stall",()=>{
  const h=harness();
  h.watchdog.arm(4);
  const original=[...h.pending][0];
  h.watchdog.arm(4);
  h.watchdog.observe(4);
  h.watchdog.observe(4.01);
  h.watchdog.observe(NaN);
  assert.equal(h.pending.has(original),true);
  h.expire();
  assert.equal(h.failures(),1);
});

test("pause/end cleanup and backward seeks do not leave an old timer",()=>{
  const h=harness();
  h.watchdog.arm(10);
  h.watchdog.observe(2);
  assert.equal(h.pending.size,1);
  h.watchdog.clear();
  h.expire();
  assert.equal(h.failures(),0);
  h.watchdog.arm(2);
  h.expire();
  assert.equal(h.failures(),1);
  h.watchdog.clear();
  h.watchdog.arm(0);
  assert.equal(h.pending.size,1);
});
