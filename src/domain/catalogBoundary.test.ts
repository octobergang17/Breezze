import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

test("App imports provider metadata types only and routes its catalog requests through the gateway",()=>{
  const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
  const providerImports=[...app.matchAll(/import\s*\{([^}]+)\}\s*from\s*["']\.\/api\/ytmusic["']/g)];
  assert.ok(providerImports.length>0);
  for(const match of providerImports){
    for(const member of match[1].split(",").map(s=>s.trim()).filter(Boolean))
      assert.match(member,/^type\s+/);
  }
  const names=["getExploreFeed","getHome","getChartFeed","getRelated","getLyrics","getQueueContext",
    "getArtistDetail","getAlbumDetail","getProviderPlaylistDetail","getSongRadio","getMoodCategories",
    "getMoodShelves","getArtistMore","searchCatalog","getSearchSuggestions","searchCatalogPage","searchTasteSeed"];
  for(const name of names){
    const calls=[...app.matchAll(new RegExp("\\b"+name+"\\s*\\(","g"))];
    assert.ok(calls.length>0,name+" missing from app");
    for(const call of calls)
      assert.equal(app.slice(call.index-"musicProviders.metadata.".length,call.index),"musicProviders.metadata.",name);
  }
});
