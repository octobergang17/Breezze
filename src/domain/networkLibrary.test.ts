import {test} from "node:test";
import assert from "node:assert/strict";
import {scanNetworkLibrary,networkTrackId} from "./networkLibrary.ts";
import type {NetworkEntry} from "./networkStorage.ts";

const row=(path:string,directory=false):NetworkEntry=>({path,name:path.split("/").at(-1)!,directory,size:null});
test("scans folders once, selects audio and same-folder artwork without fetching media",async()=>{
  const calls:string[]=[];
  const adapter={async list(folder:string){
    calls.push(folder);
    return folder===""?[row("Albums",true),row("Albums",true),row("cover.jpg"),row("A - Root.mp3")]:
      [row("Albums/Artist - Song.flac"),row("Albums/Artist - Song.flac"),row("Albums/cover.jpg"),
       row("Albums/Artist - Song.png"),row("Albums/02 - Other.wav"),row("Albums/notes.txt"),row("outside.mp3")];
  }};
  const result=await scanNetworkLibrary("source_1",adapter);
  assert.deepEqual(calls,["","Albums"]);
  assert.equal(result.truncated,false);
  assert.equal(result.tracks.length,3);
  assert.equal(result.tracks[1].title,"Song");
  assert.equal(result.tracks[1].artist,"Artist");
  assert.equal(result.tracks[1].artworkPath,"Albums/Artist - Song.png");
  assert.equal(result.tracks[2].artist,null);
  assert.equal(result.tracks[2].artworkPath,"Albums/cover.jpg");
  assert.equal(result.tracks[0].artworkPath,"cover.jpg");
});
test("invalid paths and source ids never create network media identities",async()=>{
  assert.throws(()=>networkTrackId("user@host","test.mp3"));
  assert.throws(()=>networkTrackId("source","../test.mp3"));
  assert.equal(networkTrackId("source","Björk/A #1.mp3"),"breezze-network://source/Bj%C3%B6rk/A%20%231.mp3");
  const result=await scanNetworkLibrary("source",{async list(){return [row("../evil.mp3"),row("a/b.mp3"),row("ok.mp3")];}});
  assert.deepEqual(result.tracks.map(t=>t.path),["ok.mp3"]);
});
test("folder, entry and track limits bound traversal",async()=>{
  const adapter={async list(){return [row("A",true),row("B",true),row("1.mp3"),row("2.mp3")];}};
  const result=await scanNetworkLibrary("source",adapter,undefined,{maxFolders:1,maxTracks:1});
  assert.equal(result.truncated,true);
  assert.equal(result.foldersScanned,1);
  assert.equal(result.tracks.length,1);
  assert.equal((await scanNetworkLibrary("source",adapter,undefined,{maxEntries:1})).truncated,true);
});
test("cancellation prevents stale scan results",async()=>{
  const controller=new AbortController();
  await assert.rejects(scanNetworkLibrary("source",{async list(){controller.abort();return [row("1.mp3")];}},controller.signal),{name:"AbortError"});
});

test("scanner and playback transport agree on supported file extensions",async()=>{
  const result=await scanNetworkLibrary("source",{async list(){return [row("mp3"),row("song.wma"),row("jpg"),row("song.MP3"),row("song.oga"),row("cover.jpg")];}});
  assert.deepEqual(result.tracks.map(track=>track.path),["song.MP3","song.oga"]);
  assert.ok(result.tracks.every(track=>track.artworkPath==="cover.jpg"));
});
