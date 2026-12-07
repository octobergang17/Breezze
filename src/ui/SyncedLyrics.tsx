import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { LyricSheet } from "../api/ytmusic";
import { currentLyricIndex } from "../domain/lyricTiming";
import {wordProgress} from "../domain/richLyrics";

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
        const className="lyric-line"+(current?" current-line":"")+(line.isBackground?" background-vocal":"");
        const content=current&&line.words?.length?line.words.map((word,j)=>{
          const progress=wordProgress(word,position*1000);
          return <span key={j} className="lyric-word" data-word-state={progress===0?"upcoming":progress===1?"complete":"active"}
            style={{"--lyric-word-progress":(progress*100)+"%"} as CSSProperties}>{word.text}</span>;
        }):line.text||" ";
        const seekable=sheet.synchronized&&canSeek&&typeof line.startMs==="number";
        return seekable?<button key={i} type="button" className={className} data-lyric-index={i}
          aria-current={current?"true":undefined} onClick={()=>{onSeek(line.startMs!/1000);setFollow(true);}}>{content}</button>:
          <p key={i} className={className} data-lyric-index={i} aria-current={current?"true":undefined}>{content}</p>;
      })}
    </div>
  </>;
}
