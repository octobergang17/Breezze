import assert from "node:assert/strict";
import { test } from "node:test";
import { connectedRecordingAlternatives,inAppVideoAlternatives } from "./inAppRecovery.ts";
import type { CatalogCard } from "../api/ytmusic.ts";
const video=(id:string,title="Live performance"):CatalogCard=>({
  id,title,category:"videos",artwork:null,subtitle:"Public source",playable:true,
});
const A="dQw4w9WgXcQ",B="RgKAFK5djSk",C="jNQXAC9IVRw";
test("only real playable video candidates enter the in-app recovery rail",()=>{
  const items:CatalogCard[]=[video(A),video(B),video(B),{
    ...video(C),category:"songs"
  },video("not-a-video-id"),{
    ...video(C),playable:false
  },video(C)];
  assert.deepEqual(inAppVideoAlternatives(items,A).map(x=>x.id),[B,C]);
});
test("do not offer failed/current video again, fake metadata or oversized lists",()=>{
  assert.deepEqual(inAppVideoAlternatives([video(A)],A),[]);
  assert.deepEqual(inAppVideoAlternatives([video(B," ")],A),[]);
  assert.deepEqual(inAppVideoAlternatives([video(B),video(C)],A,1).map(x=>x.id),[B]);
  assert.deepEqual(inAppVideoAlternatives([video(B)],A,0),[]);
});

test("Song recovery excludes unrelated search results and same-title songs by other artists",()=>{
  const track={title:"Free Mind",artist:"Tems"};
  const card={...video(B,"Free Mind"),category:"songs" as const,subtitle:"Tems"};
  const wrong=[{...card,id:C,subtitle:"Other artist"},{...card,id:C,title:"What You Need"}];
  assert.deepEqual(inAppVideoAlternatives([...wrong,card],A,8,"songs",track),[card]);
});

test("connected audio recovery uses exact song evidence and preserves source-owned metadata",()=>{
  const anchor={id:A,title:"Free Mind",artist:"Tems",artwork:null,duration:"3:30",recordingKind:"song" as const};
  const row={...anchor,id:"addon:fixture:42",source:"addon" as const,duration:"3:31"};
  const bad=[
    {...row,id:"addon:fixture:43",duration:"0:30"},
    {...row,id:"addon:fixture:44",duration:undefined},
    {...row,id:"addon:fixture:45",artist:"Other artist"},
    {...row,id:"addon:fixture:46",title:"Free Mind (Live)"},
    {...row,id:"addon:fixture:47",recordingKind:"video" as const},
    {...row,id:B},
  ];
  const matches=connectedRecordingAlternatives(anchor,[...bad,row,row]);
  assert.deepEqual(matches.map(card=>card.id),[row.id]);
  assert.deepEqual(matches[0].recording,row);
  assert.deepEqual(connectedRecordingAlternatives({...anchor,duration:undefined},[row]),[]);
  assert.deepEqual(connectedRecordingAlternatives({...anchor,recordingKind:"video"},[row]),[]);
});

test("failed add-on recording offers only a matching independent configured source",()=>{
  const anchor={id:"addon:alpha:42",source:"addon" as const,title:"A Song",artist:"Artist",artwork:null,duration:"3:30",recordingKind:"song" as const};
  const candidate={...anchor,id:"addon:beta:42"};
  const rows=[anchor,{...anchor,id:"addon:alpha:43"},{...candidate,id:"addon:gamma:42",duration:"0:30"},candidate,candidate];
  assert.deepEqual(connectedRecordingAlternatives(anchor,rows).map(x=>x.id),[candidate.id]);
});
