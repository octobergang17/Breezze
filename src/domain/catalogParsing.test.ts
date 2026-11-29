import { test } from "node:test";
import assert from "node:assert/strict";
import { extractChartPlaylistIds, extractExploreAlbums, extractExploreTracks } from "../api/ytmusic.ts";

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
