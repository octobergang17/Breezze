import {test} from "node:test";
import assert from "node:assert/strict";
import {parseRoomFrame,roomPlaybackCommand,roomSocketUrl,roomClockOffset,roomTargetSeconds} from "./listenTogetherProtocol.ts";
const host="12345678-1234-1234-1234-123456789012";
const token="87654321-1234-1234-1234-123456789012";
const song={id:"dQw4w9WgXcQ",title:"Recording",artist:"Artist",duration:180000,url:"https://untrusted.example/stream"};
const state={room_code:"ABC234",host_id:host,users:[{user_id:host,username:"Host",is_connected:true}],current_track:song,
  is_playing:true,position:1000,last_update:10000,expires_at:100000,control_mode:"owner",queue:[song]};
const frame=(type:string,payload:unknown)=>JSON.stringify({type,payload});
test("room handshake accepts valid state and strips media URLs",()=>{
  const event=parseRoomFrame(frame("room_created",{user_id:host,session_token:token,state}));
  assert.ok(event?.kind==="joined");
  assert.equal(event.sessionToken,token);
  assert.deepEqual(event.state.track,{id:song.id,title:song.title,artist:song.artist,duration:song.duration});
  assert.equal(event.state.queue.length,1);
  assert.equal(parseRoomFrame(frame("room_created",{user_id:host,session_token:"invalid",state})),null);
});
test("malformed, oversized, private and unknown provider data cannot control playback",()=>{
  assert.equal(parseRoomFrame("not JSON"),null);
  assert.equal(parseRoomFrame(" ".repeat(65537)),null);
  for(const id of ["local:abc","https://example.org/audio","archive:../secret"]){
    assert.equal(parseRoomFrame(frame("sync_state",{...state,current_track:{...song,id}})),null);
  }
  assert.equal(parseRoomFrame(frame("sync_state",{...state,queue:Array(201).fill(song)})),null);
  assert.equal(parseRoomFrame(frame("sync_playback",{action:"seek",position:-1,from_user_id:host,server_time:10000})),null);
  assert.equal(parseRoomFrame(frame("sync_playback",{action:"change_track",from_user_id:host,server_time:10000})),null);
});
test("commands use millisecond positions and only share permitted recording metadata",()=>{
  const cmd=roomPlaybackCommand("change_track",1.25,song);
  assert.ok(cmd);
  assert.deepEqual(JSON.parse(cmd),{type:"playback_action",payload:{action:"change_track",position:1250,track_id:song.id,
    track_info:{id:song.id,title:song.title,artist:song.artist,duration:song.duration}}});
  assert.equal(roomPlaybackCommand("change_track",0,{...song,id:"local:private"}),null);
  assert.equal(roomPlaybackCommand("seek",Infinity),null);
});
test("socket URL stays on the configured secure origin and validates room code",()=>{
  assert.equal(roomSocketUrl("https://rooms.example","ABC234"),"wss://rooms.example/room/ABC234");
  for(const origin of ["http://rooms.example","https://user:pass@rooms.example","https://rooms.example/path","https://rooms.example/?x=1"]){
    assert.equal(roomSocketUrl(origin,"ABC234"),null);
  }
  assert.equal(roomSocketUrl("https://rooms.example","../bad"),null);
});
test("clock projection respects pause, expiry, duration and stale state",()=>{
  const event=parseRoomFrame(frame("sync_state",state));
  assert.ok(event?.kind==="state");
  assert.equal(roomClockOffset(10000,10200,10600),500);
  assert.equal(roomClockOffset(10000,30000,10600),null);
  assert.equal(roomTargetSeconds(event.state,12000,500),3.5);
  assert.equal(roomTargetSeconds({...event.state,playing:false},12000,500),1);
  assert.equal(roomTargetSeconds(event.state,50000,0),null);
  assert.equal(roomTargetSeconds(event.state,100000,0),null);
});

test("connected provider room track IDs survive and private/zero-duration tracks fail closed",()=>{
  const addon={...song,id:"addon:spine:42"};
  const cmd=roomPlaybackCommand("change_track",0,addon);
  assert.ok(cmd);assert.equal(JSON.parse(cmd).payload.track_id,addon.id);
  assert.equal(roomPlaybackCommand("change_track",0,{...addon,duration:0}),null);
  assert.equal(parseRoomFrame(frame("sync_state",{...state,queue:Array(51).fill(song)})),null);
});
