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
