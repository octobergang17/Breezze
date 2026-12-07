// Adapted regression scenarios from BitChord CrossfadeHeadroomTest.kt (GPL-3.0).
import {test} from "node:test";
import assert from "node:assert/strict";
import {crossfadeGains,crossfadeHeadroom} from "./crossfadeGains.ts";
test("single audible sides keep full volume",()=>{
  assert.equal(crossfadeHeadroom(1,0),1);
  assert.equal(crossfadeHeadroom(0,1),1);
  assert.equal(crossfadeHeadroom(1,1),0.5);
  assert.equal(crossfadeGains(0,1).outgoing,1);
  assert.equal(crossfadeGains(1,1).incoming,1);
});
test("every overlap keeps coherent peak at or below full scale",()=>{
  for(let volume=0;volume<=100;volume++)
    for(let step=0;step<=100;step++){
      const {incoming,outgoing}=crossfadeGains(step/100,volume/100);
      assert.ok(incoming>=0&&outgoing>=0&&incoming+outgoing<=1.000001);
    }
});
test("with headroom the transition retains equal power instead of a linear dip",()=>{
  const {incoming,outgoing}=crossfadeGains(0.5,0.5);
  assert.ok(Math.abs(incoming**2+outgoing**2-0.25)<1e-10);
  assert.ok(Math.abs(incoming-outgoing)<1e-10);
});
