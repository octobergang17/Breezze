import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bindPlaybackCheckpointLifecycle,loadPlaybackCheckpoint,normalizePlaybackCheckpoint,
  PlaybackCheckpointWriter,savePlaybackCheckpoint,
} from "./playbackResume.ts";
import type { SessionState } from "./playbackPipeline.ts";

const now=1_760_000_000_000;
const first={id:"dQw4w9WgXcQ",title:" first ",artist:"Artist",artwork:"https://private.test/signed",recordingKind:"song"};
const second={id:"RgKAFK5djSk",title:"Next",artist:"Artist"};
const local={id:"local:01234567-89ab-4def-a123-0123456789ab",title:"Local demo",artist:"Me"};
const row=(positionSeconds:number,phase:SessionState["phase"]="playing",videoId=first.id):SessionState=>({
  phase,videoId,requestId:1,mode:"audio",durationSeconds:180,positionSeconds,message:null,
});
function fixture(){
  const cache=new Map<string,string>();
  const counts={writes:0,removes:0};
  const store={
    getItem:(key:string)=>cache.get(key)??null,
    setItem:(key:string,value:string)=>{cache.set(key,value);counts.writes++;},
    removeItem:(key:string)=>{cache.delete(key);counts.removes++;},
  };
  return {store,counts,cache};
}

test("checkpoint persists bounded real IDs, local files, a paired cursor and no transport URLs",()=>{
  const {store,cache}=fixture();
  const queue=Array.from({length:69},(_,index)=>({
    id:"q"+String(index).padStart(10,"0"),title:"Song "+index,artist:"Artist",
    artwork:"https://private.test/key",
  }));
  queue[45]={...second,artwork:"https://private.test/key"};
  const input={track:{...first,stream:{url:"https://private.test/sig"}},queue:[...queue,local],
    cursorId:second.id,mode:"video",positionSeconds:54.7,savedAt:now};
  const checkpoint=normalizePlaybackCheckpoint(input,now);
  assert.ok(checkpoint);
  assert.equal(checkpoint.queue.length,30);
  assert.equal(checkpoint.queue[5].id,second.id);
  assert.equal(checkpoint.queue.at(-1)?.id,local.id);
  assert.equal(checkpoint.track.id,first.id);
  assert.equal(checkpoint.track.title,"first");
  assert.equal(checkpoint.positionSeconds,54);
  assert.equal(checkpoint.mode,"video");
  assert.equal(checkpoint.cursorId,second.id);
  assert.ok(savePlaybackCheckpoint("profile-A",checkpoint,store,now));
  assert.equal(loadPlaybackCheckpoint("profile-B",store,now),null);
  assert.deepEqual(loadPlaybackCheckpoint("profile-A",store,now),checkpoint);
  assert.doesNotMatch([...cache.values()].join(""),/https:|signed|stream/);
});

test("expired, invalid and URL-shaped track checkpoints are rejected",()=>{
  const {store,cache}=fixture();
  const input={track:first,queue:[],cursorId:null,mode:"audio",positionSeconds:8,savedAt:now};
  assert.equal(normalizePlaybackCheckpoint({...input,positionSeconds:-3},now),null);
  assert.equal(normalizePlaybackCheckpoint({...input,track:{...first,id:"blob:https://example.test/stream"}},now),null);
  assert.equal(normalizePlaybackCheckpoint({...input,savedAt:now+100_000},now),null);
  const valid=normalizePlaybackCheckpoint(input,now);
  assert.ok(valid);
  assert.equal(savePlaybackCheckpoint("unsafe/profile",valid,store,now),false);
  assert.ok(savePlaybackCheckpoint("guest",valid,store,now));
  assert.equal(loadPlaybackCheckpoint("guest",store,now+31*24*60*60*1000),null);
  assert.equal(cache.size,0);
  const unavailable={
    getItem:()=>{throw Error("blocked");},
    setItem:()=>{throw Error("full");},
    removeItem:()=>{throw Error("blocked");},
  };
  assert.equal(loadPlaybackCheckpoint("guest",unavailable,now),null);
  assert.equal(savePlaybackCheckpoint("guest",valid,unavailable,now),false);
});

test("writer throttles progress, flushes paused/hidden samples, seeks and profile switches safely",()=>{
  const {store,counts}=fixture();
  const writer=new PlaybackCheckpointWriter(store);
  writer.observe("a",first,row(15,"ready"),[first,second],first.id,now);
  assert.equal(counts.writes,0);
  writer.observe("a",first,row(15),[first,second],first.id,now);
  writer.observe("a",first,row(17),[first,second],first.id,now+1500);
  assert.equal(counts.writes,1);
  // Seek backwards to the persisted point: don't flush the superseded 17s sample.
  writer.observe("a",first,row(15,"paused"),[first,second],first.id,now+1800);
  writer.flush(now+2000);
  assert.equal(loadPlaybackCheckpoint("a",store,now+2000)?.positionSeconds,15);
  writer.observe("a",first,row(23,"paused"),[first,second],first.id,now+4000);
  assert.equal(loadPlaybackCheckpoint("a",store,now+4000)?.positionSeconds,23);
  writer.observe("a",first,row(25),[first,second],first.id,now+5000);
  writer.observe("b",second,row(8,"playing",second.id),[second],second.id,now+5200);
  assert.equal(loadPlaybackCheckpoint("a",store,now+5200)?.positionSeconds,25);
  assert.equal(loadPlaybackCheckpoint("b",store,now+5200)?.positionSeconds,8);
  writer.complete("a",second.id,now+5300);
  assert.equal(loadPlaybackCheckpoint("a",store,now+5300)?.positionSeconds,25);
  writer.complete("a",first.id,now+5400);
  assert.equal(loadPlaybackCheckpoint("a",store,now+5400),null);
  writer.observe("b",second,row(9,"playing",second.id),[second],second.id,now+5500);
  writer.clear("b");
  writer.flush(now+5600);
  assert.equal(loadPlaybackCheckpoint("b",store,now+5600),null);
});

test("visibility restore never plays or flushes; hidden, teardown and freeze are bounded",()=>{
  const host=new EventTarget();
  const doc=new EventTarget() as EventTarget & {visibilityState:"hidden"|"visible"};
  doc.visibilityState="visible";
  let flushes=0;
  const dispose=bindPlaybackCheckpointLifecycle(()=>flushes++,host,doc);
  doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(flushes,0);
  doc.visibilityState="hidden";doc.dispatchEvent(new Event("visibilitychange"));
  doc.dispatchEvent(new Event("freeze"));
  host.dispatchEvent(new Event("pagehide"));
  assert.equal(flushes,3);
  dispose();host.dispatchEvent(new Event("pagehide"));doc.dispatchEvent(new Event("freeze"));
  assert.equal(flushes,3);
});

test("rewinding to the start clears old progress without clearing another recording",()=>{
  const {store}=fixture();
  const writer=new PlaybackCheckpointWriter(store);
  writer.observe("profile",first,row(20),[first,second],first.id,now);
  writer.observe("profile",first,row(24),[first,second],first.id,now+1000);
  writer.observe("profile",first,row(0.3,"paused"),[first,second],first.id,now+2000);
  writer.flush(now+2100);
  assert.equal(loadPlaybackCheckpoint("profile",store,now+2100),null);
  writer.observe("profile",first,row(20),[first,second],first.id,now+2200);
  writer.observe("profile",second,row(0.3,"paused",second.id),[first,second],second.id,now+2300);
  assert.equal(loadPlaybackCheckpoint("profile",store,now+2300)?.track.id,first.id);
});


test("saved playback keeps catalog runtime evidence but never stream metadata",()=>{
  const track={id:"addon:provider:42",title:"Recording",artist:"Artist",duration:"2:05",streamUrl:"https://private.test/file"};
  const checkpoint=normalizePlaybackCheckpoint({track,queue:[track],cursorId:track.id,mode:"audio",positionSeconds:12,savedAt:now},now);
  assert.ok(checkpoint);assert.equal(checkpoint.track.duration,"2:05");assert.equal(checkpoint.queue[0].duration,"2:05");
  assert.doesNotMatch(JSON.stringify(checkpoint),/streamUrl|private.test/);
});


test("escaped queue metadata cannot create an unreadable checkpoint and cursor survives trimming",()=>{
  const {store,cache}=fixture();
  const text="\\\"".repeat(100);
  const queue=Array.from({length:30},(_,i)=>({
    id:"q"+String(i).padStart(10,"0"),title:text,artist:text,
  }));
  const cursor=queue[5].id;
  const value=normalizePlaybackCheckpoint({track:first,queue,cursorId:cursor,mode:"video",positionSeconds:15,savedAt:now},now);
  assert.ok(value);
  assert.ok(JSON.stringify(value).length>20_000);
  assert.ok(savePlaybackCheckpoint("profile",value,store,now));
  const restored=loadPlaybackCheckpoint("profile",store,now);
  assert.ok(restored);
  assert.equal(restored.cursorId,cursor);
  assert.equal(restored.track.id,first.id);
  assert.ok(restored.queue.some(item=>item.id===cursor));
  assert.ok(restored.queue.length<30);
  assert.ok([...cache.values()][0].length<=20_000);
});

test("transient storage failure remains retryable without leaking between profiles",()=>{
  const {store,counts}=fixture();
  let blocked=true;
  const writer=new PlaybackCheckpointWriter({...store,setItem:(key,value)=>{
    if(blocked)throw Error("temporarily unavailable");
    store.setItem(key,value);
  }});
  writer.observe("a",first,row(15,"paused"),[first],first.id,now);
  assert.equal(counts.writes,0);
  blocked=false;
  writer.flush(now+100);
  assert.equal(loadPlaybackCheckpoint("a",store,now+100)?.positionSeconds,15);
  blocked=true;
  writer.observe("a",first,row(20,"paused"),[first],first.id,now+200);
  writer.observe("b",first,row(20,"paused"),[first],first.id,now+300);
  blocked=false;
  writer.flush(now+400);
  assert.equal(loadPlaybackCheckpoint("a",store,now+400)?.positionSeconds,15);
  assert.equal(loadPlaybackCheckpoint("b",store,now+400)?.positionSeconds,20);
});

test("long playlists restore the logical paired cursor and subsequent tracks beyond the first 100 entries",()=>{
  const {store}=fixture();
  const queue=Array.from({length:250},(_,i)=>({
    id:"q"+String(i).padStart(10,"0"),title:"Song "+i,artist:"Artist",
  }));
  const cursor=queue[175].id;
  const checkpoint=normalizePlaybackCheckpoint({track:first,queue,cursorId:cursor,
    mode:"video",positionSeconds:32,savedAt:now},now);
  assert.ok(checkpoint);
  assert.equal(checkpoint.cursorId,cursor);
  assert.deepEqual(checkpoint.queue.map(x=>x.id),queue.slice(170,200).map(x=>x.id));
  assert.ok(savePlaybackCheckpoint("profile",checkpoint,store,now));
  const restored=loadPlaybackCheckpoint("profile",store,now);
  assert.deepEqual(restored,checkpoint);
  assert.equal(restored?.track.id,first.id);
});

test("missing cursor falls back to the active recording deep in the queue and skips malformed or duplicate rows",()=>{
  const queue=Array.from({length:160},(_,i)=>({
    id:"q"+String(i).padStart(10,"0"),title:"Song "+i,artist:"Artist",
  }));
  const active=queue[140];
  const input=[...queue.slice(0,140),null,active,active,null,...queue.slice(141)];
  const checkpoint=normalizePlaybackCheckpoint({track:active,queue:input,cursorId:"unknown",
    mode:"audio",positionSeconds:42,savedAt:now},now);
  assert.ok(checkpoint);
  assert.equal(checkpoint.cursorId,active.id);
  assert.deepEqual(checkpoint.queue.map(x=>x.id),queue.slice(135).map(x=>x.id));
});
