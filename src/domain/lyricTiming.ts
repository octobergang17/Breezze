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

/** Optional continuous follow interpolates only between adjacent, valid lyric timestamps.
 * A silent gap, invalid timing or the last line stays at the current line. */
export function lyricFollowProgress(lines:readonly {startMs?:number;endMs?:number}[],active:number,positionMs:number):number {
  if(!Number.isInteger(active)||active<0||active+1>=lines.length||!Number.isFinite(positionMs))return 0;
  const {startMs:start,endMs:end}=lines[active];
  const next=lines[active+1].startMs;
  if(typeof start!=="number"||typeof next!=="number"||!Number.isFinite(start)||!Number.isFinite(next)||next<=start)return 0;
  if(typeof end==="number"&&Number.isFinite(end)&&end<next)return 0;
  return Math.min(1,Math.max(0,(positionMs-start)/(next-start)));
}
