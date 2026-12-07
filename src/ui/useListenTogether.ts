import {useEffect,useRef,useState} from "react";
import {decodeRoomMessage,parseRoomSnapshot,roomPlaybackTarget,shareableTrack,validRoomCode,validRoomUser,type RoomSnapshot,type RoomTrack} from "../domain/listenTogether";
import type {Track} from "../api/ytmusic";
import type {SessionState} from "../domain/playbackPipeline";

type Phase="idle"|"connecting"|"waiting"|"joined";
type Pending={user_id:string;username:string};
type Target=NonNullable<ReturnType<typeof roomPlaybackTarget>>;
export const roomPreviewEnabled=import.meta.env.DEV && typeof location!=="undefined" &&
  ["127.0.0.1","localhost"].includes(location.hostname);

/** Explicitly local preview. Never connects to an upstream public service. */
export function useListenTogether(profileId:string,track:Track|null,session:SessionState,
  playbackRate:number,applyPlayback:(target:Target)=>void){
  const [phase,setPhase]=useState<Phase>("idle");
  const [snapshot,setSnapshot]=useState<RoomSnapshot|null>(null);
  const [member,setMember]=useState("");
  const [code,setCode]=useState("");
  const [error,setError]=useState("");
  const [pending,setPending]=useState<Pending[]>([]);
  const [sharing,setSharing]=useState(false);
  const [following,setFollowing]=useState(false);
  const socket=useRef<WebSocket|null>(null);
  const request=useRef<AbortController|null>(null);
  const generation=useRef(0);
  const latest=useRef({track,session,playbackRate,applyPlayback});
  latest.current={track,session,playbackRate,applyPlayback};
  const lastPublished=useRef<{id:string;playing:boolean;position:number;at:number}|null>(null);
  const lastSnapshot=useRef<RoomSnapshot|null>(null);
  const followRef=useRef(false);
  const memberRef=useRef("");
  const roomCodeRef=useRef("");
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const send=(type:string,payload?:Record<string,unknown>)=>{
    const ws=socket.current;
    if(ws?.readyState!==WebSocket.OPEN)return false;
    try{ws.send(JSON.stringify({type,...(payload?{payload}:{})}));return true;}catch{return false;}
  };
  function disconnect(){
    generation.current++;request.current?.abort();request.current=null;
    if(timer.current!==null){clearTimeout(timer.current);timer.current=null;}
    const ws=socket.current;socket.current=null;
    if(ws){try{if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify({type:"leave_room"}));ws.close();}catch{}}
    memberRef.current="";roomCodeRef.current="";lastPublished.current=null;lastSnapshot.current=null;followRef.current=false;
  }
  function clear(){
    disconnect();setPhase("idle");setMember("");setCode("");setSnapshot(null);setPending([]);
    setSharing(false);setFollowing(false);
  }
  useEffect(()=>{clear();setError("");return disconnect;},[profileId]);
  function accept(value:unknown){
    const state=parseRoomSnapshot(value,roomCodeRef.current,memberRef.current);
    if(!state)return;
    lastSnapshot.current=state;setSnapshot(state);setPhase("joined");
    if(state.host_id===memberRef.current){followRef.current=false;setFollowing(false);}
    else{
      setSharing(false);
      if(followRef.current){
        const target=roomPlaybackTarget(state);
        if(target)latest.current.applyPlayback(target);
      }
    }
  }
  async function connect(username:string,joinCode?:string){
    if(!roomPreviewEnabled)return;
    clear();setError("");
    const name=username.trim();
    if(!name||name.length>80||(joinCode!==undefined&&!validRoomCode(joinCode))){
      setError("Enter a display name and a valid six-character room code.");return;
    }
    const ticket=generation.current;
    setPhase("connecting");
    const controller=new AbortController();request.current=controller;
    timer.current=setTimeout(()=>{if(ticket===generation.current){clear();setError("Room connection timed out.");}},15000);
    try{
      let room=joinCode,token:unknown;
      if(!room){
        const response=await fetch("/listen-together/api/rooms",{method:"POST",signal:controller.signal,credentials:"omit",redirect:"error",cache:"no-store"});
        if(!response.ok)throw new Error("Allocation failed");
        const data=await response.json();room=data.room_code;token=data.creation_token;
        if(!validRoomUser(token))throw new Error("Invalid allocation");
      }
      if(!validRoomCode(room))throw new Error("Invalid room");
      if(ticket!==generation.current)return;
      roomCodeRef.current=room;setCode(room);
      const url=new URL("/listen-together/room/"+room,location.origin);
      url.protocol=location.protocol==="https:"?"wss:":"ws:";
      const ws=new WebSocket(url);socket.current=ws;
      const current=()=>ticket===generation.current&&socket.current===ws;
      ws.onopen=()=>{
        if(!current())return;
        send(joinCode?"join_room":"create_room",joinCode?{username:name}:{username:name,creation_token:token});
        if(joinCode){setPhase("waiting");if(timer.current!==null)clearTimeout(timer.current);
          timer.current=setTimeout(()=>{if(current()){clear();setError("Host approval timed out.");}},120000);}
      };
      ws.onmessage=event=>{
        if(!current())return;
        const message=decodeRoomMessage(event.data);if(!message)return;
        const {type,payload}=message;
        if(type==="room_created"||type==="join_approved"){
          if(!validRoomUser(payload.user_id)||!parseRoomSnapshot(payload.state,room, payload.user_id)){clear();setError("Invalid room response.");return;}
          if(timer.current!==null){clearTimeout(timer.current);timer.current=null;}
          memberRef.current=payload.user_id;setMember(payload.user_id);accept(payload.state);
        }else if(type==="join_request"&&lastSnapshot.current?.host_id===memberRef.current&&validRoomUser(payload.user_id)&&typeof payload.username==="string"&&payload.username.length<=80){
          const guest={user_id:payload.user_id,username:payload.username};
          setPending(items=>items.some(x=>x.user_id===guest.user_id)?items:[...items,guest].slice(0,20));
        }else if(type==="sync_state"){accept(payload);}
        else if(["sync_playback","user_joined","user_left","host_changed","user_reconnected","user_disconnected"].includes(type)&&memberRef.current){
          if(type!=="sync_playback"||payload.from_user_id!==memberRef.current)send("request_sync");
        }else if(type==="buffer_wait"&&memberRef.current&&typeof payload.track_id==="string"){
          // Readiness is sent only after actual media readiness (below).
        }else if(["join_rejected","kicked","room_closed"].includes(type)){clear();setError("The room invitation or session has ended.");}
        else if(type==="error"){setError("The room service rejected the request.");}
      };
      ws.onerror=()=>{if(current()){clear();setError("Room connection failed.");}};
      ws.onclose=()=>{if(current()){clear();setError("Room connection closed.");}};
    }catch{if(ticket===generation.current){clear();setError("Room service unavailable. Start the local preview worker.");}}
  }
  function decide(id:string,approve:boolean){
    if(lastSnapshot.current?.host_id!==memberRef.current||!validRoomUser(id))return;
    if(send(approve?"approve_join":"reject_join",{user_id:id}))setPending(items=>items.filter(x=>x.user_id!==id));
  }
  function publish(){
    if(lastSnapshot.current?.host_id!==memberRef.current)return;
    const {track,session,playbackRate}=latest.current;
    const value=shareableTrack(track,session);
    if(!value||playbackRate!==1){
      if(lastPublished.current?.playing){send("playback_action",{action:"pause",position:lastPublished.current.position});lastPublished.current.playing=false;}
      return;
    }
    const position=Math.round(Math.min(session.positionSeconds,session.durationSeconds??0)*1000);
    const playing=session.phase==="playing";
    if(lastPublished.current?.id!==value.id&&!send("playback_action",{action:"change_track",track_info:value,position}))return;
    if(send("playback_action",{action:playing?"play":"pause",position})){
      lastPublished.current={id:value.id,playing,position,at:Date.now()};send("request_sync");
    }
  }
  const host=phase==="joined"&&snapshot?.host_id===member;
  useEffect(()=>{
    if(!host||!sharing)return;
    publish();
    const interval=setInterval(publish,3000);
    return ()=>clearInterval(interval);
  },[host,sharing,track?.id,session.phase,session.requestId,playbackRate]);
  useEffect(()=>{
    if(phase!=="joined"||host||!following)return;
    const interval=setInterval(()=>send("request_sync"),3000);
    return ()=>clearInterval(interval);
  },[phase,host,following]);
  useEffect(()=>{
    if(following&&lastSnapshot.current?.current_track?.id===session.videoId&&["ready","playing","paused"].includes(session.phase))
      send("buffer_ready",{track_id:session.videoId});
  },[following,session.phase,session.videoId]);
  function toggleShare(value:boolean){
    if(!host)return;
    if(!value&&lastPublished.current?.playing)send("playback_action",{action:"pause",position:lastPublished.current.position});
    setSharing(value);lastPublished.current=null;
  }
  function toggleFollow(value:boolean){
    if(phase!=="joined"||host)return;
    followRef.current=value;setFollowing(value);
    if(value){const target=lastSnapshot.current&&roomPlaybackTarget(lastSnapshot.current);if(target)latest.current.applyPlayback(target);send("request_sync");}
  }
  return {enabled:roomPreviewEnabled,phase,snapshot,member,code,error,pending,sharing,following,host,
    connect,leave:()=>{clear();setError("");},decide,toggleShare,toggleFollow,refresh:()=>send("request_sync")};
}
