import { useState } from "react";
import { summarizeRecap, type RecapEntry } from "../domain/recap";
import type { LibraryTrack } from "../domain/localLibrary";
import "./Recap.css";

export function Recap({rows,enabled,onPlay,onSave,onClose}:{rows:RecapEntry[];enabled:boolean;onPlay:(track:LibraryTrack)=>void;onSave:(year:number,tracks:LibraryTrack[])=>boolean;onClose:()=>void}){
  const current=new Date().getFullYear();
  const years=[...new Set([current,...rows.map(r=>Number(r.day.slice(0,4)))])].sort((a,b)=>b-a);
  const [year,setYear]=useState(current),[step,setStep]=useState(0),[message,setMessage]=useState("");
  const s=summarizeRecap(rows,year), minutes=Math.floor(s.seconds/60);
  const top=s.topTracks[0], artist=s.topArtists[0];
  const stories=[
    {title:"Your year in sound",value:String(year),detail:"Every moment, every replay. This is your Breezze Recap."},
    {title:"Where it began",value:s.first?.track.title||"No recorded track",detail:s.first?.track.artist||"",track:s.first?.track},
    {title:"Time well spent",value:minutes.toLocaleString(),detail:"Minutes of observed playback"},
    {title:"Your favorites",value:top?.track.title||"Keep listening",detail:top?top.plays+" qualifying plays · "+top.track.artist:"A track needs 30 seconds of observed playback to rank.",track:top?.track,list:s.topTracks.slice(0,5).map(r=>r.track.title+" — "+r.plays+" plays")},
    {title:"Your top artists",value:artist?.[0]||"Keep listening",detail:"Ranked by measured listening time",list:s.topArtists.slice(0,5).map(([name,seconds])=>name+" — "+Math.floor(seconds/60)+" min")},
    {title:"Your listening journey",value:String(s.unique),detail:"Distinct tracks heard across "+s.days+" days",list:s.months.map((v,i)=>new Date(year,i,1).toLocaleString(undefined,{month:"short"})+" · "+Math.floor(v/60)+" min")},
    {title:"Your biggest listening day",value:s.busiest?.[0]||"Not yet recorded",detail:s.busiest?Math.floor(s.busiest[1]/60)+" minutes of playback":""},
    {title:"Your year at a glance",value:minutes.toLocaleString()+" min",detail:s.plays+" qualifying plays · "+s.unique+" tracks · "+s.days+" days",list:[top?"Top song: "+top.track.title:"",artist?"Top artist: "+artist[0]:""].filter(Boolean)}
  ];
  const story=stories[step]||stories[0];
  const share=async()=>{
    const text="Breezze Recap "+year+" — "+story.title+": "+story.value+" · "+story.detail;
    try{if(navigator.share)await navigator.share({text});else if(navigator.clipboard){await navigator.clipboard.writeText(text);setMessage("Copied your story.");}else setMessage("Sharing is unavailable on this device.");}
    catch{setMessage("Story was not shared.");}
  };
  return <section className="bz-recap" aria-label="Breezze Recap">
    <header className="bz-recap-head"><img src="/brand/breezze-logo-white.svg" alt="Breezze"/><label>Year <select value={year} onChange={e=>{setYear(Number(e.target.value));setStep(0);setMessage("");}}>{years.map(y=><option key={y}>{y}</option>)}</select></label><button type="button" onClick={onClose}>Close</button></header>
    {!enabled||!s.seconds?<div className="bz-recap-story"><h2>{enabled?"Your story starts here":"Listening history is off"}</h2><p>{enabled?"Play music in Breezze to build your personal Recap. Earlier listening time was not recorded.":"Enable listening history in your profile settings to start recording future activity."}</p></div>:<>
      <nav className="bz-recap-progress" aria-label="Recap stories">{stories.map((item,i)=><button type="button" key={item.title} aria-label={item.title} aria-current={step===i?"step":undefined} onClick={()=>{setStep(i);setMessage("");}}/>)}</nav>
      <article key={step+"-"+year} className="bz-recap-story" data-step={step} aria-live="polite">
        <p className="bz-recap-kicker">RECAP / {step+1} OF {stories.length}</p><h2>{story.title}</h2>
        {story.track?.artwork&&<img className="bz-recap-art" src={story.track.artwork} alt=""/>}
        <strong className="bz-recap-value">{story.value}</strong><p>{story.detail}</p>
        {story.list&&<ol className="bz-recap-list">{story.list.map((line,i)=><li key={i}>{line}</li>)}</ol>}
        {story.track&&<button type="button" onClick={()=>onPlay(story.track!)}>Play track</button>}
      </article>
      <div className="bz-recap-actions"><button type="button" disabled={step===0} onClick={()=>{setStep(i=>i-1);setMessage("");}}>Previous</button><button type="button" onClick={()=>void share()}>Share story</button><button type="button" onClick={()=>{setStep(i=>(i+1)%stories.length);setMessage("");}}>{step===stories.length-1?"Replay":"Next"}</button></div>
      {s.topTracks.length>0&&<button type="button" onClick={()=>setMessage(onSave(year,s.topTracks.slice(0,100).map(r=>r.track))?"Saved your Recap playlist.":"Your playlist limit has been reached.")}>Save top songs playlist</button>}
      <p role="status">{message}</p><small>Based on playback measured since Recap tracking began on this profile. Long gaps and skipped portions are excluded. {rows.length>=6000?"Storage limit reached; older records may be missing.":""}</small>
    </>}
  </section>;
}
