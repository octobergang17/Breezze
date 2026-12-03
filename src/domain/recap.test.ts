import { test } from "node:test";
import assert from "node:assert/strict";
import { RecapMeter, addRecapEntry, summarizeRecap } from "./recap.ts";
test("only verified forward playback counts and seeks do not",()=>{
 const m=new RecapMeter();let seconds=0,plays=0;
 const observe=(type:string,pos:number|undefined,at:number)=>{const r=m.observe("one",type,pos,at);if(r){seconds+=r.seconds;plays+=r.plays;}};
 observe("PLAYING",undefined,1000);observe("POSITION",0,1000);
 for(let i=1;i<=30;i++)observe("POSITION",i,1000+i*1000);
 observe("POSITION",90,32000);observe("PAUSED",undefined,33000);
 observe("POSITION",91,34000);
 assert.equal(seconds,30);assert.equal(plays,1);
});
test("daily rows aggregate and year isolation is preserved",()=>{
 const track={id:"abcdefghijk",title:"Example",artist:"Artist",artwork:null};
 const row={track,day:"2026-01-01",seconds:5,plays:0,firstAt:1};
 let rows=addRecapEntry([],row);rows=addRecapEntry(rows,{...row,plays:1});
 rows=addRecapEntry(rows,{...row,day:"2025-01-01"});
 const s=summarizeRecap(rows,2026);assert.equal(s.seconds,10);assert.equal(s.topTracks[0].plays,1);assert.equal(s.unique,1);assert.equal(summarizeRecap(rows,2024).seconds,0);
});
