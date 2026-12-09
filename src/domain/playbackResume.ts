import { isCatalogTrackId } from "./providerTrackId.ts";
import {catalogDurationSeconds} from "./catalogDuration.ts";
import type { MediaMode, SessionState } from "./playbackPipeline.ts";

const PREFIX = "breezze.v1.resume.";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const WRITE_INTERVAL_MS = 5_000;
const MAX_POSITION = 86_400;
const MAX_QUEUE = 30;
const MAX_STORED_LENGTH = 20_000;
const LOCAL_ID = /^local:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type ResumeStorage = Pick<Storage,"getItem"|"setItem"|"removeItem">;

export interface ResumeTrack {
  id: string;
  title: string;
  artist: string;
  artwork: null;
  duration?:string;
  recordingKind?: "song" | "video" | "episode";
}

export interface PlaybackCheckpoint {
  track: ResumeTrack;
  queue: ResumeTrack[];
  cursorId: string;
  mode: MediaMode;
  positionSeconds: number;
  savedAt: number;
}

function trackFrom(input: unknown): ResumeTrack | null {
  if (!input || typeof input !== "object") return null;
  const {id,title,artist,recordingKind,duration}=input as Record<string,unknown>;
  if (typeof id !== "string" || !(isCatalogTrackId(id)||LOCAL_ID.test(id)) ||
      typeof title !== "string" || !title.trim() || typeof artist !== "string") return null;
  return {
    id,title:title.trim().slice(0,200),artist:artist.trim().slice(0,200),artwork:null,
    ...(typeof duration==="string"&&catalogDurationSeconds(duration)!==undefined?{duration}:{}),
    ...(recordingKind==="song"||recordingKind==="video"||recordingKind==="episode" ? {recordingKind} : {}),
  };
}

function keyFor(profileId: string): string | null {
  return /^[a-z0-9_-]{1,128}$/i.test(profileId) ? PREFIX+profileId : null;
}

function browserStorage(): ResumeStorage | null {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function normalizePlaybackCheckpoint(value: unknown, now=Date.now()): PlaybackCheckpoint | null {
  if (!value || typeof value!=="object") return null;
  const row=value as Record<string,unknown>;
  const track=trackFrom(row.track);
  const {mode,positionSeconds,savedAt}=row;
  if (!track || (mode!=="audio"&&mode!=="video") ||
      typeof positionSeconds!=="number" || !Number.isFinite(positionSeconds) ||
      positionSeconds<1 || positionSeconds>MAX_POSITION ||
      typeof savedAt!=="number" || !Number.isFinite(savedAt) ||
      savedAt<=0 || savedAt>now+60_000 || now-savedAt>MAX_AGE_MS) return null;
  // Locate the logical cursor before truncating: long playlists can have
  // hundreds of entries and paired videos need not share the queue ID.
  const inputQueue:unknown[]=Array.isArray(row.queue)?row.queue:[];
  const findTrack=(id:unknown)=>typeof id==="string"?inputQueue.findIndex(input=>
    !!input&&typeof input==="object"&&(input as {id?:unknown}).id===id&&trackFrom(input)!==null
  ):-1;
  let cursorIndex=findTrack(row.cursorId);
  if(cursorIndex<0)cursorIndex=findTrack(track.id);
  const cursor=cursorIndex>=0?trackFrom(inputQueue[cursorIndex])!:track;
  const requested=cursor.id;
  const seen=new Set<string>([requested]);
  const earlier:ResumeTrack[]=[];
  for(let i=cursorIndex-1;i>=0&&earlier.length<5;i--){
    const item=trackFrom(inputQueue[i]);
    if(item&&!seen.has(item.id)){earlier.push(item);seen.add(item.id);}
  }
  earlier.reverse();
  const queue=[...earlier,cursor];
  for(let i=cursorIndex+1;i<inputQueue.length&&queue.length<MAX_QUEUE;i++){
    const item=trackFrom(inputQueue[i]);
    if(item&&!seen.has(item.id)){queue.push(item);seen.add(item.id);}
  }
  return {track,mode,positionSeconds:Math.floor(positionSeconds),savedAt,queue,cursorId:requested};
}

export function loadPlaybackCheckpoint(profileId:string,store=browserStorage(),now=Date.now()): PlaybackCheckpoint|null {
  const key=keyFor(profileId);
  if(!key||!store)return null;
  try{
    const raw=store.getItem(key);
    if(!raw)return null;
    const checkpoint=raw.length<=MAX_STORED_LENGTH?normalizePlaybackCheckpoint(JSON.parse(raw),now):null;
    if(!checkpoint)store.removeItem(key);
    return checkpoint;
  }catch{return null;}
}

export function savePlaybackCheckpoint(profileId:string,checkpoint:PlaybackCheckpoint|null,
    store=browserStorage(),now=Date.now()):boolean{
  const key=keyFor(profileId);
  if(!key||!store)return false;
  try{
    if(checkpoint===null)store.removeItem(key);
    else {
      const sanitized=normalizePlaybackCheckpoint(checkpoint,now);
      if(!sanitized)return false;
      // JSON escaping can expand otherwise valid bounded metadata beyond
      // the read limit. Retain the logical cursor and upcoming tracks first.
      let encoded=JSON.stringify(sanitized);
      while(encoded.length>MAX_STORED_LENGTH&&sanitized.queue.length>1){
        if(sanitized.queue[0].id!==sanitized.cursorId)sanitized.queue.shift();
        else sanitized.queue.pop();
        encoded=JSON.stringify(sanitized);
      }
      if(encoded.length>MAX_STORED_LENGTH)return false;
      store.setItem(key,encoded);
    }
    return true;
  }catch{return false;}
}

type ObservedPlayback = Pick<SessionState,"videoId"|"positionSeconds"|"mode"|"phase"|"durationSeconds">;

/** Retain a dirty in-memory sample, not a timer or React render dependency.
 * Write at most every five seconds while playing and flush on pause/hide. */
export class PlaybackCheckpointWriter {
  private buffered:{profileId:string;value:PlaybackCheckpoint}|null=null;
  private last:{profileId:string;value:PlaybackCheckpoint;writtenAt:number}|null=null;
  private readonly store?: ResumeStorage|null;
  constructor(store?:ResumeStorage|null){this.store=store;}

  observe(profileId:string,track:unknown,session:ObservedPlayback,
      queue:readonly unknown[]=[],cursorId:string|null=null,now=Date.now()):void{
    const candidate=trackFrom(track);
    if(!candidate||session.videoId!==candidate.id||!keyFor(profileId))return;
    if(session.phase==="ended"){
      this.complete(profileId,candidate.id,now);
      return;
    }
    if(session.phase!=="playing"&&session.phase!=="paused"&&session.phase!=="buffering")return;
    const duration=session.durationSeconds;
    const rawPosition=session.positionSeconds;
    const positionSeconds=typeof duration==="number"&&duration>0?Math.min(rawPosition,duration):rawPosition;
    // A paused, loaded recording rewound to its start no longer has a
    // resume point. Do not treat a transport still starting at zero as a seek.
    if(session.phase==="paused"&&duration!==null&&duration>0&&positionSeconds>=0&&positionSeconds<1){
      this.complete(profileId,candidate.id,now);
      return;
    }
    const value=normalizePlaybackCheckpoint({
      track:candidate,mode:session.mode,savedAt:now,queue,cursorId,positionSeconds,
    },now);
    if(!value)return;
    if(this.buffered && this.buffered.profileId!==profileId){
      this.flush(now);
      // Never retain a failed sample from a different account.
      if(this.buffered?.profileId!==profileId)this.buffered=null;
    }
    if(this.buffered && sameProgress(this.buffered.value,value)){
      if(session.phase==="paused")this.flush(now);
      return;
    }
    if(this.last?.profileId===profileId&&sameProgress(this.last.value,value)){
      this.buffered=null;
      return;
    }
    this.buffered={profileId,value};
    if(session.phase==="paused"||this.last?.profileId!==profileId||
      this.last.value.track.id!==value.track.id||now-this.last.writtenAt>=WRITE_INTERVAL_MS)
      this.flush(now);
  }

  flush(now=Date.now()):void{
    const dirty=this.buffered;
    if(!dirty)return;
    if(savePlaybackCheckpoint(dirty.profileId,dirty.value,this.store,now)){
      this.buffered=null;
      this.last={...dirty,writtenAt:now};
    }
    // A transient write failure remains dirty until a later observation or
    // lifecycle flush. Account switches, clear and completion discard it.
  }

  /** Drop a completed recording immediately; never erase another selection. */
  complete(profileId:string,trackId:string,now=Date.now()):void{
    if(this.buffered?.profileId===profileId&&this.buffered.value.track.id===trackId)
      this.buffered=null;
    const stored=loadPlaybackCheckpoint(profileId,this.store,now);
    if(stored?.track.id===trackId)savePlaybackCheckpoint(profileId,null,this.store,now);
    if(this.last?.profileId===profileId&&this.last.value.track.id===trackId)this.last=null;
  }

  /** Opting out or removing a profile cannot leave a pending future write. */
  clear(profileId:string):void{
    if(this.buffered?.profileId===profileId)this.buffered=null;
    if(this.last?.profileId===profileId)this.last=null;
    savePlaybackCheckpoint(profileId,null,this.store);
  }
}

function sameProgress(a:PlaybackCheckpoint,b:PlaybackCheckpoint):boolean{
  return a.track.id===b.track.id&&a.mode===b.mode&&a.positionSeconds===b.positionSeconds&&
    a.cursorId===b.cursorId&&a.queue.length===b.queue.length&&a.queue.every((track,index)=>track.id===b.queue[index].id);
}

/** Flush on backgrounding and lifecycle freeze; never take playback actions,
 * so a returning tab cannot restart playback or override an OS-driven pause. */
export function bindPlaybackCheckpointLifecycle(flush:()=>void,
    host:Pick<Window,"addEventListener"|"removeEventListener">|null=typeof window==="undefined"?null:window,
    doc:Pick<Document,"addEventListener"|"removeEventListener"|"visibilityState">|null=typeof document==="undefined"?null:document,
):()=>void{
  const visibility=()=>{if(doc?.visibilityState==="hidden")flush();};
  host?.addEventListener("pagehide",flush);
  doc?.addEventListener("visibilitychange",visibility);
  doc?.addEventListener("freeze",flush);
  return ()=>{
    host?.removeEventListener("pagehide",flush);
    doc?.removeEventListener("visibilitychange",visibility);
    doc?.removeEventListener("freeze",flush);
  };
}
