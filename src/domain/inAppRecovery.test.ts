import assert from "node:assert/strict";
import { test } from "node:test";
import { inAppVideoAlternatives } from "./inAppRecovery.ts";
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
