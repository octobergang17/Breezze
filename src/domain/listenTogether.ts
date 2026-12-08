import {isCatalogTrackId} from "./providerTrackId.ts";
import type {Track} from "../api/ytmusic.ts";
import type {SessionState} from "./playbackPipeline.ts";

export interface RoomTrack {id:string;title:string;artist:string;duration:number}
export interface RoomUser {user_id:string;username:string;is_host:boolean;is_connected:boolean}
export interface RoomSnapshot {room_code:string;host_id:string;users:RoomUser[];current_track:RoomTrack|null;is_playing:boolean;position:number;last_update:number}
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const validRoomCode=(v:unknown):v is string=>typeof v==="string"&&/^[A-Z0-9]{6}$/.test(v);
export const validRoomUser=(v:unknown):v is string=>typeof v==="string"&&UUID.test(v);
const record=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null;
const text=(v:unknown,max:number):v is string=>typeof v==="string"&&!!v.trim()&&v.length<=max;
const time=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=86400000;
export function roomTrack(v:unknown):RoomTrack|null{
  const t=record(v);
  return t&&isCatalogTrackId(t.id)&&text(t.title,200)&&text(t.artist,200)&&time(t.duration)&&t.duration>0?
    {id:t.id,title:t.title,artist:t.artist,duration:t.duration}:null;
}
export function shareableTrack(track:Track|null,session:SessionState):RoomTrack|null{
  if(!track||session.mode!=="audio"||track.id!==session.videoId||track.recordingKind==="video"||
     ["idle","resolving","error","blocked"].includes(session.phase)||!session.durationSeconds)return null;
  return roomTrack({id:track.id,title:track.title,artist:track.artist,duration:Math.round(session.durationSeconds*1000)});
}
export function parseRoomSnapshot(v:unknown,code:string,member:string):RoomSnapshot|null{
  const s=record(v);
  if(!s||s.room_code!==code||!validRoomCode(code)||!validRoomUser(member)||
     !validRoomUser(s.host_id)||!Array.isArray(s.users)||s.users.length>20||
     typeof s.is_playing!=="boolean"||!time(s.position)||typeof s.last_update!=="number"||
     !Number.isSafeInteger(s.last_update)||s.last_update<=0)return null;
  const users:RoomUser[]=[];
  for(const item of s.users){const u=record(item);
    if(!u||!validRoomUser(u.user_id)||!text(u.username,80)||typeof u.is_host!=="boolean"||typeof u.is_connected!=="boolean"||
       users.some(x=>x.user_id===u.user_id)||u.is_host!==(u.user_id===s.host_id))return null;
    users.push({user_id:u.user_id,username:u.username,is_host:u.is_host,is_connected:u.is_connected});
  }
  if(!users.some(u=>u.user_id===member)||!users.some(u=>u.user_id===s.host_id))return null;
  const track=s.current_track===null?null:roomTrack(s.current_track);
  if(s.current_track!==null&&!track)return null;
  return {room_code:code,host_id:s.host_id,users,current_track:track,is_playing:s.is_playing,
    position:track?Math.min(s.position,track.duration):0,last_update:s.last_update};
}
export function roomPlaybackTarget(snapshot:RoomSnapshot):{track:Track;seconds:number;playing:boolean}|null{
  const t=snapshot.current_track;
  if(!t)return null;
  // The host periodically publishes its actual media position. Do not extrapolate
  // from different devices' wall clocks or assume media started successfully.
  const seconds=Math.round(t.duration/1000);
  const duration=seconds>0?Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0"):undefined;
  return {track:{id:t.id,title:t.title,artist:t.artist,artwork:null,recordingKind:"song",duration},
    seconds:Math.min(snapshot.position,t.duration)/1000,playing:snapshot.is_playing};
}
export function decodeRoomMessage(raw:unknown):{type:string;payload:Record<string,unknown>}|null{
  if(typeof raw!=="string"||raw.length>65536||new TextEncoder().encode(raw).length>65536)return null;
  try{const m=record(JSON.parse(raw));if(!m||!text(m.type,64))return null;
    const payload=record(m.payload??{});return payload?{type:m.type,payload}:null;
  }catch{return null;}
}
