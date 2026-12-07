import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { LyricSheet } from "../api/ytmusic";
import { currentLyricIndex, lyricFollowProgress, lyricLineProgress } from "../domain/lyricTiming";
import {wordProgress} from "../domain/richLyrics";

export function SyncedLyrics({sheet,position,canSeek,onSeek,reduceMotion}:{
  sheet:LyricSheet;position:number;canSeek:boolean;onSeek:(seconds:number)=>void;reduceMotion:boolean;
}) {
  const scroll=useRef<HTMLDivElement>(null);
  const [follow,setFollow]=useState(true);
  const [continuous,setContinuous]=useState(false);
  const [systemReduced,setSystemReduced]=useState(false);
  useEffect(()=>{
    const preference=window.matchMedia("(prefers-reduced-motion: reduce)");
    const update=()=>setSystemReduced(preference.matches);
    update();
    preference.addEventListener("change",update);
    return ()=>preference.removeEventListener("change",update);
  },[]);
  const motionDisabled=reduceMotion||systemReduced;
  const glide=continuous&&!motionDisabled;
  const active=sheet.synchronized?currentLyricIndex(sheet.lines,position*1000):-1;
  const progress=glide?lyricFollowProgress(sheet.lines,active,position*1000):0;
  function stopFollowing(){
    const box=scroll.current;
    if(box)box.scrollTo({top:box.scrollTop,behavior:"instant"});
    setFollow(false);
  }
  useEffect(()=>{
    if(!follow||active<0||!scroll.current)return;
    const box=scroll.current;
    const line=box.querySelector<HTMLElement>('[data-lyric-index="'+active+'"]');
    if(!line)return;
    const center=(element:HTMLElement)=>{
      const rect=element.getBoundingClientRect();
      return box.scrollTop+rect.top+rect.height/2-box.getBoundingClientRect().top-box.clientHeight/2;
    };
    let top=center(line);
    if(glide&&progress>0){
      const next=box.querySelector<HTMLElement>('[data-lyric-index="'+(active+1)+'"]');
      if(next)top+=(center(next)-top)*progress;
    }
    top=Math.max(0,Math.min(box.scrollHeight-box.clientHeight,top));
    box.scrollTo({top,behavior:motionDisabled||glide?"instant":"smooth"});
  },[active,follow,motionDisabled,glide,progress,sheet]);
  return <>
    {sheet.synchronized&&<div className="lyrics-follow-controls">
      <span>{follow?"Following playback":"Manual scroll"}</span>
      <button type="button" className="action" aria-pressed={follow} onClick={()=>follow?stopFollowing():setFollow(true)}>{follow?"Pause auto-scroll":"Follow playback"}</button>
      <button type="button" className="action" aria-pressed={glide} disabled={motionDisabled} onClick={()=>{setContinuous(v=>!v);setFollow(true);}}>Continuous scroll</button>
    </div>}
    <div ref={scroll} className="lyric-lines" onWheel={stopFollowing} onTouchMove={stopFollowing}
      onKeyDown={e=>{if(["ArrowUp","ArrowDown","PageUp","PageDown","Home","End"].includes(e.key))stopFollowing();}}
      tabIndex={0} aria-label="Song lyrics">
      {sheet.lines.map((line,i)=>{
        const current=i===active;
        const className="lyric-line"+(current?" current-line":"")+(line.isBackground?" background-vocal":"");
        const hasWords=Boolean(current&&line.words?.length);
        const progress=current&&!hasWords?lyricLineProgress(sheet.lines,i,position*1000):null;
        const content=hasWords?line.words!.map((word,j)=>{
          const fill=wordProgress(word,position*1000);
          return <span key={j} className="lyric-word" data-word-state={fill===0?"upcoming":fill===1?"complete":"active"} style={{"--lyric-word-progress":(fill*100)+"%"} as CSSProperties}>{word.text}</span>;
        }):<>{line.text||" "}{progress!==null&&<span className="lyric-line-progress" aria-hidden="true"><span style={{width:(progress*100)+"%"}}/></span>}</>;
        const seekable=sheet.synchronized&&canSeek&&typeof line.startMs==="number"&&Number.isFinite(line.startMs)&&line.startMs>=0;
        return seekable?<button key={i} type="button" className={className} data-lyric-index={i}
          aria-current={current?"true":undefined} onClick={()=>{onSeek(line.startMs!/1000);setFollow(true);}}>{content}</button>:
          <p key={i} className={className} data-lyric-index={i} aria-current={current?"true":undefined}>{content}</p>;
      })}
    </div>
  </>;
}
