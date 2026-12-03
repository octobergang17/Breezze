import {test} from "node:test";
import assert from "node:assert/strict";
import {openCatalogPreview} from "./federatedSearch.ts";

const track=(id:string)=>({id,title:"Recording",artist:"Artist",artwork:null});
test("combined search preserves provider identity and caps the preview",()=>{
  const archive=[track("archive:one"),track("archive:one"),track("commons:2"),
    track("archive:two"),track("archive:three"),track("archive:four"),track("archive:five")];
  assert.deepEqual(openCatalogPreview("internet_archive",archive).map(x=>x.id),
    ["archive:one","archive:two","archive:three","archive:four"]);
  assert.deepEqual(openCatalogPreview("wikimedia_commons",archive).map(x=>x.id),["commons:2"]);
});
