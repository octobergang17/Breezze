import assert from "node:assert/strict";
import { test } from "node:test";
import { requestAuthorizedOffline, resolveAuthorizedSource,
  type SourceAdapter, type ExternalTrack } from "./sourceRouting.ts";
import { SOURCES, type SourceId, type PlaybackGrant } from "./sourceCapabilities.ts";
const now=Date.UTC(2026,10,29);
const track:ExternalTrack={canonicalId:"work:hello",title:"A real song",artist:"An artist",
  sourceIds:{"ytmusic-public":"dQw4w9WgXcQ","spotify-sdk":"real-spotify-track",
    "user-media":"owned-track-1"}};
const userSource={...SOURCES["user-media"],configured:true};
const ownedGrant:PlaybackGrant={provider:"user-media",mediaId:"owned-track-1",
  transport:"hls",status:"available",playbackAuthorized:true,userId:"alice",
  expiresAtMs:now+10_000};
const adapter:SourceAdapter={
  capabilities:userSource,search:async()=>[track],requestPlayback:async()=>ownedGrant,
};
test("routes only source IDs present on this recording",async()=>{
  const adapters=new Map<SourceId,SourceAdapter>([["user-media",adapter]]);
  const ready=await resolveAuthorizedSource(track,adapters,"alice",
    ["spotify-sdk","youtube-embed","user-media"],now);
  assert.equal(ready.kind,"ready");assert.equal(ready.provider,"user-media");
});
test("a different user cannot use someone else's playback grant",async()=>{
  const route=await resolveAuthorizedSource(track,new Map([["user-media",adapter]]),"bob",["user-media"],now);
  assert.equal(route.kind,"unavailable");
});
test("unconfigured provider never causes fake playback",async()=>{
  const unconfigured:SourceAdapter={...adapter,capabilities:SOURCES["spotify-sdk"]};
  const route=await resolveAuthorizedSource(track,new Map([["spotify-sdk",unconfigured]]),
    "alice",["spotify-sdk"],now);
  assert.equal(route.kind,"unavailable");
});
test("failed provider gracefully tries next authorized provider",async()=>{
  const broken:SourceAdapter={...adapter,capabilities:{...userSource,id:"spotify-sdk"},
    requestPlayback:async()=>{throw Error("upstream token - do not print");}};
  const route=await resolveAuthorizedSource(track,
    new Map<SourceId,SourceAdapter>([["spotify-sdk",broken],["user-media",adapter]]),
    "alice",["spotify-sdk","user-media"],now);
  assert.equal(route.kind,"ready");assert.equal(route.provider,"user-media");
});
test("no offline request endpoint means no download despite streaming",async()=>{
  const result=await requestAuthorizedOffline(adapter,"owned-track-1","alice",now);
  assert.equal(result.allowed,false);
});
test("offline grant must be the exact user and license",async()=>{
  const offlineAdapter:SourceAdapter={...adapter,
    requestOffline:async()=>({...ownedGrant,offlineAuthorized:true,
      licenseId:"owned-license"})};
  assert.equal((await requestAuthorizedOffline(offlineAdapter,"owned-track-1","alice",now)).allowed,true);
  assert.equal((await requestAuthorizedOffline(offlineAdapter,"owned-track-1","bob",now)).allowed,false);
});
test("rejects playback grants for a different recording",async()=>{
  const mismatched:SourceAdapter={...adapter,requestPlayback:async()=>({...ownedGrant,mediaId:"another-track"})};
  const route=await resolveAuthorizedSource(track,new Map([["user-media",mismatched]]),"alice",["user-media"],now);
  assert.equal(route.kind,"unavailable");
});
test("rejects adapters registered under a different provider",async()=>{
  const route=await resolveAuthorizedSource(track,new Map([["spotify-sdk",adapter]]),"alice",["spotify-sdk"],now);
  assert.equal(route.kind,"unavailable");
});
test("rejects offline grants for a different recording",async()=>{
  const mismatched:SourceAdapter={...adapter,requestOffline:async()=>({...ownedGrant,mediaId:"another-track",offlineAuthorized:true,licenseId:"owned-license"})};
  assert.equal((await requestAuthorizedOffline(mismatched,"owned-track-1","alice",now)).allowed,false);
});
