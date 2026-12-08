import {test} from "node:test";
import assert from "node:assert/strict";
import {compareRecordingEvidence,normalizeIsrc,recordingMatchCandidates} from "./recordingMatching.ts";
const a={id:"abcdefghijk",title:"A Song",artist:"Artist",durationMs:180000,isrc:"USABC2400001",kind:"song" as const};
const b={...a,id:"archive:recording",isrc:"US-ABC-24-00001",durationMs:179000};
test("ISRC and metadata evidence is a candidate, not an authorized source link",()=>{
  assert.equal(normalizeIsrc(b.isrc),a.isrc);
  assert.deepEqual(compareRecordingEvidence(a,b),{kind:"candidate",basis:"isrc",durationDifferenceMs:1000,source:{provider:"internet_archive",sourceId:b.id}});
  assert.equal(compareRecordingEvidence(a,a).kind,"same-source");
  assert.equal(compareRecordingEvidence(a,{...b,isrc:undefined}).kind,"candidate");
});
test("version differences, artist changes, conflicting IDs and missing duration reject matches",()=>{
  for(const change of [{title:"A Song (Live)"},{title:"A Song - Remix"},{title:"A Song (Remastered)"},{artist:"Someone else"},{isrc:"USABC2400002"},{isrc:"bad"},{durationMs:undefined},{durationMs:190000},{kind:"video" as const},{id:"lmnopqrstuv"},{id:"local:080ea655-4bb5-45cd-895c-94bc378c8b56"},{id:"https://example.org/track"}]){
    assert.equal(compareRecordingEvidence(a,{...b,...change}).kind,"none",JSON.stringify(change));
  }
});
test("metadata normalization retains qualifiers and ranks bounded unique candidates",()=>{
  const c={...b,id:"commons:42",isrc:undefined,durationMs:180000,title:"  A   SONG "};
  const candidates=recordingMatchCandidates(a,[c,b,b]);
  assert.equal(candidates.length,2);
  assert.equal(candidates[0].basis,"isrc");
  assert.equal(candidates[1].basis,"metadata");
  assert.equal(recordingMatchCandidates(a,Array.from({length:50},(_,i)=>({...b,id:"commons:"+(i+1)}))).length,20);
});

test("separate configured add-on namespaces can match but same-source editions cannot",()=>{
  const anchor={...a,id:"addon:alpha:42"};
  const candidate={...b,id:"addon:beta:42"};
  assert.equal(compareRecordingEvidence(anchor,candidate).kind,"candidate");
  assert.equal(compareRecordingEvidence(anchor,{...candidate,id:"addon:alpha:43"}).kind,"none");
  assert.equal(compareRecordingEvidence(anchor,{...candidate,id:anchor.id}).kind,"same-source");
  assert.equal(compareRecordingEvidence(anchor,{...candidate,durationMs:30000}).kind,"none");
});
