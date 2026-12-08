import { test } from "node:test";
import assert from "node:assert/strict";
import { extractChartPlaylistIds, extractExploreAlbums, extractExploreTracks,
  getCharts, getExploreFeed } from "../api/ytmusic.ts";

const a="dQw4w9WgXcQ", b="RgKAFK5djSk", c="jNQXAC9IVRw";
const albumId="MPREb_rGl39ZNEl95";
const chartId="PL4fGSI1pDJn61unMfmrUSz68RT8IFFnks";

test("upstream Explore uses trending/items, top_songs/items and new_videos",()=>{
  const raw={
    new_releases:[{browseId:albumId,title:"New album",type:"Album",
      artists:[{name:"Artist One"}],thumbnails:[{url:"https://example.com/art.jpg"}]}],
    top_songs:{items:[{videoId:a,title:"Top song",artists:[{name:"Artist One"}]}]},
    trending:{items:[{videoId:b,title:"Trending",artists:[{name:"Artist Two"}]}]},
    new_videos:[{videoId:c,title:"New video",artists:[{name:"Artist Three"}]}],
  };
  assert.deepEqual(extractExploreTracks(raw).map(x=>x.id),[a,b,c]);
  const albums=extractExploreAlbums(raw);
  assert.equal(albums.length,1);
  assert.equal(albums[0].id,albumId);
  assert.equal(albums[0].category,"albums");
  assert.equal(albums[0].playable,false);
  assert.equal(albums[0].subtitle,"Artist One");
});

test("unavailable or malformed sections yield no fake tracks",()=>{
  assert.deepEqual(extractExploreTracks({new_releases:[{browseId:albumId,title:"Album"}]}),[]);
  assert.deepEqual(extractExploreTracks(null),[]);
  assert.deepEqual(extractExploreAlbums({new_releases:[{browseId:"../../bad",title:"Bogus"}]}),[]);
});

test("charts are playlist references, not already-playable song metadata",()=>{
  const ids=extractChartPlaylistIds({
    countries:{selected:{text:"Global"}},
    videos:[{playlistId:chartId,title:"Daily Top Music Videos"}],
    artists:[{browseId:"UCabc",title:"Artist"}],
    daily:[{playlistId:chartId,title:"Repeated chart"}],
  });
  assert.deepEqual(ids,[chartId]);
  assert.deepEqual(extractChartPlaylistIds({artists:[{browseId:"UC123"}]}),[]);
  assert.deepEqual(extractChartPlaylistIds({videos:[{playlistId:"../oops"}]}),[]);
});

test("chart integration requests public chart playlist through same ytmusicapi gateway",async()=>{
  const previous=globalThis.fetch;
  const requested:string[]=[];
  globalThis.fetch=async (input) => {
    const url=String(input);
    requested.push(url);
    const payload=url.includes("/v1/charts") ?
      {videos:[{playlistId:chartId,title:"Daily videos"}]} :
      {title:"Daily videos",tracks:[{videoId:a,title:"Top song",artists:[{name:"Artist"}]}]};
    return new Response(JSON.stringify(payload),{status:200,
      headers:{"content-type":"application/json; charset=utf-8"}});
  };
  try {
    const tracks=await getCharts();
    assert.deepEqual(tracks.map(t=>t.id),[a]);
    assert.equal(tracks[0].recordingKind,"video");
    assert.equal(requested.length,2);
    assert.match(requested[1],/\/v1\/playlist\/PL4fGSI1pDJn/);
  } finally {globalThis.fetch=previous;}
});

test("Explore integration preserves fresh albums separately from playable videos",async()=>{
  const previous=globalThis.fetch;
  globalThis.fetch=async()=>new Response(JSON.stringify({
    new_releases:[{browseId:albumId,title:"Fresh album"}],
    new_videos:[{videoId:c,title:"Music video",artists:[{name:"Artist"}]}],
  }),{headers:{"content-type":"application/json"}});
  try {
    const feed=await getExploreFeed();
    assert.equal(feed.albums[0].id,albumId);
    assert.deepEqual(feed.tracks.map(t=>t.id),[c]);
    assert.deepEqual(feed.songs,[]);
    assert.deepEqual(feed.videos.map(t=>t.id),[c]);
  } finally {globalThis.fetch=previous;}
});

test("misconfigured API that returns HTML cannot masquerade as successful discovery",async()=>{
  const previous=globalThis.fetch;
  globalThis.fetch=async()=>new Response("<html>SPA fallback</html>",{
    status:200,headers:{"content-type":"text/html"}
  });
  try {
    await assert.rejects(()=>getExploreFeed(),/Music couldn’t load/);
  } finally {globalThis.fetch=previous;}
});

test("guest video fallback uses same gateway and reports unverified status", async () => {
  const { getGuestPlayback } = await import("../api/ytmusic.ts");
  const previous=globalThis.fetch;
  const paths:string[]=[];
  globalThis.fetch=async input=>{
    paths.push(String(input));
    return new Response(JSON.stringify({
      mode:"embedded_video_attempt",status:"GUEST_PUBLIC_UNVERIFIED",
      embedUrl:"https://www.youtube.com/embed/" + a + "?enablejsapi=1",
      videoId:a,streamVerified:false,
    }),{headers:{"content-type":"application/json"}});
  };
  try {
    const result=await getGuestPlayback(a);
    assert.equal(result.mode,"embedded_video_attempt");
    assert.equal(result.status,"GUEST_PUBLIC_UNVERIFIED");
    assert.equal(result.streamVerified,false);
    assert.ok(result.embedUrl);
    assert.equal(paths.length,1);
    assert.match(paths[0],/\/v1\/playback\//);
    assert.ok(paths[0].endsWith("?guest=1"));
  } finally {globalThis.fetch=previous;}
});

test("guest playback starts without requesting account-required get_song first",async()=>{
  const { getPlaybackOrGuest } = await import("../api/ytmusic.ts");
  const previous=globalThis.fetch;
  const calls:string[]=[];
  globalThis.fetch=async input=>{
    const url=String(input);
    calls.push(url);
    if(!url.endsWith("?guest=1"))
      return new Response(JSON.stringify({error:"YouTube Music request failed"}),{
        status:502,headers:{"content-type":"application/json"}});
    return new Response(JSON.stringify({videoId:a,mode:"embedded_video_attempt",
      status:"GUEST_PUBLIC_UNVERIFIED",
      embedUrl:"https://www.youtube.com/embed/" + a + "?enablejsapi=1",
      streamVerified:false}),{headers:{"content-type":"application/json"}});
  };
  try {
    const result=await getPlaybackOrGuest(a);
    assert.equal(result.status,"GUEST_PUBLIC_UNVERIFIED");
    assert.equal(result.streamVerified,false);
    assert.equal(calls.length,0,"known YouTube video IDs need no playback HTTP call");
  }finally{globalThis.fetch=previous;}
});

test("playback descriptors must explicitly identify the requested recording",async()=>{
  const {getPlayback,getOpenTrackPlayback}=await import("../api/ytmusic.ts");
  const previous=globalThis.fetch;
  const audio={url:"https://rr1.googlevideo.com/audio",mimeType:"audio/mp4",bitrate:128000};
  const embedUrl="https://www.youtube.com/embed/"+a+"?enablejsapi=1";
  let payload:Record<string,unknown>={mode:"direct",audio,audioOptions:[audio],embedUrl};
  globalThis.fetch=async()=>new Response(JSON.stringify(payload),{headers:{"content-type":"application/json"}});
  try{
    await assert.rejects(()=>getPlayback(a),/Invalid playback response/);
    payload={...payload,videoId:b};
    await assert.rejects(()=>getPlayback(a),/Invalid playback response/);
    payload={...payload,videoId:a};
    assert.equal((await getPlayback(a)).audio?.url,audio.url);
    payload={mode:"publisher_audio",publisherAudio:{url:"https://media.example/song.mp3",mimeType:"audio/mpeg",
      credit:"Artist",sourceUrl:"https://media.example/work",licenseUrl:"https://media.example/rights"}};
    await assert.rejects(()=>getOpenTrackPlayback("archive:demo-recording"),/Invalid playback response/);
    payload={...payload,videoId:"archive:demo-recording"};
    assert.equal((await getOpenTrackPlayback("archive:demo-recording")).publisherAudio?.url,"https://media.example/song.mp3");
  }finally{globalThis.fetch=previous;}
});
