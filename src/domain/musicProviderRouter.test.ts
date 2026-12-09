import {GatewayHttpError} from "./gatewayErrors.ts";
import assert from "node:assert/strict";
import {test} from "node:test";
import {addonRefreshStage, createMusicProviderRouter, nextPlaybackStage} from "./musicProviderRouter.ts";

const YT = "abcdefghijk";
const ARCHIVE = "archive:creative-commons-song";
const LOCAL = "local:080ea655-4bb5-45cd-895c-94bc378c8b56";
const mp3 = {url:"https://media.example/song.mp3", mimeType:"audio/mpeg", bitrate:128};
const credits = {...mp3,credit:"Example artist",sourceUrl:"https://example.com/song",licenseUrl:"https://creativecommons.org/licenses/by/4.0"};
function setup() {
  const calls: Array<[string, ...unknown[]]> = [];
  const deps: Parameters<typeof createMusicProviderRouter>[0] = {
    isLocalId:id=>id===LOCAL,
    openLocal:async (id,profile)=>{
      calls.push(["local",id,profile]);
      return {entry:{id,kind:"audio",mimeType:"audio/mpeg"},blob:new Blob(["fixture"])};
    },
    commons:{search:async()=>[],playback:async()=>({mode:"publisher_audio"})},
    archive:{
      search:async(q,s)=>{calls.push(["archive search",q,s]);return [];},
      playback:async(id,s)=>{
        calls.push(["archive play",id,s]);
        return {mode:"publisher_audio",publisherAudio:{...credits,sourceProvider:"internet_archive"}};
      },
    },
    youtube:{
      search:async(q,s)=>{calls.push(["yt search",q,s]);return [];},
      playback:async(id,catalog,s)=>{
        calls.push(["yt play",id,catalog,s]);
        return {mode:"audio",audio:mp3};
      },
      video:async(id,s)=>{calls.push(["yt video",id,s]);return {mode:"video",embedUrl:"https://www.youtube.com/embed/"+id};},
      openAudio:async(id,s)=>{calls.push(["yt exact open match",id,s]);return {mode:"publisher_audio",publisherAudio:credits};},
    },
  };
  return {calls,deps,router:createMusicProviderRouter(deps)};
}
const request = {profileId:"current-profile",mode:"audio" as const,canDecode:()=>true};
test("search stays with the explicitly selected catalog and preserves cancellation", async()=>{
  const {calls,router}=setup(), {signal}=new AbortController();
  await router.search("ytmusic","artist",signal);
  await router.search("internet_archive","artist",signal);
  assert.deepEqual(calls,[["yt search","artist",signal],["archive search","artist",signal]]);
});
test("archive audio resolves only from Archive; video and invalid IDs do not touch any provider", async()=>{
  const {calls,router}=setup();
  const resolved=await router.resolve({...request,id:ARCHIVE});
  assert.ok(resolved.provider==="internet_archive");
  assert.equal(resolved.options[0]?.credits?.sourceProvider,"internet_archive");
  await assert.rejects(router.resolve({...request,id:ARCHIVE,mode:"video"}),/audio-only/);
  await assert.rejects(router.resolve({...request,id:"https://example.com/anything"}),/Invalid track/);
  assert.deepEqual(calls,[["archive play",ARCHIVE,undefined]]);
});
test("local playback is profile-scoped and uses the actual local file mode", async()=>{
  const {calls,router}=setup();
  const resolved=await router.resolve({...request,id:LOCAL,mode:"video"});
  assert.ok(resolved.provider==="local");
  assert.equal(resolved.mode,"audio");
  assert.deepEqual(calls,[["local",LOCAL,"current-profile"]]);
  await assert.rejects(router.resolve({...request,id:LOCAL,canDecode:()=>false}),/cannot decode/);
});
test("video only embeds while audio recovery tries each stage at most once", async()=>{
  const {calls,router}=setup();
  const video=await router.resolve({...request,id:YT,mode:"video"});
  assert.ok(video.provider==="ytmusic");
  assert.deepEqual(video.options.map(c=>c.mode),["embed"]);
  await router.resolve({...request,id:YT,stage:"catalog-only"});
  await router.resolve({...request,id:YT,stage:"open-audio"});
  assert.deepEqual(calls,[["yt video",YT,undefined],["yt play",YT,true,undefined],["yt exact open match",YT,undefined]]);
  const failed = {mode:"audio" as const,key:"publisher",stream:mp3,credits};
  assert.equal(nextPlaybackStage("ytmusic","audio","primary",failed),"catalog-only");
  assert.equal(nextPlaybackStage("ytmusic","audio","catalog-only",failed),"open-audio");
  assert.equal(nextPlaybackStage("ytmusic","audio","open-audio",failed),null);
  assert.equal(nextPlaybackStage("ytmusic","video","primary",failed),null);
  assert.equal(nextPlaybackStage("local","audio","primary",failed),null);
  assert.equal(nextPlaybackStage("internet_archive","audio","primary",failed),null);
});
test("a cancelled response cannot install a transport or start a fallback", async()=>{
  const {calls,deps,router}=setup(), controller=new AbortController();
  deps.youtube.playback=async()=>{
    controller.abort();
    return {mode:"publisher_audio",publisherAudio:credits};
  };
  await assert.rejects(router.resolve({...request,id:YT,canDecode:()=>false,signal:controller.signal}),
    {name:"AbortError"});
  assert.deepEqual(calls,[]);
});

test("empty or unsupported catalog audio tries the exact open recording once", async()=>{
  const {calls,deps,router}=setup();
  deps.youtube.playback=async(id,catalog,s)=>{
    calls.push(["yt play",id,catalog,s]);
    return {mode:"unavailable",embedUrl:"https://www.youtube.com/embed/"+id};
  };
  const result=await router.resolve({...request,id:YT});
  assert.ok(result.provider==="ytmusic");
  assert.equal(result.stage,"open-audio");
  assert.equal(result.options[0]?.mode,"audio");
  assert.deepEqual(calls,[["yt play",YT,false,undefined],["yt exact open match",YT,undefined]]);
});

test("unsupported publisher and catalog audio exhaust each stage only once", async()=>{
  const {calls,deps,router}=setup();
  deps.youtube.playback=async(id,catalog,s)=>{
    calls.push(["yt play",id,catalog,s]);
    return catalog?{mode:"unavailable"}:{mode:"publisher_audio",publisherAudio:credits};
  };
  deps.youtube.openAudio=async(id,s)=>{
    calls.push(["yt exact open match",id,s]);
    return {mode:"unavailable"};
  };
  const result=await router.resolve({...request,id:YT,canDecode:()=>false});
  assert.ok(result.provider==="ytmusic");
  assert.equal(result.stage,"open-audio");
  assert.deepEqual(result.options,[]);
  assert.deepEqual(calls,[["yt play",YT,false,undefined],["yt play",YT,true,undefined],["yt exact open match",YT,undefined]]);
});

test("cancellation during exact open lookup never installs a stale source", async()=>{
  const {deps,router}=setup(),controller=new AbortController();
  deps.youtube.playback=async()=>({mode:"unavailable"});
  deps.youtube.openAudio=async()=>{
    controller.abort();
    return {mode:"publisher_audio",publisherAudio:credits};
  };
  await assert.rejects(router.resolve({...request,id:YT,signal:controller.signal}),{name:"AbortError"});
});

test("empty video and standalone open catalog results never trigger exact fallback", async()=>{
  const {calls,deps,router}=setup();
  deps.youtube.video=async()=>({mode:"unavailable"});
  deps.archive.playback=async()=>({mode:"unavailable"});
  const video=await router.resolve({...request,id:YT,mode:"video"});
  const archive=await router.resolve({...request,id:ARCHIVE});
  assert.ok(video.provider==="ytmusic"&&archive.provider==="internet_archive");
  assert.deepEqual(video.options,[]);
  assert.deepEqual(archive.options,[]);
  assert.deepEqual(calls,[]);
});

test("remote resolution preserves a finite provider expiry without inventing one",async()=>{
  const {deps,router}=setup();
  deps.youtube.playback=async()=>({mode:"audio",audio:mp3,expiresInSeconds:60});
  const before=Date.now(),resolved=await router.resolve({...request,id:YT}),after=Date.now();
  assert.ok(resolved.provider==="ytmusic");
  assert.ok(resolved.expiresAt!==undefined);
  assert.ok(resolved.expiresAt>=before+60000&&resolved.expiresAt<=after+60000);
  deps.youtube.playback=async()=>({mode:"audio",audio:mp3,expiresInSeconds:NaN});
  const unknown=await router.resolve({...request,id:YT});
  assert.ok(unknown.provider==="ytmusic");
  assert.equal(unknown.expiresAt,undefined);
});

test("upstream 502 and 504 recover through exact open recording only once",async()=>{
  for(const status of [502,504]){
    const {calls,deps,router}=setup();
    deps.youtube.playback=async()=>{throw new GatewayHttpError(status);};
    const resolved=await router.resolve({...request,id:YT});
    assert.ok(resolved.provider==="ytmusic");
    assert.equal(resolved.stage,"open-audio");
    assert.equal(resolved.options[0].credits?.credit,"Example artist");
    assert.deepEqual(calls,[["yt exact open match",YT,undefined]]);
  }
});
test("permission, rate limit, overload and unknown failures never trigger recovery lookups",async()=>{
  for(const failure of [401,403,429,503].map(status=>new GatewayHttpError(status)).concat(new GatewayHttpError(404))){
    const {calls,deps,router}=setup();
    deps.youtube.playback=async()=>{throw failure;};
    await assert.rejects(router.resolve({...request,id:YT}),error=>error===failure);
    assert.deepEqual(calls,[]);
  }
  const {calls,deps,router}=setup();
  deps.youtube.playback=async()=>{throw new Error("Invalid playback response");};
  await assert.rejects(router.resolve({...request,id:YT}),/Invalid playback response/);
  assert.deepEqual(calls,[]);
});
test("cancellation and video failure remain terminal; open-audio failure is not retried",async()=>{
  const {calls,deps,router}=setup(),controller=new AbortController();
  deps.youtube.playback=async()=>{controller.abort();throw new GatewayHttpError(502);};
  await assert.rejects(router.resolve({...request,id:YT,signal:controller.signal}),{name:"AbortError"});
  deps.youtube.video=async()=>{throw new GatewayHttpError(502);};
  await assert.rejects(router.resolve({...request,id:YT,mode:"video"}),GatewayHttpError);
  assert.deepEqual(calls,[]);
  let attempts=0;
  deps.youtube.openAudio=async()=>{attempts++;throw new GatewayHttpError(504);};
  await assert.rejects(router.resolve({...request,id:YT,stage:"open-audio"}),GatewayHttpError);
  assert.equal(attempts,1);
});

test("publisher expiry limits prefetched playback while expired grants are excluded",async()=>{
  const {deps,router}=setup();
  const future=Date.now()+60000;
  deps.youtube.playback=async()=>({mode:"publisher_audio",publisherAudio:{...credits,expiresAt:Date.now()-1000},publisherAudioOptions:[{...credits,url:"https://mirror.example/song.mp3",expiresAt:future}]});
  const resolved=await router.resolve({...request,id:YT});
  assert.equal(resolved.provider,"ytmusic");
  if(resolved.provider!=="ytmusic")throw Error("Unexpected provider");
  assert.equal(resolved.options.length,1);
  assert.equal(resolved.expiresAt,future);
});

test("configured add-on rows resolve through their own engine, never YouTube",async()=>{
  const {deps,calls,router}=setup();
  const id="addon:fixture:catalog:42";
  deps.addon={search:async()=>[{id,title:"Tone",artist:"QA",artwork:null}],playback:async(value)=>{
    calls.push(["addon",value]);return {mode:"publisher_audio",publisherAudio:credits};
  }};
  assert.equal((await router.search("addon","Tone"))[0].id,id);
  const resolved=await router.resolve({...request,id});
  assert.ok(resolved.provider==="addon");
  assert.equal(resolved.options[0].stream?.url,mp3.url);
  await assert.rejects(router.resolve({...request,id,mode:"video"}));
  assert.deepEqual(calls,[["addon",id]]);
});

test("approved add-on refresh is exact-ID, bounded and never triggered by access blocks or decode errors",async()=>{
  const {deps,calls,router}=setup();
  const id="addon:fixture:catalog:42";
  deps.addon={search:async()=>[],playback:async(value)=>{
    calls.push(["addon",value]);return {mode:"publisher_audio",publisherAudio:credits};
  }};
  const first=await router.resolve({...request,id});
  assert.ok(first.provider==="addon");
  const option=first.options[0];
  const network={type:"ERROR",mediaFailure:"network"};
  assert.equal(addonRefreshStage("addon","audio","primary",network,option),"addon-refresh");
  const second=await router.resolve({...request,id,stage:"addon-refresh"});
  assert.equal(second.stage,"addon-refresh");
  assert.equal(addonRefreshStage("addon","audio",second.stage,network,option),null);
  assert.equal(addonRefreshStage("addon","audio","primary",{type:"BLOCKED",mediaFailure:"network"},option),null);
  assert.equal(addonRefreshStage("addon","audio","primary",{type:"ERROR",mediaFailure:"decode"},option),null);
  assert.equal(addonRefreshStage("addon","audio","primary",{type:"ERROR"},{...option,expiresAt:1000},1000),"addon-refresh");
  assert.equal(addonRefreshStage("ytmusic","audio","primary",network,option),null);
  assert.deepEqual(calls,[["addon",id],["addon",id]]);
});


test("linked dual engine results never reenter legacy audio stages",async()=>{
  const {calls,deps,router}=setup();
  for(const status of ["APPROVED_LINKED_STREAM_ATTEMPT","LINKED_SOURCES_UNAVAILABLE","DUAL_ENGINE_UNMAPPED"]){
    deps.youtube.playback=async(id,catalog,s)=>{calls.push(["dual",id,catalog,s]);return {mode:"publisher_audio",status,...(status==="APPROVED_LINKED_STREAM_ATTEMPT"?{publisherAudio:credits}:{})};};
    const resolved=await router.resolve({...request,id:YT});
    assert.equal(resolved.stage,"dual-engine");
    assert.equal(nextPlaybackStage("ytmusic","audio","dual-engine",resolved.provider==="ytmusic"?resolved.options[0]:undefined),null);
  }
  assert.deepEqual(calls,Array(3).fill(["dual",YT,false,undefined]));
});


test("linked dual-engine network recovery refreshes once without falling back to legacy",async()=>{
  const {calls,deps,router}=setup();
  deps.youtube.playback=async(id,catalog,s)=>{calls.push(["dual",id,catalog,s]);return {mode:"publisher_audio",status:"APPROVED_LINKED_STREAM_ATTEMPT",publisherAudio:credits};};
  const first=await router.resolve({...request,id:YT});
  assert.ok(first.provider==="ytmusic");
  const failure={type:"ERROR",mediaFailure:"network"};
  assert.equal(addonRefreshStage("ytmusic","audio","dual-engine",failure,first.options[0]),"dual-refresh");
  const next=await router.resolve({...request,id:YT,stage:"dual-refresh"});
  assert.equal(next.stage,"dual-refresh");
  assert.equal(addonRefreshStage("ytmusic","audio","dual-refresh",failure,first.options[0]),null);
  assert.equal(nextPlaybackStage("ytmusic","audio","dual-refresh",first.options[0]),null);
  assert.deepEqual(calls,[["dual",YT,false,undefined],["dual",YT,false,undefined]]);
  deps.youtube.playback=async()=>({mode:"audio",audio:mp3});
  const invalid=await router.resolve({...request,id:YT,stage:"dual-refresh"});
  assert.ok(invalid.provider==="ytmusic");assert.deepEqual(invalid.options,[]);
});


test("all search providers discard late responses after cancellation",async()=>{
  for(const provider of ["ytmusic","internet_archive","wikimedia_commons","addon"] as const){
    const {deps,router}=setup();
    const controller=new AbortController();
    const late=async()=>{
      controller.abort();
      return [{id:YT,title:"Stale",artist:"Artist",artwork:null}];
    };
    deps.youtube.search=late;
    deps.archive.search=late;
    deps.commons.search=late;
    deps.addon={search:late,playback:async()=>({mode:"unavailable"})};
    await assert.rejects(router.search(provider,"song",controller.signal),{name:"AbortError"});
  }
});

test("local playback refuses mismatched file identity before decoding",async()=>{
  const {deps,router}=setup();
  deps.openLocal=async()=>({entry:{
    id:"local:180ea655-4bb5-45cd-895c-94bc378c8b56",
    kind:"audio",mimeType:"audio/mpeg",
  },blob:new Blob(["different recording"])});
  await assert.rejects(router.resolve({...request,id:LOCAL,canDecode:()=>assert.fail("Mismatched file reached decoder")}),/identity mismatch/);
});
