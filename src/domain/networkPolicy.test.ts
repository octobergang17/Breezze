import test from "node:test";
import assert from "node:assert/strict";
import {connectionState, parseDataSaverMode, shouldSaveData} from "./networkPolicy.ts";

test("mobile slow links and browser data saving are constrained",()=>{
  for (const effectiveType of ["slow-2g","2g","3g"])
    assert.equal(connectionState(true,{effectiveType}),"constrained");
  assert.equal(connectionState(true,{effectiveType:"4g",saveData:true}),"constrained");
  assert.equal(connectionState(true,{effectiveType:"4g",saveData:false}),"standard");
  assert.equal(connectionState(true),"standard");
});

test("offline is never mistaken for an available link",()=>{
  assert.equal(connectionState(false,{effectiveType:"4g"}),"offline");
  assert.equal(connectionState(false,{saveData:true}),"offline");
});

test("device mode has an explicit override and tolerates old or corrupt storage",()=>{
  assert.equal(parseDataSaverMode("on"),"on");
  assert.equal(parseDataSaverMode("off"),"off");
  assert.equal(parseDataSaverMode("unknown"),"auto");
  assert.equal(parseDataSaverMode(null),"auto");
  assert.equal(shouldSaveData("on","standard"),true);
  assert.equal(shouldSaveData("off","constrained"),false);
  assert.equal(shouldSaveData("auto","constrained"),true);
  assert.equal(shouldSaveData("auto","standard"),false);
});
