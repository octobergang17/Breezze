import assert from "node:assert/strict";
import { test } from "node:test";
import { autoMixOrder, makeHomeMixes, quickPickTracks, speedDialTracks, uniqueHomeTracks,
  type HomeTrack } from "./homeCuration.ts";
const a: HomeTrack = {id:"dQw4w9WgXcQ",title:"One",artist:"Artist A",artwork:"https://example.test/a.jpg"};
const b: HomeTrack = {id:"RgKAFK5djSk",title:"Two",artist:"Artist B",artwork:null};
const c: HomeTrack = {id:"jNQXAC9IVRw",title:"Three",artist:"Artist C",artwork:null};
const d: HomeTrack = {id:"aqz-KE-bpKQ",title:"Four",artist:"Artist D",artwork:null};
test("Speed Dial is from local user history, favorites and pinned IDs, not a public account",()=>{
  assert.deepEqual(speedDialTracks([],[],[],[]),[]);
  assert.deepEqual(speedDialTracks([b.id],[b],[a,c],[c]).map(t=>t.id),[b.id,a.id,c.id]);
  assert.deepEqual(speedDialTracks(["leaked-other-user"],[],[a],[]).map(t=>t.id),[a.id]);
});
test("dedup rejects malformed video IDs and keeps original provider metadata",()=>{
  assert.deepEqual(uniqueHomeTracks([a,a,{...b,id:"bad!"},b]).map(t=>t.id),[a.id,b.id]);
});
test("Quick Picks are genuine candidates and cold-start remains useful",()=>{
  assert.deepEqual(quickPickTracks([b,a],[],[],[],[]).map(t=>t.id),[b.id,a.id]);
  assert.equal(quickPickTracks([a,b],[],[b],[],[])[0].id,b.id);
});
test("Generated mixes are never fake populated playlists",()=>{
  assert.deepEqual(makeHomeMixes({
    favorites:[],history:[],personalDiscovery:[],fresh:[],publicDiscovery:[],
    signals:[],following:[],
  }),[]);
  const mixes=makeHomeMixes({
    favorites:[a],history:[b],personalDiscovery:[c,d],fresh:[d],
    publicDiscovery:[c],signals:[],following:[],
  });
  assert.deepEqual(mixes.map(m=>m.id),["supermix","discover","fresh","likes","replay"]);
  assert.deepEqual(mixes.find(m=>m.id==="discover")?.tracks.map(t=>t.id),[c.id,d.id]);
  assert.ok(mixes.every(m=>m.tracks.every(t=>[a.id,b.id,c.id,d.id].includes(t.id))));
});
test("no previous user leaks into mixes when new profile is empty",()=>{
  const fresh=makeHomeMixes({favorites:[],history:[],personalDiscovery:[],
    fresh:[c],publicDiscovery:[d],signals:[],following:[]});
  assert.deepEqual(fresh.map(m=>m.id),["discover","fresh"]);
  assert.ok(fresh.every(m=>m.tracks.every(t=>t.id!==a.id)));
});

test("AutoMix keeps track metadata, separates artists and accepts open-catalog pins",()=>{
  const archive = {...b,id:"archive:artist-open",artist:a.artist};
  assert.deepEqual(autoMixOrder([a,archive,c,a]),[a,c,archive]);
  assert.deepEqual(speedDialTracks([archive.id],[archive],[],[]),[archive]);
  assert.deepEqual(autoMixOrder([archive]),[archive]);
});

test("corrupt imported metadata cannot crash Home or AutoMix",()=>{
  const invalid=[null,{...a,title:42},{...b,artist:null},c] as unknown as HomeTrack[];
  assert.deepEqual(uniqueHomeTracks(invalid),[c]);
  assert.deepEqual(autoMixOrder(invalid),[c]);
  assert.deepEqual(uniqueHomeTracks([a,b],NaN),[]);
});


test("AutoMix does not exhaust scarce artists before repeated artists",()=>{
  const repeated=[c,{...c,id:"commons:42"},{...c,id:"commons:43",artist:"  ARTIST   C "}];
  const order=autoMixOrder([a,b,...repeated.slice(0,2)]);
  assert.deepEqual(order.map(t=>t.id),[a.id,c.id,b.id,"commons:42"]);
  const longer=autoMixOrder([a,b,...repeated]);
  assert.equal(longer[0].id,a.id);
  assert.equal(new Set(longer.map(t=>t.id)).size,5);
  assert.equal(longer.filter((t,i)=>i>0&&t.artist.trim().toLowerCase().replace(/\s+/g," ")===longer[i-1].artist.trim().toLowerCase().replace(/\s+/g," ")).length,1);
});

test("Discover Mix excludes known recordings beyond the familiar shelf and tolerates corrupt rows",()=>{
  const favorites=Array.from({length:101},(_,i)=>({...a,id:"commons:"+(i+1)}));
  const known=favorites[100];
  const discovery=[null,known,b] as unknown as HomeTrack[];
  const mixes=makeHomeMixes({favorites,history:[],personalDiscovery:discovery,fresh:[],publicDiscovery:[c],
    signals:[],following:[]});
  assert.deepEqual(mixes.find(m=>m.id==="discover")?.tracks.map(t=>t.id),[b.id,c.id]);
});
