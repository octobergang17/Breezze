/** Resolve one active lyric at a time, including missing end timestamps. */
export function currentLyricIndex(lines:readonly {startMs?:number;endMs?:number}[],positionMs:number):number {
  if(!Number.isFinite(positionMs)||positionMs<0)return -1;
  let selected=-1;
  let latest=-Infinity;
  for(let i=0;i<lines.length;i++){
    const start=lines[i].startMs;
    if(typeof start==="number"&&Number.isFinite(start)&&start<=positionMs&&start>=latest){
      latest=start;selected=i;
    }
  }
  if(selected<0)return -1;
  const end=lines[selected].endMs;
  return typeof end==="number"&&Number.isFinite(end)&&positionMs>=end?-1:selected;
}

/** Line-level progress only: use the provider's end or the next distinct
 * start, whichever comes first. Never synthesize word-level timestamps. */
export function lyricLineProgress(lines:readonly {startMs?:number;endMs?:number}[],index:number,positionMs:number):number|null {
  if(index<0||index>=lines.length||!Number.isFinite(positionMs))return null;
  const {startMs:start,endMs:end}=lines[index];
  if(typeof start!=="number"||!Number.isFinite(start)||start<0||positionMs<start)return null;
  let boundary=typeof end==="number"&&Number.isFinite(end)&&end>start?end:Infinity;
  for(const line of lines){
    const next=line.startMs;
    if(typeof next==="number"&&Number.isFinite(next)&&next>start)boundary=Math.min(boundary,next);
  }
  if(!Number.isFinite(boundary))return null;
  return Math.max(0,Math.min(1,(positionMs-start)/(boundary-start)));
}
