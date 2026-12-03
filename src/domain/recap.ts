import type { LibraryTrack } from "./localLibrary";

export interface RecapEntry {
  day: string;
  track: LibraryTrack;
  seconds: number;
  plays: number;
  firstAt: number;
}
export const MAX_RECAP_ROWS = 6000;
export function recapDay(at: number): string {
  const date = new Date(at);
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-");
}
export function addRecapEntry(rows: RecapEntry[], entry: RecapEntry): RecapEntry[] {
  if (!Number.isFinite(entry.seconds) || entry.seconds <= 0 || entry.seconds > 30) return rows;
  const index=rows.findIndex(row=>row.day===entry.day && row.track.id===entry.track.id);
  if(index<0) return [...rows,entry].slice(-MAX_RECAP_ROWS);
  const result=rows.slice(), old=rows[index];
  result[index]={...old,track:entry.track,seconds:old.seconds+entry.seconds,plays:old.plays+entry.plays,firstAt:Math.min(old.firstAt,entry.firstAt)};
  return result;
}
export function summarizeRecap(rows: RecapEntry[], year: number) {
  const selected=rows.filter(r=>r.day.startsWith(year+"-"));
  const tracks=new Map<string,RecapEntry>(), artists=new Map<string,number>(), days=new Map<string,number>();
  const months=Array<number>(12).fill(0);
  let seconds=0, plays=0, videoSeconds=0;
  for(const r of selected){
    seconds+=r.seconds;plays+=r.plays;
    if(r.track.recordingKind==="video")videoSeconds+=r.seconds;
    const old=tracks.get(r.track.id);
    tracks.set(r.track.id,old?{...old,seconds:old.seconds+r.seconds,plays:old.plays+r.plays,firstAt:Math.min(old.firstAt,r.firstAt)}:r);
    if(r.track.artist.trim() && r.track.artist!=="Unknown artist") artists.set(r.track.artist,(artists.get(r.track.artist)||0)+r.seconds);
    days.set(r.day,(days.get(r.day)||0)+r.seconds);
    const month=Number(r.day.slice(5,7))-1;if(month>=0&&month<12)months[month]+=r.seconds;
  }
  const topTracks=[...tracks.values()].filter(r=>r.plays>0).sort((a,b)=>b.plays-a.plays||b.seconds-a.seconds||a.track.id.localeCompare(b.track.id));
  const topArtists=[...artists].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  const busiest=[...days].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0];
  const first=selected.reduce<RecapEntry|undefined>((a,r)=>!a||r.firstAt<a.firstAt?r:a,undefined);
  return {seconds,plays,topTracks,topArtists,busiest,first,months,days:days.size,unique:tracks.size,videoSeconds};
}

/** Counts forward playback progress only while the provider reports PLAYING.
 * Seeking, stale requests, buffering and long sampling gaps do not add time.
 * Batches writes and counts a stream after 30 observed seconds. */
export class RecapMeter {
  private key="";
  private playing=false;
  private last: {position:number;at:number}|null=null;
  private heard=0;
  private pending=0;
  private counted=false;
  private firstAt=0;
  observe(key:string, type:string, position:number|undefined, at:number) {
    if(this.key!==key){this.key=key;this.playing=false;this.last=null;this.heard=0;this.pending=0;this.counted=false;this.firstAt=0;}
    if(type==="PLAYING"){this.playing=true;this.last=null;return null;}
    if(type!=="POSITION"){
      const result=this.flush();
      this.playing=false;this.last=null;
      if(type==="ENDED"){this.heard=0;this.counted=false;this.firstAt=0;}
      return result;
    }
    if(!this.playing||position===undefined||!Number.isFinite(position)||position<0)return null;
    const previous=this.last;this.last={position,at};
    if(!previous)return null;
    const wall=(at-previous.at)/1000, delta=position-previous.position;
    if(wall<=0||wall>3||delta<=0||delta>wall*1.5+0.25)return null;
    if(!this.firstAt)this.firstAt=previous.at;
    this.heard+=delta;this.pending+=delta;
    return this.pending>=5||(!this.counted&&this.heard>=30)?this.flush():null;
  }
  private flush(){
    if(this.pending<=0)return null;
    const plays=!this.counted&&this.heard>=30?1:0;
    if(plays)this.counted=true;
    const result={seconds:this.pending,plays,firstAt:this.firstAt};this.pending=0;return result;
  }
}
