import {test} from "node:test";
import assert from "node:assert/strict";
import {parseTimedLyrics,wordProgress} from "./richLyrics.ts";

test("Convx companion timings and standard repeated rows",()=>{
  const lines=parseTimedLyrics("[offset:300]\n[00:01.00]Hello\n<Hello:1.0:1.4>\n[00:02.50][00:04.00]world");
  assert.deepEqual(lines.map(x=>x.startMs),[1000,2500,4000]);
  assert.deepEqual(lines[0].words,[{text:"Hello",startMs:1000,endMs:1400}]);
  assert.equal(lines[1].words,undefined);
});
test("rich sync uses declared ends and next timestamp boundaries without fabricating final end",()=>{
  const lines=parseTimedLyrics("[00:01.00]<00:01.00|00:01.70>Hello <00:01.80|00:02.40>world\n[00:03.00]<00:03.00>again");
  assert.equal(lines[0].text,"Hello world");
  assert.deepEqual(lines[0].words,[{text:"Hello ",startMs:1000,endMs:1700},{text:"world",startMs:1800,endMs:2400}]);
  assert.deepEqual(lines[1].words,[{text:"again",startMs:3000}]);
  const inferred=parseTimedLyrics("[00:01.00]<00:01.00>A <00:02.00>B\n[00:03.00]C");
  assert.equal(inferred[0].words?.[0].endMs,2000);
  assert.equal(inferred[0].words?.[1].endMs,3000);
});
test("vocal markers and entities survive as readable text",()=>{
  const line=parseTimedLyrics("[00:01.00]{agent:v1}{bg} Hi &#x1F3B5; &amp; you")[0];
  assert.equal(line.agent,"v1");assert.equal(line.isBackground,true);
  assert.equal(line.text,"Hi 🎵 & you");
});
test("malformed or mismatched word rows degrade to line timings",()=>{
  assert.deepEqual(parseTimedLyrics("plain text"),[]);
  assert.deepEqual(parseTimedLyrics("[00:99.00]invalid"),[]);
  for(const input of [
    "[00:01.00]Hello\n<Other:1:2>",
    "[00:01.00]Hello\n<Hello:2:1>",
    "[00:01.00]<00:00.50>Hello",
    "[00:01.00]<00:02.00>A <00:01.00>B",
  ])assert.equal(parseTimedLyrics(input)[0].words,undefined);
  assert.deepEqual(parseTimedLyrics("x".repeat(200001)),[]);
});
test("word fill follows real positions and seek reversals",()=>{
  const word={text:"Hello",startMs:1000,endMs:2000};
  assert.equal(wordProgress(word,999),0);
  assert.equal(wordProgress(word,1500),0.5);
  assert.equal(wordProgress(word,2000),1);
  assert.equal(wordProgress(word,1250),0.25);
  assert.equal(wordProgress(word,NaN),0);
});
