import {test} from "node:test";
import assert from "node:assert/strict";
import {looksLikeMediaLink,parseMediaLink} from "./mediaLink.ts";

const id="dQw4w9WgXcQ";
test("supported share links produce exact provider identifiers without tracking or credentials",()=>{
  assert.deepEqual(parseMediaLink("https://youtu.be/"+id+"?t=1m15s&si=discard"),
    {provider:"youtube",id,startSeconds:75});
  assert.deepEqual(parseMediaLink("https://music.youtube.com/watch?v="+id),
    {provider:"youtube",id,startSeconds:0});
  assert.deepEqual(parseMediaLink("https://www.youtube.com/shorts/"+id),
    {provider:"youtube",id,startSeconds:0});
  assert.deepEqual(parseMediaLink("https://archive.org/details/sample_album"),
    {provider:"internet_archive",id:"archive:sample_album"});
  assert.deepEqual(parseMediaLink("https://soundcloud.com/artist/song?utm_source=discard"),
    {provider:"soundcloud",url:"https://soundcloud.com/artist/song"});
});
test("unknown hosts, duplicate identity, arbitrary media and unsafe URL forms are not fetched",()=>{
  for(const input of [
    "http://youtu.be/"+id,"https://youtube.com.evil.test/watch?v="+id,
    "https://user@youtube.com/watch?v="+id,"https://youtube.com/watch?v="+id+"&v="+id,
    "https://archive.org/download/sample/test.mp3","https://archive.org/details/..",
    "https://archive.org/foo/../details/sample","https://archive.org/details/item%2e",
    "https://soundcloud.com/artist/sets/list","https://example.com/a.mp4","https://youtu.be/invalid"
  ])assert.equal(parseMediaLink(input),null,input);
  assert.equal(looksLikeMediaLink("https://example.com/test"),true);
  assert.equal(looksLikeMediaLink("YouTube Music artist"),false);
});
