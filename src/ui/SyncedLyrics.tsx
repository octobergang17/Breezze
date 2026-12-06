import { useEffect, useRef, useState } from "react";
import type { LyricSheet } from "../api/ytmusic";
import { currentLyricIndex, lyricLineProgress } from "../domain/lyricTiming";

export function SyncedLyrics({sheet,position,canSeek,onSeek,reduceMotion}:{
  sheet:LyricSheet;position:number;canSeek:boolean;onSeek:(seconds:number)=>void;reduceMotion:boolean;
}) {
  const scroll=useRef<HTMLDivElement>(null);
  const [follow,setFollow]=useState(true);
  const active=sheet.synchronized?currentLyricIndex(sheet.lines,position*1000):-1;
  useEffect(()=>{
    if(!follow||active<0||!scroll.current)return;
    const box=scroll.current;
    const line=box.querySelector<HTMLElement>('[data-lyric-index="'+active+'"]');
    if(!line)return;
    const top=box.scrollTop+line.getBoundingClientRect().top-box.getBoundingClientRect().top-(box.clientHeight-line.clientHeight)/2;
    box.scrollTo({top,behavior:reduceMotion||window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
  },[active,follow,reduceMotion]);
  return <>
    {sheet.synchronized&&<div className="lyrics-follow-controls">
      <span>{follow?"Following playback":"Manual scroll"}</span>
      <button type="button" className="action" aria-pressed={follow} onClick={()=>setFollow(v=>!v)}>{follow?"Pause auto-scroll":"Follow playback"}</button>
    </div>}
    <div ref={scroll} className="lyric-lines" onWheel={()=>setFollow(false)} onTouchMove={()=>setFollow(false)}
      onKeyDown={e=>{if(["ArrowUp","ArrowDown","PageUp","PageDown","Home","End"].includes(e.key))setFollow(false);}}
      tabIndex={0} aria-label="Song lyrics">
      {sheet.lines.map((line,i)=>{
        const current=i===active;
        const className="lyric-line"+(current?" current-line":"");
        const seekable=sheet.synchronized&&canSeek&&typeof line.startMs==="number"&&Number.isFinite(line.startMs)&&line.startMs>=0;
        const progress=current?lyricLineProgress(sheet.lines,i,position*1000):null;
        const content=<>{line.text||" "}{progress!==null&&<span className="lyric-line-progress" aria-hidden="true"><span style={{width:(progress*100)+"%"}}/></span>}</>;
        return seekable?<button key={i} type="button" className={className} data-lyric-index={i}
          aria-current={current?"true":undefined} onClick={()=>{onSeek(line.startMs!/1000);setFollow(true);}}>{content}</button>:
          <p key={i} className={className} data-lyric-index={i} aria-current={current?"true":undefined}>{content}</p>;
      })}
    </div>
  </>;
}
