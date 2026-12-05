import {test} from "node:test";
import assert from "node:assert/strict";
import {openCatalogPreview,unifiedCatalogTracks} from "./federatedSearch.ts";

const track=(id:string)=>({id,title:"Recording",artist:"Artist",artwork:null});
test("combined search preserves provider identity and caps the preview",()=>{
  const archive=[track("archive:one"),track("archive:one"),track("commons:2"),
    track("archive:two"),track("archive:three"),track("archive:four"),track("archive:five")];
  assert.deepEqual(openCatalogPreview("internet_archive",archive).map(x=>x.id),
    ["archive:one","archive:two","archive:three","archive:four"]);
  assert.deepEqual(openCatalogPreview("wikimedia_commons",archive).map(x=>x.id),["commons:2"]);
});


test("unified song results interleave providers and remove repeated provider IDs",()=>{
  const yt=track("abcdefghijk"), archive=track("archive:one"), commons=track("commons:2");
  assert.deepEqual(unifiedCatalogTracks([yt,yt,track("lmnopqrstuv")],[archive,archive],[commons])
    .map(t=>t.id),["abcdefghijk","archive:one","commons:2","lmnopqrstuv"]);
});
test("healthy open catalogs remain available with no primary results",()=>{
  assert.deepEqual(unifiedCatalogTracks([],[track("archive:one")],[track("commons:2")])
    .map(t=>t.id),["archive:one","commons:2"]);
});
test("unified search rejects mismatched provider IDs and preserves different recordings",()=>{
  assert.deepEqual(unifiedCatalogTracks([track("archive:wrong")],
    [track("archive:one"),track("commons:3")],[track("commons:2")]).map(t=>t.id),
    ["archive:one","commons:2"]);
});
