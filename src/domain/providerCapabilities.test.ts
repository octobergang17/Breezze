import assert from "node:assert/strict";
import {test} from "node:test";
import { SOURCES,decideMediaCapability,type UserMediaEntitlement,
  type PlaybackIntent } from "./providerCapabilities.ts";
const spotify:UserMediaEntitlement={
  source:"spotify",playbackAllowed:true,downloadAllowed:false,
  regionAllowed:true,accountVerified:true,termsAccepted:true,
};
const stream:PlaybackIntent={
  source:"spotify",transport:"provider-sdk",mediaKind:"audio",operation:"play",
};
test("Spotify playback is SDK-and-user-gated, not a raw audio URL",()=>{
  assert.equal(SOURCES.spotify.transports.includes("authorized-progressive"),false);
  assert.equal(decideMediaCapability(stream,spotify).code,"READY");
  assert.equal(decideMediaCapability(stream,null).code,"AUTH_REQUIRED");
  assert.equal(decideMediaCapability({...stream,transport:"authorized-progressive"},spotify).code,
    "UNSUPPORTED_TRANSPORT");
  assert.equal(decideMediaCapability({...stream,operation:"download"},spotify).code,
    "DOWNLOAD_NOT_PERMITTED");
});
test("YTMusic video embeds are not audio extraction or offline downloads",()=>{
  assert.equal(SOURCES.ytmusic.audio,false);
  assert.equal(SOURCES.ytmusic.download,false);
  const media:PlaybackIntent={source:"ytmusic",mediaKind:"video",
    transport:"official-embed",operation:"play"};
  const right:UserMediaEntitlement={source:"ytmusic",playbackAllowed:true,
    downloadAllowed:false,regionAllowed:true,accountVerified:false,termsAccepted:true};
  assert.equal(decideMediaCapability(media,right).code,"READY");
  assert.equal(decideMediaCapability({...media,mediaKind:"audio"},right).code,
    "UNSUPPORTED_MEDIA_KIND");
  assert.equal(decideMediaCapability({...media,operation:"download"},right).code,
    "DOWNLOAD_NOT_PERMITTED");
});
test("licensed/user-controlled source respects region, expiry and download permission",()=>{
  const intent:PlaybackIntent={source:"first-party-licensed",transport:"authorized-hls",
    mediaKind:"audio",operation:"download"};
  const own:UserMediaEntitlement={source:"first-party-licensed",
    playbackAllowed:true,downloadAllowed:true,regionAllowed:true,
    accountVerified:true,termsAccepted:true,expiresAt:3000};
  assert.equal(decideMediaCapability(intent,own,2000).code,"READY");
  assert.equal(decideMediaCapability(intent,{...own,regionAllowed:false},2000).code,
    "REGION_BLOCKED");
  assert.equal(decideMediaCapability(intent,{...own,expiresAt:1999},2000).code,"EXPIRED");
  assert.equal(decideMediaCapability(intent,{...own,downloadAllowed:false},2000).code,
    "DOWNLOAD_NOT_PERMITTED");
  assert.equal(decideMediaCapability(intent,{...own,playbackAllowed:false},2000).code,
    "RIGHTS_REQUIRED");
});
test("metadata alone cannot authorize downloads even when source supports them",()=>{
  const intent:PlaybackIntent={source:"user-media",transport:"device-file",
    mediaKind:"audio",operation:"download"};
  assert.equal(decideMediaCapability(intent,null).allowed,false);
});
