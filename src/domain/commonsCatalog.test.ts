import assert from "node:assert/strict";
import {test} from "node:test";
import {resolveCommonsTrack,searchCommonsTracks,searchCommonsDownloads,resolveCommonsDownload} from "../api/commons.ts";

const file=(license:string,artist="Original Artist")=>({title:"File:Original song.ogg",imageinfo:[{
  url:"https://upload.wikimedia.org/example/song.ogg",mime:"audio/ogg",size:100000,
  extmetadata:{LicenseUrl:{value:license},Artist:{value:artist}}
}]});
const cc0="https://creativecommons.org/publicdomain/zero/1.0/";
const by="https://creativecommons.org/licenses/by/4.0/";
const answer=(pages:object)=>new Response(JSON.stringify({query:{pages}}));

test("CC BY search survives CC0 outage and playback retains attribution and license",async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async input=>{
    const url=new URL(String(input));
    if(url.searchParams.get("pageids")==="12")return answer({12:file(by)});
    if(url.searchParams.get("gsrsearch")?.includes("Q6938433"))return new Response("",{status:503});
    return answer({12:file(by),13:file(by,""),14:file("https://creativecommons.org/licenses/by-nc/4.0/")});
  };
  try{
    const tracks=await searchCommonsTracks("Original");
    assert.deepEqual(tracks.map(t=>t.id),["commons:12"]);
    const resolved=await resolveCommonsTrack("commons:12");
    assert.equal(resolved.publisherAudio.licenseUrl,by);
    assert.match(resolved.publisherAudio.credit,/Original Artist/);
    assert.equal(resolved.publisherAudio.sourceProvider,"wikimedia_commons");
  }finally{globalThis.fetch=original;}
});

test("deduplicates repeated recording IDs and rechecks rights on playback",async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async input=>{
    const url=new URL(String(input));
    if(url.searchParams.has("pageids"))return answer({12:file("https://example.org/restricted")});
    return answer({12:file(cc0)});
  };
  try{
    assert.deepEqual((await searchCommonsTracks("Song")).map(t=>t.id),["commons:12"]);
    await assert.rejects(resolveCommonsTrack("commons:12"),/unavailable/);
  }finally{globalThis.fetch=original;}
});

test("Commons malformed rows cannot erase an otherwise valid result set",async()=>{
  const {searchCommonsTracks}=await import("../api/commons.ts");
  const before=globalThis.fetch;
  globalThis.fetch=async(_input,init)=>{
    assert.equal(init?.redirect,"error");
    return new Response(JSON.stringify({query:{pages:{1:{title:42,imageinfo:[{}]},2:{title:"File:Recording.ogg",imageinfo:[{mime:"audio/ogg",mediatype:"AUDIO",url:"https://upload.wikimedia.org/test.ogg",size:123456,extmetadata:{LicenseUrl:{value:"https://creativecommons.org/licenses/by/4.0/"},Artist:{value:"QA"}}}]}}}}),{headers:{"content-type":"application/json"}});
  };
  try{assert.deepEqual((await searchCommonsTracks("Recording")).map(x=>x.id),["commons:2"]);}finally{globalThis.fetch=before;}
});


test("offline Commons search accepts only CC0 and rechecks exact identity and rights before download",async()=>{
  const before=globalThis.fetch;
  let selectedLicense=cc0;
  globalThis.fetch=async(input,init)=>{
    const url=new URL(String(input));
    assert.equal(init?.credentials,"omit");
    if(url.searchParams.has("pageids"))return answer({12:file(selectedLicense),99:file(cc0)});
    assert.match(url.searchParams.get("gsrsearch")||"",/Q6938433/);
    return answer({12:file(cc0),13:file(by)});
  };
  try{
    assert.deepEqual((await searchCommonsDownloads("Song")).map(row=>row.id),["commons:12"]);
    assert.equal((await resolveCommonsDownload("commons:12")).licenseUrl,cc0);
    selectedLicense=by;
    await assert.rejects(resolveCommonsDownload("commons:12"),/no longer available/);
    await assert.rejects(resolveCommonsDownload("commons:13"),/no longer available/);
  }finally{globalThis.fetch=before;}
});
