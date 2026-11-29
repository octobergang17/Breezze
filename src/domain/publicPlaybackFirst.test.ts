import assert from "node:assert/strict";
import { test } from "node:test";
import { getPlaybackOrGuest } from "../api/ytmusic.ts";

const VIDEO="dQw4w9WgXcQ";
function jsonResponse(body:unknown,status=200):Response {
  return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
}
test("normal playback chooses public embed without waiting for account-required get_song",async()=>{
  const old=globalThis.fetch;
  const calls:string[]=[];
  globalThis.fetch=async (input)=>{
    calls.push(String(input));
    return jsonResponse({mode:"embedded_video_attempt",
      status:"GUEST_PUBLIC_UNVERIFIED",
      embedUrl:"https://www.youtube.com/embed/"+VIDEO+"?enablejsapi=1",
      streamVerified:false});
  };
  try {
    const playback=await getPlaybackOrGuest(VIDEO);
    assert.deepEqual(calls,["/api/v1/playback/"+VIDEO+"?guest=1"]);
    assert.equal(playback.status,"GUEST_PUBLIC_UNVERIFIED");
    assert.equal(playback.streamVerified,false);
    assert.equal(playback.embedUrl,"https://www.youtube.com/embed/"+VIDEO+"?enablejsapi=1");
    assert.deepEqual(playback.audioOptions,[]);
  } finally {globalThis.fetch=old;}
});
test("guest API errors can fall back to public source without private credentials",async()=>{
  const old=globalThis.fetch;
  const calls:string[]=[];
  globalThis.fetch=async(input)=>{
    const uri=String(input);
    calls.push(uri);
    return uri.includes("guest=1")?jsonResponse({error:"gateway unavailable"},502):
      jsonResponse({mode:"embedded_video_attempt",status:"LOGIN_REQUIRED",
        embedUrl:"https://www.youtube.com/embed/"+VIDEO+"?enablejsapi=1",
        streamVerified:false});
  };
  try{
    const result=await getPlaybackOrGuest(VIDEO);
    assert.equal(result.status,"LOGIN_REQUIRED");
    assert.deepEqual(calls,[
      "/api/v1/playback/"+VIDEO+"?guest=1",
      "/api/v1/playback/"+VIDEO,
    ]);
  }finally{globalThis.fetch=old;}
});
test("bad track IDs are rejected without any network access",async()=>{
  const old=globalThis.fetch;
  globalThis.fetch=async()=>{throw new Error("Do not access network");};
  try{await assert.rejects(getPlaybackOrGuest("../../other"),/Invalid track/);}
  finally{globalThis.fetch=old;}
});
