import {test} from "node:test";
import assert from "node:assert/strict";
import {assessRecordingMatch,durationSeconds,normalizeISRC,findRecordingCandidates,type RecordingMatchInput} from "./recordingMatching.ts";
const song:RecordingMatchInput={id:"abcdefghijk",title:"A Song",artist:"An Artist",duration:"3:30",recordingKind:"song"};
const other=(changes:Partial<RecordingMatchInput>={}):RecordingMatchInput=>({...song,id:"archive:one",...changes});
test("validates ISRC formatting and duration ranges",()=>{
  assert.equal(normalizeISRC("us-abc-24-12345"),"USABC2412345");
  assert.equal(normalizeISRC("USABC2412345"),"USABC2412345");
  for(const id of ["USABC24","US-ABC-24-1234","U-SABC2412345",null])assert.equal(normalizeISRC(id),null);
  assert.equal(durationSeconds("3:30"),210);
  assert.equal(durationSeconds("1:02:03"),3723);
  for(const d of ["3:60","0:00","-3:30","25:00:00","3:2","3:30.1",undefined])assert.equal(durationSeconds(d),null);
});
test("identical source keys are not confused with cross-provider identity",()=>{
  assert.equal(assessRecordingMatch(song,song).evidence,"same-source");
  assert.equal(assessRecordingMatch(song,other({id:"lmnopqrstuv"})).reason,"different-keys-in-same-provider");
  assert.equal(assessRecordingMatch(song,other({id:"https://example.org/audio"})).reason,"invalid-source");
  assert.equal(assessRecordingMatch(song,other({id:"local:080ea655-4bb5-45cd-895c-94bc378c8b56"})).reason,"profile-scoped-local-source");
});
test("matching ISRC is evidence, never verified equivalence",()=>{
  const a={...song,isrc:"USABC2412345"};
  assert.equal(assessRecordingMatch(a,other({isrc:"us-abc-24-12345",duration:"3:32"})).evidence,"isrc-candidate");
  assert.equal(assessRecordingMatch(a,other({isrc:"USABC2412346"})).reason,"conflicting-isrc");
  assert.equal(assessRecordingMatch(a,other({isrc:"not-an-isrc"})).reason,"invalid-isrc");
  assert.equal(assessRecordingMatch(a,other()).evidence,"metadata-candidate");
});
test("rejects recording version, artist, duration and media kind conflicts",()=>{
  for(const title of ["A Song (Live)","A Song (Remix)","A Song - Cover","A Song (Remastered)","Another Song"])
    assert.equal(assessRecordingMatch(song,other({title})).evidence,"rejected",title);
  for(const changes of [{artist:"Someone Else"},{artist:"Unknown artist"},{duration:"3:33"},{duration:undefined},
    {recordingKind:"video" as const},{recordingKind:"episode" as const},{recordingKind:undefined}])
    assert.equal(assessRecordingMatch(song,other(changes)).evidence,"rejected");
  assert.equal(assessRecordingMatch(song,other({title:"  A SONG  ",artist:"an artist",duration:"3:29"})).evidence,"metadata-candidate");
});
test("ranking is deterministic and never returns same-source, rejected or duplicated candidates",()=>{
  const anchor={...song,isrc:"USABC2412345"};
  const results=findRecordingCandidates(anchor,[song,other(),other({isrc:anchor.isrc}),
    other({id:"commons:2",duration:"3:29",isrc:anchor.isrc}),other({id:"commons:3",duration:"3:33"})]);
  assert.deepEqual(results.map(r=>[r.source.sourceId,r.assessment.evidence]),
    [["archive:one","isrc-candidate"],["commons:2","isrc-candidate"]]);
});
test("candidate work is bounded to 500 entries",()=>{
  assert.deepEqual(findRecordingCandidates(song,[...Array.from({length:500},()=>song),other()]),[]);
});
