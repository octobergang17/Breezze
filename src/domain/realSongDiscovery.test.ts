import assert from "node:assert/strict";
import {test} from "node:test";
import {
  getSongRadio,getMoodCategories,getMoodShelves,parseMoodCategories,
} from "../api/ytmusic.ts";

const SONG="dQw4w9WgXcQ",NEXT="RgKAFK5djSk";
const PARAMS="ggMPOg1uXzVLbmZnaWI4STNs";
const responses:{
  radio:unknown; moods:unknown; shelves:unknown;
}={
  radio:{tracks:[
    {videoId:SONG,title:"Actual track",artists:[{name:"Artist"}]},
    {videoId:NEXT,title:"Suggested track",artists:[{name:"Artist"}]},
    {videoId:"not-real",title:"Fake ID"},
    {browseId:"MPREbAlbum12345",title:"Album is not playable"},
  ]},
  moods:{
    "Genres":[{title:"Dance & Electronic",params:PARAMS},
      {title:"Dangerous",params:"../sessions"}],
    "For you":[{title:"Dance duplicate",params:PARAMS}],
    "Other":"not array",
  },
  shelves:[{title:"A live provider shelf",contents:[
    {videoId:NEXT,title:"Actual track",artists:[{name:"Artist"}]},
    {browseId:"MPREb_Album1234",title:"A release",resultType:"album"},
  ]}],
};
async function withMock<T>(callback:()=>Promise<T>):Promise<T>{
  const previous=globalThis.fetch;
  const calls:string[]=[];
  globalThis.fetch=async(input:RequestInfo|URL)=>{
    const url=String(input);
    calls.push(url);
    const payload=url.includes("/v1/radio/")?responses.radio:
      url.includes("/v1/moods/")?responses.shelves:responses.moods;
    return new Response(JSON.stringify(payload),{
      status:200,headers:{"content-type":"application/json"},
    });
  };
  try{return await callback()}finally{globalThis.fetch=previous;}
}
test("provider radio yields genuine 11-character song IDs; never album browse IDs",async()=>{
  await withMock(async()=>{
    const tracks=await getSongRadio(SONG);
    assert.deepEqual(tracks.map(t=>t.id),[SONG,NEXT]);
    assert.deepEqual(tracks.map(t=>t.artist),["Artist","Artist"]);
  });
});
test("radio cannot request arbitrary browse IDs or unsafe URLs",async()=>{
  await assert.rejects(getSongRadio("MPREbAlbum123"),/Invalid radio source/);
  await assert.rejects(getSongRadio("../song-id"),/Invalid radio source/);
});
test("ytmusicapi mood categories use actual opaque provider params",async()=>{
  const categories=parseMoodCategories(responses.moods);
  assert.deepEqual(categories,[{title:"Dance & Electronic",params:PARAMS,group:"Genres"}]);
  await withMock(async()=>{
    assert.deepEqual(await getMoodCategories(),categories);
  });
});
test("mood category returns real tracks and album links, not fake media",async()=>{
  await withMock(async()=>{
    const shelves=await getMoodShelves(PARAMS);
    assert.equal(shelves.length,1);
    assert.deepEqual(shelves[0].tracks.map(t=>t.id),[NEXT]);
    assert.equal(shelves[0].cards?.length,1);
    assert.equal(shelves[0].cards?.[0].category,"albums");
    assert.equal(shelves[0].cards?.[0].playable,false);
  });
  await assert.rejects(getMoodShelves("../private"),/Invalid mood category/);
});
