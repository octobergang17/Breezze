import assert from "node:assert/strict";
import { test } from "node:test";
import { selectPlatformShell } from "./platformShell.ts";

test("all native iOS/Android screens retain YouTube Music-inspired mobile UI",()=>{
  for(const os of ["ios","android"])for(const width of [320,375,768,1024,1440]){
    assert.equal(selectPlatformShell(os,false,width),"mobile",os+" "+width);
  }
});
test("Windows/macOS/Linux Tauri windows keep desktop IA while resized",()=>{
  for(const width of [360,720,900,1024,1440]){
    assert.equal(selectPlatformShell("web",true,width),"desktop");
  }
});
test("browser web responds to actual available width without UA sniffing",()=>{
  assert.equal(selectPlatformShell("web",false,320),"mobile");
  assert.equal(selectPlatformShell("web",false,920),"mobile");
  assert.equal(selectPlatformShell("web",false,921),"desktop");
  assert.equal(selectPlatformShell("web",false,1440),"desktop");
  assert.equal(selectPlatformShell("web",false,1180,true),"mobile");
  assert.equal(selectPlatformShell("web",true,1180,true),"desktop");
});
