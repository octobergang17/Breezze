import assert from "node:assert/strict";
import { test } from "node:test";
import { desktopWorkspaceShortcut as resolve } from "./desktopShortcuts.ts";
const key=(k:string,ctrl=false,meta=false,shift=false,alt=false)=>({
  key:k,ctrlKey:ctrl,metaKey:meta,shiftKey:shift,altKey:alt,
});
test("desktop shortcut semantics: space, next, previous, find music",()=>{
  assert.equal(resolve(key(" "),false,false),"playpause");
  assert.equal(resolve(key("k",true),false,false),"search");
  assert.equal(resolve(key("K",false,true),false,false),"search");
  assert.equal(resolve(key("ArrowRight",true),false,false),"next");
  assert.equal(resolve(key("ArrowLeft",false,true),false,false),"previous");
});
test("typing and modals always win over music shortcuts",()=>{
  assert.equal(resolve(key(" "),true,false),null);
  assert.equal(resolve(key("k",true),true,false),null);
  assert.equal(resolve(key(" "),false,true),null);
  assert.equal(resolve(key("ArrowRight",true),false,true),null);
  assert.equal(resolve(key(" ",false,false,true),false,false),null);
  assert.equal(resolve(key("ArrowRight",false,false,false,true),false,false),null);
  assert.equal(resolve(key("r",true),false,false),null);
});
