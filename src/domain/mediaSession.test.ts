import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bindMediaSessionActions, mediaMetadataFor, mediaPlaybackState,
  mediaPosition, updateMediaSessionMetadata, updateMediaSessionPosition,
  type MediaTransportControls,
} from "./mediaSession.ts";

test("lockscreen metadata contains actual track/artist, never unsafe cover links",()=>{
  const result=mediaMetadataFor({
    title:"Actual provider title",artist:"Provider artist",
    artwork:"https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg",
  });
  assert.equal(result.title,"Actual provider title");
  assert.equal(result.artist,"Provider artist");
  assert.equal(result.artwork?.length,1);
  assert.deepEqual(mediaMetadataFor({
    title:"Unknown",artist:"Artist",artwork:"javascript:alert(1)",
  }).artwork,[]);
  assert.deepEqual(mediaMetadataFor({
    title:"Unknown",artist:"Artist",artwork:"http://unsafe.test/a.jpg",
  }).artwork,[]);
});
test("hardware playback status uses observed PLAYING only",()=>{
  assert.equal(mediaPlaybackState("resolving"),"none");
  assert.equal(mediaPlaybackState("ready"),"paused");
  assert.equal(mediaPlaybackState("buffering"),"paused");
  assert.equal(mediaPlaybackState("playing"),"playing");
  assert.equal(mediaPlaybackState("blocked"),"none");
  assert.equal(mediaPlaybackState("error"),"none");
});
test("position never claims unknown duration or values beyond track end",()=>{
  assert.equal(mediaPosition(10,null),null);
  assert.equal(mediaPosition(10,0),null);
  assert.equal(mediaPosition(-1,60),null);
  assert.deepEqual(mediaPosition(100,60),{
    duration:60,position:60,playbackRate:1,
  });
});
test("media key actions remain inside Breezze and clean up",()=>{
  const handlers=new Map<string,((details: {seekTime?:number;seekOffset?:number})=>void)|null>();
  const calls:string[]=[];
  const media={
    setActionHandler(name:string,fn:((details: {seekTime?:number;seekOffset?:number})=>void)|null){
      handlers.set(name,fn);
    },
    metadata:null,playbackState:"none",
    setPositionState(details:unknown){calls.push("position:"+JSON.stringify(details));},
  } as unknown as MediaSession;
  const controls:MediaTransportControls={
    play:()=>calls.push("play"),
    pause:()=>calls.push("pause"),
    previous:()=>calls.push("previous"),
    next:()=>calls.push("next"),
    seekTo:n=>calls.push("to:"+n),
    seekBackward:n=>calls.push("back:"+n),
    seekForward:n=>calls.push("forward:"+n),
  };
  const dispose=bindMediaSessionActions(media,controls);
  handlers.get("play")?.({});
  handlers.get("pause")?.({});
  handlers.get("stop")?.({});
  handlers.get("previoustrack")?.({});
  handlers.get("nexttrack")?.({});
  handlers.get("seekto")?.({seekTime:27});
  handlers.get("seekto")?.({});
  handlers.get("seekbackward")?.({});
  handlers.get("seekforward")?.({seekOffset:12});
  updateMediaSessionPosition(media,"playing",40,90);
  assert.deepEqual(calls,[
    "play","pause","pause","previous","next","to:27","back:10","forward:12",
    'position:{"duration":90,"position":40,"playbackRate":1}',
  ]);
  assert.equal(media.playbackState,"playing");
  dispose();
  assert.equal(media.playbackState,"none");
  assert.equal(media.metadata,null);
  assert.ok([...handlers.values()].every(x=>x===null));
});
test("unsupported platform never crashes media controls",()=>{
  assert.doesNotThrow(()=>bindMediaSessionActions(null,{} as MediaTransportControls)());
  assert.doesNotThrow(()=>updateMediaSessionMetadata(null,{title:"song",artist:"artist"}));
  assert.doesNotThrow(()=>updateMediaSessionPosition(null,"paused",30,60));
  const fake={
    setActionHandler:()=>{throw Error("not supported");},
    setPositionState:()=>{throw Error("not supported");},
    set playbackState(_x:string){throw Error("not supported");},
    set metadata(_x:unknown){throw Error("not supported");},
  } as unknown as MediaSession;
  assert.doesNotThrow(()=>bindMediaSessionActions(fake,{} as MediaTransportControls)());
  assert.doesNotThrow(()=>updateMediaSessionPosition(fake,"paused",30,60));
});
