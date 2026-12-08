import { isCatalogTrackId } from "./providerTrackId.ts";

/** Client boundary for the separately deployed Convx-compatible JSON protocol.
 * Remote messages are untrusted metadata, never playback authorization. */
const MAX_FRAME=64*1024;
const MAX_MS=24*60*60*1000;
const ROOM=/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Obj=Record<string,unknown>;
type RoomTrack={id:string;title:string;artist:string;duration:number};
type RoomMember={userId:string;name:string;connected:boolean};
export type RoomSnapshot={
  roomCode:string;hostId:string;members:RoomMember[];track:RoomTrack|null;
  playing:boolean;positionMs:number;serverTime:number;control:"owner"|"everyone";
  expiresAt:number;queue:RoomTrack[];
};
export type RoomEvent=
  | {kind:"joined";userId:string;sessionToken:string|null;state:RoomSnapshot}
  | {kind:"state";state:RoomSnapshot}
  | {kind:"join-request";userId:string;name:string}
  | {kind:"playback";fromUserId:string;action:"play"|"pause"|"seek"|"change_track"|"skip_next"|"skip_prev";positionMs:number|null;serverTime:number;track:RoomTrack|null}
  | {kind:"pong";serverTime:number}
  | {kind:"buffer";trackId:string;ready:boolean}
  | {kind:"closed"}
  | {kind:"error";message:string};
const object=(value:unknown):Obj|null=>value!==null&&typeof value==="object"&&!Array.isArray(value)?value as Obj:null;
const label=(v:unknown,max:number):v is string=>typeof v==="string"&&v.trim().length>0&&v.length<=max;
const uid=(v:unknown):v is string=>typeof v==="string"&&UUID.test(v);
const time=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const position=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=MAX_MS;
export function isRoomCode(value:unknown):value is string{return typeof value==="string"&&ROOM.test(value);}

function track(value:unknown):RoomTrack|null{
  const t=object(value);
  if(!t||!isCatalogTrackId(t.id)||!label(t.title,200)||!label(t.artist,200)||!position(t.duration)||t.duration<=0)return null;
  // Do not carry arbitrary artwork URLs, stream URLs, account IDs or local file paths.
  return {id:t.id,title:t.title,artist:t.artist,duration:t.duration};
}
function snapshot(value:unknown):RoomSnapshot|null{
  const s=object(value);
  if(!s||!isRoomCode(s.room_code)||!uid(s.host_id)||typeof s.is_playing!=="boolean"||
     !position(s.position)||!time(s.last_update)||!time(s.expires_at)||
     (s.control_mode!=="owner"&&s.control_mode!=="everyone")||
     !Array.isArray(s.users)||s.users.length>20||!Array.isArray(s.queue)||s.queue.length>50)return null;
  const members:RoomMember[]=[];
  for(const value of s.users){
    const m=object(value);
    if(!m||!uid(m.user_id)||!label(m.username,80)||typeof m.is_connected!=="boolean")return null;
    members.push({userId:m.user_id,name:m.username,connected:m.is_connected});
  }
  if(new Set(members.map(m=>m.userId)).size!==members.length||!members.some(m=>m.userId===s.host_id))return null;
  const current=s.current_track===null?null:track(s.current_track);
  if(s.current_track!==null&&!current)return null;
  const queue:RoomTrack[]=[];
  for(const raw of s.queue){const parsed=track(raw);if(!parsed)return null;queue.push(parsed);}
  return {roomCode:s.room_code,hostId:s.host_id,members,track:current,playing:s.is_playing,
    positionMs:s.position,serverTime:s.last_update,control:s.control_mode,expiresAt:s.expires_at,queue};
}
export function parseRoomFrame(raw:unknown):RoomEvent|null{
  if(typeof raw!=="string"||raw.length>MAX_FRAME||new TextEncoder().encode(raw).length>MAX_FRAME)return null;
  let frame:Obj|null;
  try{frame=object(JSON.parse(raw));}catch{return null;}
  if(!frame)return null;
  const p=object(frame.payload);
  if(frame.type==="room_closed"||frame.type==="kicked")return {kind:"closed"};
  if(!p)return null;
  switch(frame.type){
    case "room_created":case "join_approved":case "reconnected":{
      const state=snapshot(p.state);
      const token=frame.type==="reconnected"?null:p.session_token;
      if(!state||!uid(p.user_id)||!state.members.some(m=>m.userId===p.user_id)||
         (frame.type!=="reconnected"&&!uid(token)))return null;
      return {kind:"joined",userId:p.user_id,sessionToken:typeof token==="string"?token:null,state};
    }
    case "sync_state":{const state=snapshot(p);return state?{kind:"state",state}:null;}
    case "join_request":return uid(p.user_id)&&label(p.username,80)?{kind:"join-request",userId:p.user_id,name:p.username}:null;
    case "pong":return time(p.server_time)?{kind:"pong",serverTime:p.server_time}:null;
    case "buffer_wait":case "buffer_complete":return isCatalogTrackId(p.track_id)?{kind:"buffer",trackId:p.track_id,ready:frame.type==="buffer_complete"}:null;
    case "sync_playback":{
      const action=p.action;
      if(action!=="play"&&action!=="pause"&&action!=="seek"&&action!=="change_track"&&action!=="skip_next"&&action!=="skip_prev")return null;
      if(!uid(p.from_user_id)||!time(p.server_time)||(p.position!==undefined&&!position(p.position)))return null;
      const item=p.track_info===undefined?null:track(p.track_info);
      if(p.track_info!==undefined&&!item)return null;
      if((action==="change_track"||action==="skip_next"||action==="skip_prev")&&!item)return null;
      if(action==="seek"&&!position(p.position))return null;
      return {kind:"playback",fromUserId:p.from_user_id,action,positionMs:typeof p.position==="number"?p.position:null,serverTime:p.server_time,track:item};
    }
    case "error":case "join_rejected":return {kind:"error",message:label(p.message,180)?p.message:label(p.reason,180)?p.reason:"Room request rejected."};
    default:return null;
  }
}

/** A room never grants rights or relays media. Local playback resolves its own catalog ID. */
export function roomPlaybackCommand(action:"play"|"pause"|"seek"|"change_track",seconds:number,recording?:unknown):string|null{
  if(!Number.isFinite(seconds)||!position(seconds*1000))return null;
  const payload:Obj={action,position:Math.round(seconds*1000)};
  if(action==="change_track"){
    const t=track(recording);if(!t)return null;payload.track_id=t.id;payload.track_info=t;
  }
  return JSON.stringify({type:"playback_action",payload});
}

/** Only the configured HTTPS origin is used. No endpoint from room payloads. */
export function roomSocketUrl(origin:string,code:string):string|null{
  if(!isRoomCode(code))return null;
  try{
    const u=new URL(origin);
    if(u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash)return null;
    u.protocol="wss:";u.pathname="/room/"+code;return u.href;
  }catch{return null;}
}

/** Convert a bounded round trip into a server-clock offset. */
export function roomClockOffset(sentMs:number,receivedMs:number,serverMs:number):number|null{
  if(!time(sentMs)||!time(receivedMs)||!time(serverMs)||receivedMs<sentMs||receivedMs-sentMs>10000)return null;
  return serverMs-(sentMs+(receivedMs-sentMs)/2);
}
/** Stale snapshots require a fresh sync; never extrapolate unbounded playback. */
export function roomTargetSeconds(state:RoomSnapshot,nowMs:number,offsetMs:number):number|null{
  if(!state.track||!time(nowMs)||!Number.isFinite(offsetMs)||nowMs+offsetMs>=state.expiresAt)return null;
  const elapsed=nowMs+offsetMs-state.serverTime;
  if(elapsed< -1000||elapsed>30000)return null;
  return Math.min(state.track.duration,state.positionMs+(state.playing?Math.max(0,elapsed):0))/1000;
}
