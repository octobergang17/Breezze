import {useState} from "react";
import type {useListenTogether} from "./useListenTogether";

export function ListenTogetherPanel({room,name,canShare}:{room:ReturnType<typeof useListenTogether>;name:string;canShare:boolean}){
  const [username,setUsername]=useState(name.slice(0,80));
  const [joinCode,setJoinCode]=useState("");
  return <section className="setting-group" aria-label="Listen Together">
    <h3>Listen Together</h3>
    <p>Share catalog playback state with friends, not media files or streaming credentials.</p>
    {!room.enabled?<p role="status">Local development preview only. No production room service is configured.</p>:room.phase==="idle"?<>
      <label className="setting-row"><span>Room display name</span><input value={username} maxLength={80} onChange={e=>setUsername(e.target.value)}/></label>
      <button type="button" className="action" disabled={!username.trim()} onClick={()=>void room.connect(username)}>Create listening room</button>
      <label className="setting-row"><span>Room code</span><input value={joinCode} maxLength={6} autoComplete="off" onChange={e=>setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,""))}/></label>
      <button type="button" className="action" disabled={!username.trim()||joinCode.length!==6} onClick={()=>void room.connect(username,joinCode)}>Join listening room</button>
    </>:<>
      <p role="status">{room.phase==="connecting"?"Connecting…":room.phase==="waiting"?"Waiting for host approval":room.host?"Hosting":"Joined"}{room.code?" · "+room.code:""}</p>
      <button type="button" className="action" onClick={room.leave}>Leave room</button>
      {room.phase==="joined"&&<>
        <p>Room code: <strong>{room.code}</strong></p>
        <button type="button" className="action" onClick={()=>void navigator.clipboard?.writeText(room.code).catch(()=>{})}>Copy room code</button>
        <ul aria-label="Room members">{room.snapshot?.users.map(user=><li key={user.user_id}>{user.username}{user.is_host?" (host)":""}{user.is_connected?"":" (disconnected)"}</li>)}</ul>
        {room.host?<>
          <p>Approve each guest before sharing. Only catalog audio at normal playback speed can be shared.</p>
          <button type="button" className="action" disabled={!room.sharing&&!canShare} onClick={()=>room.toggleShare(!room.sharing)}>{room.sharing?"Stop sharing playback":"Share current playback"}</button>
          {!canShare&&!room.sharing&&<p>Start a supported catalog recording before sharing.</p>}
          {room.pending.map(guest=><div key={guest.user_id}><strong>{guest.username}</strong>
            <button type="button" className="action" onClick={()=>room.decide(guest.user_id,true)}>Approve {guest.username}</button>
            <button type="button" className="action" onClick={()=>room.decide(guest.user_id,false)}>Reject {guest.username}</button></div>)}
        </>:<>
          <p>{room.snapshot?.current_track?room.snapshot.current_track.title+" — "+room.snapshot.current_track.artist:"The host has not shared a recording."}</p>
          <button type="button" className="action" onClick={()=>room.toggleFollow(!room.following)}>{room.following?"Stop following host":"Follow host playback"}</button>
          <p>Following loads the host's catalog recording into your own player at normal speed. You may need to press Play if autoplay is blocked. You can stop following at any time.</p>
        </>}
      </>}
    </>}
    {room.error&&<p role="alert">{room.error}</p>}
    <p>Room connections are session-only. Switching profiles or reloading disconnects you.</p>
  </section>;
}
