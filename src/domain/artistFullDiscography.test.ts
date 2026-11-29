import assert from "node:assert/strict";
import {test} from "node:test";
import {getArtistDetail,getArtistMore} from "../api/ytmusic.ts";

const ID="UCartist12345678";
const WATCH_ID="dQw4w9WgXcQ";
const PATH="VLPLMpM3Z0118S42R1npOhcjoakLIv1aqnS1";
async function withArtistFixture<T>(fn:()=>Promise<T>) {
  const prev=globalThis.fetch;
  globalThis.fetch=async(input:RequestInfo|URL)=>{
    const url=String(input);
    const data=url.includes("/v1/artist-releases/")
      ?url.includes("kind=albums")||url.includes("kind=singles")
        ?{kind:"albums",results:[{browseId:"MPREbActualAlbum123",title:"Actual Album",
          thumbnails:[{url:"https://i.ytimg.com/actual.jpg"}]}]}
        :{kind:"songs",results:[{videoId:WATCH_ID,title:"Full song from upstream",
          artists:[{name:"Actual Artist"}]},
          {browseId:"MPREbDoNotPlay123",title:"Album ID is not a song"}]}
      :{
        name:"Actual Artist",songs:{browseId:PATH,results:[
          {videoId:WATCH_ID,title:"Short top list",artist:"Actual Artist"}]},
        videos:{browseId:"VLPLMpM3Z0118S5xuNckw1HUcj1D021AnMEB",results:[]},
        albums:{browseId:ID,params:"6gPTAUNwc0JDbndLYlFBQV",results:[]},
        singles:{browseId:ID,params:"6gPTAUNwc0JDbndLYlFBQV",results:[]},
      };
    return new Response(JSON.stringify(data),{
      status:200,headers:{"content-type":"application/json"},
    });
  };
  try{return await fn()}finally{globalThis.fetch=prev;}
}
test("artist exposes See All only for actual provider browse pointers",async()=>{
  await withArtistFixture(async()=>{
    const artist=await getArtistDetail(ID);
    assert.deepEqual(artist.availableMore,["songs","videos","albums","singles"]);
    assert.equal(artist.tracks[0].id,WATCH_ID);
  });
});
test("full artist songs are provider video IDs, never fake album IDs",async()=>{
  await withArtistFixture(async()=>{
    const result=await getArtistMore(ID,"songs");
    assert.equal(result.kind,"songs");
    assert.deepEqual(result.tracks.map(x=>x.id),[WATCH_ID]);
    assert.equal(result.cards.length,0);
    const albums=await getArtistMore(ID,"albums");
    assert.equal(albums.tracks.length,0);
    assert.equal(albums.cards[0].title,"Actual Album");
    assert.equal(albums.cards[0].playable,false);
  });
});
test("unsafe artist and release type are rejected before any request",async()=>{
  await assert.rejects(getArtistMore("../private","songs"),/Invalid artist/);
  await assert.rejects(getArtistMore(ID,"made-up" as never),/Invalid artist release type/);
});
