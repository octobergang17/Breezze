import assert from "node:assert/strict";
import { test } from "node:test";
import { extractHomeCatalogCards, getProviderPlaylistDetail } from "../api/ytmusic.ts";

test("public Home shelf preserves real album, artist and playlist browse cards",()=>{
  const entries=[
    {title:"Actual Artist",browseId:"UCartist12345",resultType:"artist",
      thumbnails:[{url:"https://yt3.ggpht.com/artist.jpg"}]},
    {title:"Actual Album",browseId:"MPREb_abcd123456",resultType:"album",
      artists:[{name:"A Performer"}]},
    {title:"Actual Playlist",playlistId:"PL0123456789ABCD",type:"playlist"},
    {title:"Actual Song",videoId:"dQw4w9WgXcQ",type:"song"},
  ];
  const cards=extractHomeCatalogCards(entries);
  assert.deepEqual(cards.map(x=>x.category),["artists","albums","playlists"]);
  assert.equal(cards[0].artwork,"https://yt3.ggpht.com/artist.jpg");
  assert.equal(cards[1].subtitle,"A Performer");
  assert.ok(cards.every(x=>x.playable===false));
});
test("Home browse cards never invent catalog artwork or accept malformed ids",()=>{
  const cards=extractHomeCatalogCards([
    {title:"No URL",browseId:"MPREb_abcd123456",type:"album",
      thumbnails:[{url:"javascript:alert('x')"}]},
    {title:"Bad ID",browseId:"invalid@!",type:"artist"},
    {browseId:"UCvalid23456",type:"artist"},
  ]);
  assert.equal(cards.length,1);
  assert.equal(cards[0].artwork,null);
});
test("provider playlist API rejects unsafe IDs before making requests",async()=>{
  await assert.rejects(getProviderPlaylistDetail("../other"),/Invalid provider playlist/);
  await assert.rejects(getProviderPlaylistDetail("dQw4w9WgXcQ"),/Invalid provider playlist/);
});
