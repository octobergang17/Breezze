import { test } from "node:test";
import assert from "node:assert/strict";
import { getOpenTrackPlayback, searchOpenTracks, searchAddonTracks } from "../api/ytmusic.ts";

test("Archive catalog routes through independent ID to license-attributed in-app audio", async()=>{
  const before=globalThis.fetch;
  const calls:string[]=[];
  globalThis.fetch=async input=>{
    const url=String(input);
    calls.push(url);
    const data=url.includes("/search?")
      ? [{id:"archive:demo-recording",source:"internet_archive",title:"Live Demo",
          artist:"Original Artist",artwork:"https://archive.org/services/img/demo-recording"},
         {id:"archive:../invalid",source:"internet_archive",title:"Invalid",artist:"Artist"}]
      : {videoId:"archive:demo-recording",mode:"publisher_audio",status:"OPEN_LICENSED",
         publisherAudio:{url:"https://archive.org/download/demo-recording/live.mp3",
           mimeType:"audio/mpeg",credit:"Original Artist · Internet Archive",
           sourceUrl:"https://archive.org/details/demo-recording",
           licenseUrl:"https://creativecommons.org/licenses/by/4.0",
           sourceProvider:"internet_archive"},streamVerified:false};
    return new Response(JSON.stringify(data),{
      headers:{"content-type":"application/json"}});
  };
  try {
    const tracks=await searchOpenTracks("Live Demo");
    assert.equal(tracks.length,1);
    assert.equal(tracks[0].source,"internet_archive");
    const resolved=await getOpenTrackPlayback(tracks[0].id);
    assert.equal(resolved.publisherAudio?.sourceProvider,"internet_archive");
    assert.match(resolved.publisherAudio!.url,/^https:\/\/archive.org\/download\//);
    assert.equal(resolved.streamVerified,false);
    assert.equal(calls.length,2);
    assert.match(calls[0],/\/v1\/open-tracks\/search/);
    assert.match(calls[1],/\/v1\/open-tracks\/demo-recording$/);
  } finally {globalThis.fetch=before;}
});

test("invalid Archive path cannot cause an upstream request",async()=>{
  const before=globalThis.fetch;
  let called=false;
  globalThis.fetch=async()=>{called=true;throw Error("unexpected fetch");};
  try{
    await assert.rejects(()=>getOpenTrackPlayback("archive:../private"),/Invalid open music track/);
    assert.equal(called,false);
  } finally {globalThis.fetch=before;}
});


test("add-on catalog preserves HTTPS artwork and exact source IDs",async()=>{
  const before=globalThis.fetch;
  globalThis.fetch=async()=>new Response(JSON.stringify({page:1,pageSize:24,nextPage:null,results:[
    {id:"addon:fixture:one",source:"addon",title:"Real track",artist:"Artist",artwork:"https://media.example/cover.jpg"},
    {id:"addon:fixture:two",source:"addon",title:"Other track",artist:"Artist",artwork:"http://media.example/cover.jpg"}
  ]}),{headers:{"content-type":"application/json"}});
  try{
    const tracks=await searchAddonTracks("track");
    assert.equal(tracks.length,2);
    assert.equal(tracks[0].id,"addon:fixture:one");
    assert.equal(tracks[0].artwork,"https://media.example/cover.jpg");
    assert.equal(tracks[1].artwork,null);
  }finally{globalThis.fetch=before;}
});

test("gateway requests refuse redirects before transmitting session headers to another origin",async()=>{
  const before=globalThis.fetch;
  globalThis.fetch=async(_input,init)=>{
    assert.equal(init?.redirect,"error");assert.equal(init?.referrerPolicy,"no-referrer");
    return new Response(JSON.stringify({videoId:"archive:demo-recording",mode:"publisher_audio",publisherAudio:{url:"https://upload.wikimedia.org/audio.ogg",mimeType:"audio/ogg",credit:"Artist",sourceUrl:"https://commons.wikimedia.org/wiki/File:Example.ogg",licenseUrl:"https://creativecommons.org/licenses/by/4.0/",sourceProvider:"wikimedia_commons"}}),{headers:{"content-type":"application/json"}});
  };
  try{assert.equal((await getOpenTrackPlayback("archive:demo-recording")).publisherAudio?.sourceProvider,"wikimedia_commons");}finally{globalThis.fetch=before;}
});
