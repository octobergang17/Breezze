import assert from "node:assert/strict";
import {test} from "node:test";
import {searchExternalTracksPage,getExternalTrackPlayback} from "../api/ytmusic.ts";
import {isCatalogTrackId,isIndependentAudioRecording,isOpenRecording} from "./providerTrackId.ts";
import {unifiedCatalogTracks} from "./federatedSearch.ts";
import {createMusicProviderRouter} from "./musicProviderRouter.ts";
const id="audius:abc123";
const url="https://api.audius.co/v1/tracks/abc123/stream?app_name=Breezze";
const item={id,source:"audius",title:"Original",artist:"Artist",durationSeconds:120,artwork:null};
const playback={videoId:id,provider:"audius",mode:"public_provider_audio",status:"PUBLIC_STREAM_ATTEMPT",
  offlineAuthorized:false,streamVerified:false,audio:{url,mimeType:"audio/mpeg",bitrate:0}};
const response=(data:unknown)=>new Response(JSON.stringify(data),{headers:{"content-type":"application/json"}});

test("external search validates IDs, deduplicates and preserves independent pagination",async()=>{
  const before=globalThis.fetch;
  globalThis.fetch=async input=>{
    assert.match(String(input),/\/v1\/external-tracks\/search\?q=Original&page=2&pageSize=12/);
    return response({page:2,pageSize:12,nextPage:3,results:[item,item,{...item,id:"archive:wrong"}]});
  };
  try{
    const result=await searchExternalTracksPage("Original",2);
    assert.equal(result.nextPage,3);
    assert.equal(result.items.length,1);
    assert.equal(result.items[0].duration,"2:00");
    assert.equal(result.items[0].id,id);
    assert.equal(isCatalogTrackId(id),true);
    assert.equal(isIndependentAudioRecording(id),true);
    assert.equal(isOpenRecording(id),false);
    assert.deepEqual(unifiedCatalogTracks([],[],[],result.items).map(t=>t.id),[id]);
  }finally{globalThis.fetch=before;}
});

test("external playback validates the exact stream endpoint and never grants offline or verified playback",async()=>{
  const before=globalThis.fetch;
  let payload:unknown=playback;
  globalThis.fetch=async input=>{
    assert.match(String(input),/\/v1\/external-tracks\/abc123$/);
    return response(payload);
  };
  try{
    const resolved=await getExternalTrackPlayback(id);
    assert.equal(resolved.audio?.url,url);
    assert.equal(resolved.streamVerified,false);
    for(const bad of [{...playback,videoId:"audius:other"},{...playback,offlineAuthorized:true},
      {...playback,audio:{url:"https://example.org/recording.mp3",mimeType:"audio/mpeg"}},
      {...playback,audio:{url:url+"#bad",mimeType:"audio/mpeg"}}]){
      payload=bad;await assert.rejects(getExternalTrackPlayback(id),/unavailable/);
    }
    await assert.rejects(getExternalTrackPlayback("audius:../bad"),/Invalid external recording/);
  }finally{globalThis.fetch=before;}
});

test("external IDs never fall through to YouTube and respect the opt-in",async()=>{
  const fail=async()=>{throw new Error("Wrong provider");};
  const deps:Parameters<typeof createMusicProviderRouter>[0]={
    isLocalId:()=>false,openLocal:fail,
    youtube:{search:fail,playback:fail,video:fail,openAudio:fail},
    commons:{search:fail,playback:fail},archive:{search:fail,playback:fail},
  };
  const request={id,profileId:"guest",mode:"audio" as const,canDecode:()=>true};
  await assert.rejects(createMusicProviderRouter(deps).resolve(request),/not enabled/);
  const router=createMusicProviderRouter({...deps,external:{
    search:async()=>[],playback:async()=>playback,
  }});
  const result=await router.resolve(request);
  assert.equal(result.provider,"audius");
  if(result.provider==="audius")assert.equal(result.options[0]?.stream?.url,url);
  await assert.rejects(router.resolve({...request,mode:"video"}),/audio-only/);
});
