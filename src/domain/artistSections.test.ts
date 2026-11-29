import assert from "node:assert/strict";
import { test } from "node:test";
import { getArtistDetail } from "../api/ytmusic.ts";
const artistId="UC1234567890abcd";
const videoId="dQw4w9WgXcQ";
test("artist page uses real upstream subsections rather than fabricated cards",async()=>{
  const prior=globalThis.fetch;
  globalThis.fetch=async()=>new Response(JSON.stringify({
    name:"Actual Artist",
    thumbnails:[{url:"https://i.ytimg.com/art.jpg"}],
    songs:{results:[{videoId,title:"Popular single",artists:[{name:"Actual Artist"}]}]},
    videos:{results:[{videoId:"RgKAFK5djSk",title:"Official video",artists:[{name:"Actual Artist"}]}]},
    albums:{results:[{browseId:"MPREbAlbum12345",title:"Studio Album",year:"2026",
      thumbnails:[{url:"https://i.ytimg.com/album.jpg"}]}]},
    singles:{results:[{browseId:"MPREbSingle1234",title:"New EP",type:"Single"}]},
    related:{results:[{browseId:"UCotherArtist123",title:"Related Artist",
      thumbnails:[{url:"https://i.ytimg.com/related.jpg"}]}]},
  }),{status:200,headers:{"content-type":"application/json"}});
  try{
    const result=await getArtistDetail(artistId);
    assert.equal(result.title,"Actual Artist");
    assert.equal(result.tracks[0].id,videoId);
    assert.equal(result.videos[0].title,"Official video");
    assert.deepEqual(result.albums.map(x=>x.title),["Studio Album"]);
    assert.deepEqual(result.singles.map(x=>x.title),["New EP"]);
    assert.deepEqual(result.relatedArtists.map(x=>x.title),["Related Artist"]);
    assert.equal(result.albums[0].category,"albums");
    assert.equal(result.albums[0].playable,false);
  }finally{globalThis.fetch=prior;}
});
test("missing artist subsections stay empty, never display imaginary releases",async()=>{
  const prior=globalThis.fetch;
  globalThis.fetch=async()=>new Response(JSON.stringify({
    name:"Minimal artist",
    albums:{results:[{browseId:"bad/id",title:"Unsafe album"}]},
    related:{results:[{browseId:"UCbad",title:""}]},
  }),{status:200,headers:{"content-type":"application/json"}});
  try{
    const result=await getArtistDetail(artistId);
    assert.deepEqual(result.albums,[]);
    assert.deepEqual(result.relatedArtists,[]);
    assert.deepEqual(result.videos,[]);
  }finally{globalThis.fetch=prior;}
});
