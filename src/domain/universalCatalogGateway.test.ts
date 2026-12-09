import {test} from "node:test";
import assert from "node:assert/strict";
import {createMusicProviderRouter} from "./musicProviderRouter.ts";
import {createUniversalCatalogGateway,recordingIdForLegacy,sourceForRecording,normalizeRecording} from "./universalCatalogGateway.ts";
const yt="abcdefghijk",archive="archive:recording",commons="commons:12",local="local:080ea655-4bb5-45cd-895c-94bc378c8b56";
test("recording seed identities round-trip without claiming cross-provider matches",()=>{
  for(const id of [yt,archive,commons,local]){
    const rid=recordingIdForLegacy(id);assert.ok(rid);assert.equal(sourceForRecording(rid)?.sourceId,id);
  }
  assert.equal(sourceForRecording("brz:v1:ytmusic:"+archive),null);
  assert.equal(recordingIdForLegacy("https://example.org/audio"),null);
  assert.notEqual(recordingIdForLegacy(yt),recordingIdForLegacy(archive));
  assert.equal(normalizeRecording({id:yt,title:"Song",artist:"Artist",artwork:null})?.sources[0].sourceId,yt);
});
function setup(){
  const calls:string[]=[];
  const router=createMusicProviderRouter({
    isLocalId:id=>id===local,openLocal:async(id,profile)=>{calls.push(profile);return {entry:{id,kind:"audio",mimeType:"audio/mpeg"},blob:new Blob([])}},
    youtube:{search:async()=>[],playback:async()=>{calls.push("yt");return {mode:"audio",audioOptions:[{url:"https://example.org/high",mimeType:"audio/mpeg",bitrate:320000},{url:"https://example.org/low",mimeType:"audio/mpeg",bitrate:96000}]}},video:async()=>({mode:"unavailable"}),openAudio:async()=>({mode:"unavailable"})},
    archive:{search:async()=>[],playback:async()=>{calls.push("archive");return {mode:"unavailable"}}},
    commons:{search:async()=>[],playback:async()=>({mode:"unavailable"})}
  });
  const gateway=createUniversalCatalogGateway(router,{
    ytmusic:async(_q,p)=>{calls.push("yt-page:"+p);return {items:[],nextPage:null}},
    internet_archive:async(_q,p,_s,pd)=>{calls.push("archive-page:"+p+":"+pd);return {items:[],nextPage:null}},
    wikimedia_commons:async()=>{calls.push("commons-page");return {items:[],nextCursor:null,retryPending:false}}
  });return {gateway,calls};
}
test("gateway preserves pagination and routes both legacy and canonical identity",async()=>{
  const {gateway,calls}=setup();
  await gateway.searchNumberPage("ytmusic","song",2);
  await gateway.searchNumberPage("internet_archive","song",3,undefined,true);
  await gateway.searchCommonsPage("song",null);
  const input={profileId:"profile",mode:"audio" as const,canDecode:()=>true};
  assert.equal((await gateway.resolve({...input,id:recordingIdForLegacy(yt)!})).provider,"ytmusic");
  assert.equal((await gateway.resolve({...input,id:archive})).provider,"internet_archive");
  assert.equal((await gateway.resolve({...input,id:local})).provider,"local");
  assert.deepEqual(calls,["yt-page:2","archive-page:3:true","commons-page","yt","archive","profile"]);
  assert.equal(gateway.capabilities("ytmusic")?.offline,"grant-required");
  assert.equal(gateway.capabilities("local")?.offline,"user-owned");
});
test("invalid or cancelled requests never reach a provider",async()=>{
  const {gateway,calls}=setup();const c=new AbortController();c.abort();
  await assert.rejects(gateway.searchNumberPage("ytmusic","song",0),/Invalid search page/);
  await assert.rejects(gateway.searchCommonsPage("song",null,c.signal),{name:"AbortError"});
  await assert.rejects(gateway.resolve({id:"brz:v1:ytmusic:"+archive,profileId:"p",mode:"audio",canDecode:()=>true}),/Invalid track/);
  assert.deepEqual(calls,[]);
});

test("gateway matches real Track shapes without fabricating missing evidence or resolving streams",()=>{
  const {gateway,calls}=setup();
  const anchor={id:yt,title:"Song",artist:"Artist",artwork:null,duration:"3:30",recordingKind:"song" as const};
  const candidates=gateway.matchTrackCandidates(anchor,[
    {...anchor,id:archive,duration:"3:31"},
    {...anchor,id:commons,duration:"3:60"},
    {...anchor,id:"commons:13",recordingKind:undefined},
    {...anchor,id:"commons:14",title:"Song (Live)"},
    {...anchor,id:"commons:15",duration:undefined}
  ]);
  assert.deepEqual(candidates.map(c=>c.source.sourceId),[archive]);
  assert.equal(candidates[0].basis,"metadata");
  assert.deepEqual(gateway.matchTrackCandidates({...anchor,recordingKind:undefined},[{...anchor,id:archive}]),[]);
  assert.deepEqual(calls,[]);
});

test("gateway applies one quality request before returning playable transport options",async()=>{
  const {gateway}=setup();
  const input={id:yt,profileId:"profile",mode:"audio" as const,canDecode:()=>true};
  const standard=await gateway.resolve(input);
  const constrained=await gateway.resolve({...input,quality:{kind:"capped",maxBps:128000}});
  assert.ok(standard.provider!=="local"&&constrained.provider!=="local");
  assert.equal(standard.options[0].stream?.bitrate,320000);
  assert.equal(constrained.options[0].stream?.bitrate,96000);
  assert.equal(constrained.options[1].stream?.bitrate,320000);
});


test("gateway rejects cross-provider search rows, duplicates, and invalid page continuations",async()=>{
  const item=(id:string)=>({id,title:"Song",artist:"Artist",artwork:null});
  const mixed=[item(yt),item(archive),item(commons),item(yt),item("addon:source:42"),item("https://example.org/song"),{...item("lmnopqrstuv"),title:""}];
  const router=createMusicProviderRouter({
    isLocalId:()=>false,openLocal:async()=>{throw Error("unexpected")},
    youtube:{search:async()=>mixed,playback:async()=>({mode:"unavailable"}),video:async()=>({mode:"unavailable"}),openAudio:async()=>({mode:"unavailable"})},
    archive:{search:async()=>mixed,playback:async()=>({mode:"unavailable"})},
    commons:{search:async()=>mixed,playback:async()=>({mode:"unavailable"})},
    addon:{search:async()=>mixed,playback:async()=>({mode:"unavailable"})},
  });
  const gateway=createUniversalCatalogGateway(router,{
    ytmusic:async()=>({items:mixed,nextPage:1}),
    internet_archive:async()=>({items:mixed,nextPage:3}),
    addon:async()=>({items:mixed,nextPage:999}),
    wikimedia_commons:async()=>({items:mixed,nextCursor:null,retryPending:false}),
  });
  for(const [provider,id] of [["ytmusic",yt],["internet_archive",archive],["wikimedia_commons",commons],["addon","addon:source:42"]] as const){
    assert.deepEqual((await gateway.search(provider,"song")).map(t=>t.id),[id]);
  }
  assert.deepEqual(await gateway.searchNumberPage("ytmusic","song",1),{items:[item(yt)],nextPage:null});
  assert.deepEqual(await gateway.searchNumberPage("internet_archive","song",2),{items:[item(archive)],nextPage:3});
  assert.deepEqual(await gateway.searchNumberPage("addon","song",1),{items:[item("addon:source:42")],nextPage:null});
  assert.deepEqual(await gateway.searchCommonsPage("song",null),{items:[item(commons)],nextCursor:null,retryPending:false});
});
