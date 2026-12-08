/**
 * Adapted from Convx RollingPlaybackTime.kt, GPL-3.0, revision
 * 00377fe3b6ff63dfaa8abb385c6035eb137a596f (Convx contributors).
 * Web adaptation: tabular digit slots; animate changed digits only during
 * active scrubbing. Accessible labels and reduced-motion behavior retained.
 */
import { useState } from "react";
import "./PlaybackTimebar.css";

function RollingTime({ label, rolling }: {label:string;rolling:boolean}) {
  return <span className="rolling-time" role="img" aria-label={label}>
    {Array.from(label).map((character,index) =>
      /[0-9]/.test(character)
        ? <span key={label.length-index} className="rolling-digit" aria-hidden="true">
            <span key={character} className={rolling?"rolling-digit-change":undefined}>{character}</span>
          </span>
        : <span key={"separator-"+(label.length-index)} aria-hidden="true">{character}</span>)}
  </span>;
}

type Props = {
  position:number;
  duration:number;
  elapsedLabel:string;
  endLabel:string;
  onSeek:(seconds:number)=>void;
  reduceMotion?:boolean;
  ariaLabel?:string;
};
export function PlaybackTimebar({position,duration,elapsedLabel,endLabel,onSeek,reduceMotion,ariaLabel="Playback position"}:Props) {
  const [scrubbing,setScrubbing]=useState(false);
  const rolling=scrubbing&&!reduceMotion;
  const max=Number.isFinite(duration)&&duration>0?duration:1;
  const value=Number.isFinite(position)?Math.min(max,Math.max(0,position)):0;
  return <div className="timebar">
    <RollingTime label={elapsedLabel} rolling={rolling}/>
    <input type="range" aria-label={ariaLabel} aria-valuetext={elapsedLabel+" of "+endLabel} min={0} max={max}
      value={value} disabled={!Number.isFinite(duration)||duration<=0}
      onPointerDown={()=>setScrubbing(true)}
      onPointerUp={()=>setScrubbing(false)}
      onPointerCancel={()=>setScrubbing(false)}
      onLostPointerCapture={()=>setScrubbing(false)}
      onKeyDown={event=>{if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End","PageUp","PageDown"].includes(event.key))setScrubbing(true);}}
      onKeyUp={()=>setScrubbing(false)} onBlur={()=>setScrubbing(false)}
      onChange={event=>onSeek(Number(event.target.value))}/>
    <RollingTime label={endLabel} rolling={rolling}/>
  </div>;
}
