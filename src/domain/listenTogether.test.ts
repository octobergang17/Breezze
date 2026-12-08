import {test} from "node:test";
import assert from "node:assert/strict";
import {parseRoomSnapshot,roomTrack,shareableTrack,roomPlaybackTarget,decodeRoomMessage} from "./listenTogether.ts";
import {idleSession} from "./playbackPipeline.ts";
const host="038fc6b8-bf9b-445a-9c23-96aaf4425ec1",guest="44ea417f-05e6-41d5-82a8-fac8813d2a15",code="ABC234";
const track={id:"abcdefghijk",title:"Original tone",artist:"QA",duration:9000};
const state={room_code:code,host_id:host,users:[{user_id:host,username:"Host",is_host:true,is_connected:true},{user_id:guest,username:"Guest",is_host:false,is_connected:true}],current_track:track,is_playing:true,position:1500,last_update:123456};
test("room snapshot strips private fields and converts milliseconds to decoder seconds",()=>{
  const room=parseRoomSnapshot({...state,current_track:{...track,url:"https://example.invalid/private",credentials:"secret"}},code,guest);
  assert.ok(room);assert.deepEqual(room.current_track,track);
  assert.deepEqual(roomPlaybackTarget(room),{track:{id:track.id,title:track.title,artist:track.artist,artwork:null,recordingKind:"song",duration:"0:09"},seconds:1.5,playing:true});
  assert.equal(parseRoomSnapshot({...state,position:10000},code,guest)?.position,9000);
});
test("room identities, membership and malformed transport payloads fail closed",()=>{
  assert.equal(parseRoomSnapshot(state,"WRONG1",guest),null);
  assert.equal(parseRoomSnapshot({...state,users:[state.users[0]]},code,guest),null);
  assert.equal(parseRoomSnapshot({...state,users:[...state.users,state.users[0]]},code,guest),null);
  assert.equal(parseRoomSnapshot({...state,position:NaN},code,guest),null);
  assert.equal(roomTrack({...track,id:"local:038fc6b8-bf9b-445a-9c23-96aaf4425ec1"}),null);
  assert.equal(roomTrack({...track,id:"https://example.invalid"}),null);
  assert.equal(decodeRoomMessage("null"),null);
  assert.equal(decodeRoomMessage('{"type":"sync_state","payload":[]}'),null);
});
test("only actual catalog audio with a known duration is shareable",()=>{
  const item={id:track.id,title:track.title,artist:track.artist,artwork:null};
  const playback={...idleSession,videoId:track.id,phase:"playing" as const,durationSeconds:9};
  assert.deepEqual(shareableTrack(item,playback),track);
  assert.equal(shareableTrack(item,{...playback,mode:"video"}),null);
  assert.equal(shareableTrack(item,{...playback,phase:"resolving"}),null);
  assert.equal(shareableTrack({...item,id:"local:abc"},{...playback,videoId:"local:abc"}),null);
});

test("room playback preserves approved add-on identity and known duration",()=>{
  const linked={...track,id:"addon:spine:42",duration:125000};
  const room=parseRoomSnapshot({...state,current_track:linked},code,guest);
  assert.ok(room);assert.equal(roomPlaybackTarget(room)?.track.duration,"2:05");
  assert.equal(roomPlaybackTarget(room)?.track.id,linked.id);
  assert.equal(roomTrack({...linked,duration:0}),null);
  assert.equal(decodeRoomMessage(JSON.stringify({type:"sync_state",payload:{label:"é".repeat(33000)}})),null);
});
