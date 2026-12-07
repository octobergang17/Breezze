import { test } from "node:test";
import assert from "node:assert/strict";
import { archiveIdentifier, isArchiveTrackId, isCatalogTrackId } from "./providerTrackId.ts";
import { createProfile, sanitizeLibrary, toggleFavorite, validVideoId } from "./localLibrary.ts";
import { rankRecommendations } from "./recommendations.ts";

test("validates provider IDs and blocks arbitrary source paths",()=>{
  assert.equal(archiveIdentifier("archive:some-live_show.2024"),"some-live_show.2024");
  assert.equal(isCatalogTrackId("dQw4w9WgXcQ"),true);
  assert.equal(isCatalogTrackId("archive:artist-demo-live"),true);
  for(const id of ["archive:../song","archive:abc/def","archive:.hidden",
    "archive:%2e%2e","archive:","archive:a..b","https://archive.org/download/x"]){
    assert.equal(isArchiveTrackId(id),false,id);
    assert.equal(isCatalogTrackId(id),false,id);
  }
});

test("Archive ID survives favorites, library reload and recommendations",()=>{
  const library={version:2 as const,activeId:"guest",profiles:[createProfile("Guest","guest")]};
  const track={id:"archive:artist-demo-live",title:"Demo Live",artist:"Artist",artwork:null};
  assert.equal(validVideoId(track.id),true);
  const saved=toggleFavorite(library,track);
  const expected={...track,recordingId:"brz:v1:internet_archive:archive:artist-demo-live"};
  assert.deepEqual(saved.profiles[0].favorites,[expected]);
  assert.deepEqual(sanitizeLibrary(saved).profiles[0].favorites,[expected]);
  assert.equal(sanitizeLibrary(saved).profiles[0].favorites[0].id,track.id);
  assert.equal(rankRecommendations([track],[track])[0].track.id,track.id);
});
