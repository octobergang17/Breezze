import { test } from "node:test";
import assert from "node:assert/strict";
import { canStartPlayback, canSaveOffline, SOURCES, type OfflineGrant, type PlaybackGrant } from "./sourceCapabilities.ts";

const now=Date.UTC(2026,10,29);
test("public ytmusic discovery never implies a direct audio grant",()=>{
  const grant:PlaybackGrant={provider:"ytmusic-public",mediaId:"dQw4w9WgXcQ",
    transport:"progressive",status:"available",playbackAuthorized:true};
  const answer=canStartPlayback(SOURCES["ytmusic-public"],grant,null,now);
  assert.equal(answer.allowed,false);
});
test("error 150 makes embedded playback unavailable, even after valid login",()=>{
  const grant:PlaybackGrant={provider:"youtube-embed",mediaId:"dQw4w9WgXcQ",
    transport:"embed",status:"embed-restricted",playbackAuthorized:false};
  assert.equal(canStartPlayback(SOURCES["youtube-embed"],grant,null,now).allowed,false);
});
test("authorized embeddable video can use the YouTube player without a shared cookie",()=>{
  const grant:PlaybackGrant={provider:"youtube-embed",mediaId:"dQw4w9WgXcQ",
    transport:"embed",status:"available",playbackAuthorized:true};
  const result=canStartPlayback(SOURCES["youtube-embed"],grant,null,now);
  assert.equal(result.allowed,true);
  assert.equal(result.transport,"embed");
});
test("Spotify and Apple provider SDK placeholders fail closed until configured",()=>{
  for (const provider of ["spotify-sdk","apple-musickit"] as const) {
    const grant:PlaybackGrant={provider,mediaId:"recording:123",
      transport:"provider-sdk",status:"available",playbackAuthorized:true,userId:"alice"};
    assert.equal(canStartPlayback(SOURCES[provider],grant,"alice",now).allowed,false);
  }
});
test("a valid private user's grant must not be shared with someone else",()=>{
  const source={...SOURCES["user-media"],configured:true};
  const grant:PlaybackGrant={provider:"user-media",mediaId:"sample:123",
    transport:"hls",status:"available",playbackAuthorized:true,userId:"alice",
    expiresAtMs:now+30_000};
  assert.equal(canStartPlayback(source,grant,"alice",now).allowed,true);
  assert.equal(canStartPlayback(source,grant,"bob",now).allowed,false);
  assert.equal(canStartPlayback(source,grant,null,now).allowed,false);
  assert.equal(canStartPlayback(source,grant,"alice",now+30_001).allowed,false);
});
test("offline downloads cannot be inferred from working streaming",()=>{
  const youtube:OfflineGrant={provider:"youtube-embed",mediaId:"dQw4w9WgXcQ",
    transport:"embed",status:"available",playbackAuthorized:true,
    userId:"alice",offlineAuthorized:true,licenseId:"fake"};
  assert.equal(canSaveOffline(SOURCES["youtube-embed"],youtube,"alice",now).allowed,false);
  const source={...SOURCES["user-media"],configured:true};
  const grant:OfflineGrant={provider:"user-media",mediaId:"owned-file:123",
    transport:"hls",status:"available",playbackAuthorized:true,userId:"alice",
    offlineAuthorized:true,licenseId:"owned-license"};
  assert.equal(canSaveOffline(source,grant,"alice",now).allowed,true);
  assert.equal(canSaveOffline(source,grant,"bob",now).allowed,false);
  assert.equal(canSaveOffline(source,{...grant,offlineAuthorized:false},"alice",now).allowed,false);
});
test("malformed media ID and source substitution fail closed",()=>{
  const source={...SOURCES["user-media"],configured:true};
  const grant:PlaybackGrant={provider:"user-media",mediaId:"../private",
    transport:"progressive",status:"available",playbackAuthorized:true,userId:"alice"};
  assert.equal(canStartPlayback(source,grant,"alice",now).allowed,false);
  assert.equal(canStartPlayback(source,{...grant,mediaId:"owned:1",provider:"spotify-sdk"},"alice",now).allowed,false);
});
