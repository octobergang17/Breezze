import { test } from "node:test";
import assert from "node:assert/strict";
import { nextCandidate, restoreQueue, transportCandidates, rankAudioCandidates, audioQualityRequest, preparedAudioFresh } from "./playbackRecovery.ts";

const mp4={url:"https://media.example/audio.mp4",mimeType:"audio/mp4",bitrate:128000};
const opus={url:"https://media.example/audio.webm",mimeType:"audio/webm; codecs=opus",bitrate:160000};
const video={url:"https://media.example/video.mp4",mimeType:"video/mp4",bitrate:500000};
const supports=(kind:"audio"|"video", mime:string)=>kind==="video"||mime.includes("mp4");

test("codec-aware selection skips unsupported formats then includes verified alternatives",()=>{
  const c=transportCandidates({audioOptions:[opus,mp4],videoOptions:[video],embedUrl:"https://www.youtube.com/embed/id"},supports);
  assert.deepEqual(c.map(x=>x.mode),["audio","video","embed"]);
  assert.equal(c[0].stream?.url,mp4.url);
});
test("duplicates are removed and fallback single descriptors remain supported",()=>{
  const c=transportCandidates({audioOptions:[mp4],audio:mp4,video:video},supports);
  assert.deepEqual(c.map(x=>x.mode),["audio","video"]);
});
test("native failure tries next codec or embed only once, exhaustion is explicit",()=>{
  const c=transportCandidates({audio:mp4,embedUrl:"https://www.youtube.com/embed/x"},supports);
  const failed=new Set([0]);
  assert.equal(nextCandidate(c,failed),1);
  failed.add(1);
  assert.equal(nextCandidate(c,failed),null);
});
test("no verified playable formats means no fake audio or video candidate",()=>{
  assert.deepEqual(transportCandidates({audio:opus},supports),[]);
});
test("fallback queue uses real discovered songs if provider queue is missing",()=>{
  const a={id:"a"},b={id:"b"},c={id:"c"};
  assert.deepEqual(restoreQueue(b,[],[a,b,c]),[a,b,c]);
  assert.deepEqual(restoreQueue(a,[a,b,c],[c,a]),[a,b,c]);
  assert.deepEqual(restoreQueue(a,[b],[b,c]),[a,b,c]);
  assert.deepEqual(restoreQueue(b,[],[a,b,b,c]),[a,b,c]);
});

test("fallback starts after failed format, wraps only after later variants",()=>{
  const options=transportCandidates({
    audioOptions:[mp4,opus],
    videoOptions:[video],
    embedUrl:"https://www.youtube.com/embed/id",
  },()=>true);
  assert.equal(options.length,4);
  assert.equal(nextCandidate(options,new Set([1]),1),2);
  assert.equal(nextCandidate(options,new Set([1,2,3]),1),0);
  assert.equal(nextCandidate(options,new Set([0,1,2,3]),1),null);
  assert.equal(nextCandidate([],new Set(),0),null);
});

test("Song uses Breezze audio sources only and Video retains its YouTube player",()=>{
  const master={...mp4, url:"https://label.example/published.m4a",credit:"Composer",
    sourceUrl:"https://label.example/work",licenseUrl:"https://label.example/license"};
  const info={ publisherAudio:master,audio:mp4,video,embedUrl:"https://www.youtube.com/embed/id"};
  const songs=transportCandidates(info,supports,"audio");
  assert.deepEqual(songs.map(c=>c.mode),["audio","audio"]);
  assert.equal(songs[0].credits?.credit,"Composer");
  assert.deepEqual(transportCandidates(info,supports,"video").map(c=>c.mode),["embed"]);
  assert.deepEqual(transportCandidates(info,()=>false,"audio"),[]);
});

test("long collections queue the real neighbors of a late selection within the cap",()=>{
  const tracks=Array.from({length:140},(_,index)=>({id:String(index)}));
  for(const selected of [tracks[99],tracks[110],tracks[139]]) {
    const queue=restoreQueue(selected,tracks,[]);
    const cursor=queue.findIndex(track=>track.id===selected.id);
    assert.equal(queue.length,100);
    assert.equal(queue[cursor-1],tracks[Number(selected.id)-1]);
    assert.equal(queue[cursor+1],tracks[Number(selected.id)+1]);
  }
  const outside={id:"outside"};
  const queue=restoreQueue(outside,[],tracks);
  assert.equal(queue.length,100);
  assert.equal(queue[0],outside);
  assert.equal(queue.at(-1),tracks[98]);
});

test("same-recording mirrors keep credit, play in order and are only tried once",()=>{
  const primary={...mp4,credit:"Publisher",sourceUrl:"https://media.example/work",
    licenseUrl:"https://media.example/rights"};
  const mirror={...primary,url:"https://mirror.example/audio.mp4",credit:"Independent mirror"};
  const unsupported={...primary,...opus};
  const candidates=transportCandidates({
    publisherAudio:primary,publisherAudioOptions:[unsupported,mirror,mirror],audio:mp4,
  },supports,"audio");
  assert.deepEqual(candidates.map(x=>[x.stream?.url,x.credits?.credit]),[
    [primary.url,"Publisher"],[mirror.url,"Independent mirror"],
  ]);
  assert.notEqual(candidates[0].key,candidates[1].key);
  assert.equal(nextCandidate(candidates,new Set([0]),0),1);
  assert.equal(nextCandidate(candidates,new Set([0,1]),1),null);
});

test("audio ranking preserves credited-source priority and prefers probable codecs within each group",()=>{
  const creditedOpus={...opus,credit:"Artist",sourceUrl:"https://label.example/work",licenseUrl:"https://label.example/license"};
  const creditedMp4={...mp4,url:"https://label.example/audio.mp4",credit:"Artist",sourceUrl:"https://label.example/work",licenseUrl:"https://label.example/license"};
  const options=transportCandidates({publisherAudio:creditedOpus,publisherAudioOptions:[creditedMp4],audioOptions:[opus,mp4]},()=>true,"audio");
  const ranked=rankAudioCandidates(options,mime=>mime.includes("mp4")?"probably":"maybe");
  assert.deepEqual(ranked.map(c=>c.stream?.url),[creditedMp4.url,creditedOpus.url,mp4.url]);
  assert.deepEqual(options.map(c=>c.stream?.url),[creditedOpus.url,creditedMp4.url,mp4.url]);
  assert.equal(ranked[0].credits?.credit,"Artist");
  assert.deepEqual(rankAudioCandidates(options,()=>"maybe"),options);
  assert.equal(nextCandidate(ranked,new Set([0,1]),1),2);
  assert.equal(nextCandidate(ranked,new Set([0,1,2]),2),null);
});

test("prepared audio never outlives its bounded reuse window or known expiry",()=>{
  assert.equal(preparedAudioFresh(1000,10000),true);
  assert.equal(preparedAudioFresh(1000,16001),false);
  assert.equal(preparedAudioFresh(1000,10000,13000),false);
  assert.equal(preparedAudioFresh(1000,10000,13001),true);
  assert.equal(preparedAudioFresh(1000,999),false);
  assert.equal(preparedAudioFresh(1000,2000,NaN),false);
});

test("BitChord-derived connection ceiling prefers compatible lower bitrate without losing fallback",()=>{
  const high={...mp4,url:"https://media.example/high",bitrate:320000};
  const low={...mp4,url:"https://media.example/low",bitrate:96000};
  const best={...mp4,url:"https://media.example/best",bitrate:128000};
  const unknown={...mp4,url:"https://media.example/unknown",bitrate:0};
  const over={...mp4,url:"https://media.example/over",bitrate:160000};
  const candidates=transportCandidates({audioOptions:[high,unknown,low,over,best]},()=>true,"audio");
  assert.deepEqual(rankAudioCandidates(candidates,()=>"probably",audioQualityRequest(true)).map(c=>c.stream?.url),
    [best.url,low.url,unknown.url,over.url,high.url]);
  assert.deepEqual(rankAudioCandidates(candidates,()=>"probably",audioQualityRequest(false)),candidates);
  assert.equal(nextCandidate(rankAudioCandidates(candidates,()=>"probably",audioQualityRequest(true)),new Set([0]),0),1);
});
test("quality preference never overrides authorized credited-source precedence",()=>{
  const credited={...mp4,bitrate:320000,credit:"Artist",sourceUrl:"https://artist.example/song",licenseUrl:"https://artist.example/license"};
  const cheap={...mp4,url:"https://media.example/low",bitrate:64000};
  const candidates=transportCandidates({publisherAudio:credited,audio:cheap},()=>true,"audio");
  assert.equal(rankAudioCandidates(candidates,()=>"probably",audioQualityRequest(true))[0].credits?.credit,"Artist");
  assert.deepEqual(rankAudioCandidates(candidates,()=>"probably",{kind:"capped",maxBps:NaN}),candidates);
});

test("lossless preference ranks known compatible formats and keeps fallback while Data Saver takes precedence",()=>{
  const flac={url:"https://media.example/song.flac",mimeType:"audio/flac",bitrate:1000000};
  const unknown={...mp4,url:"https://media.example/unknown",mimeType:"audio/mp4"};
  const candidates=transportCandidates({audioOptions:[mp4,unknown,flac]},()=>true,"audio");
  assert.deepEqual(rankAudioCandidates(candidates,()=>"probably",audioQualityRequest(false,true)).map(c=>c.stream?.url),[flac.url,mp4.url,unknown.url]);
  assert.deepEqual(rankAudioCandidates(candidates,()=>"probably",audioQualityRequest(true,true)).map(c=>c.stream?.url),[mp4.url,unknown.url,flac.url]);
  assert.deepEqual(transportCandidates({audioOptions:[flac,mp4]},(_k,m)=>m!=="audio/flac","audio").map(c=>c.stream?.url),[mp4.url]);
  const publisher={...mp4,credit:"Publisher",sourceUrl:"https://media.example/work",licenseUrl:"https://media.example/rights"};
  const credited=transportCandidates({publisherAudio:publisher,audio:flac},()=>true,"audio");
  assert.equal(rankAudioCandidates(credited,()=>"probably",audioQualityRequest(false,true))[0].credits?.credit,"Publisher");
});

test("expired publisher grants cannot enter selection or later fallback",()=>{
  const source={...mp4,credit:"Publisher",sourceUrl:"https://media.example/work",licenseUrl:"https://media.example/rights"};
  const current={...source,expiresAt:2000};
  const mirror={...source,url:"https://mirror.example/audio",expiresAt:3000};
  const expired={...source,url:"https://old.example/audio",expiresAt:1000};
  const candidates=transportCandidates({publisherAudio:expired,publisherAudioOptions:[current,mirror]},()=>true,"audio",1000);
  assert.deepEqual(candidates.map(c=>c.stream?.url),[current.url,mirror.url]);
  assert.equal(nextCandidate(candidates,new Set(),-1,2000),1);
  assert.equal(nextCandidate(candidates,new Set(),-1,3000),null);
});

test("ordinary direct formats cannot enter selection with expired or malformed grants",()=>{
  const expired={...mp4,expiresAt:1000};
  const malformed={...mp4,url:"https://media.example/invalid",expiresAt:NaN};
  const valid={...mp4,expiresAt:2000};
  const candidates=transportCandidates({audioOptions:[expired,malformed,valid]},()=>true,"audio",1000);
  assert.equal(candidates.length,1);
  assert.equal(candidates[0].expiresAt,2000);
  assert.equal(nextCandidate(candidates,new Set(),-1,2000),null);
});
