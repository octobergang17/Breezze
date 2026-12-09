import {test} from "node:test";
import assert from "node:assert/strict";
import {exportJspf,exportPlaylistCsv,parseJspf,PLAYLIST_IMPORT_LIMIT} from "./playlistPortability.ts";
import {emptyLibrary,currentProfile,importPortablePlaylist,addLocalProfile,switchLocalProfile,sanitizeLibrary} from "./localLibrary.ts";
const track={id:"commons:123",title:"A, \"song\"",artist:"Artist",artwork:null};
test("JSPF round-trip preserves recording identities and order, not credentials or URLs",()=>{
  const two={...track,id:"archive:open-recording"};
  const raw=exportJspf("Mix",[track,two,{...track,id:"https://private.example/secret"}]);
  assert.deepEqual(parseJspf(raw),{name:"Mix",tracks:[track,two]});
  assert.doesNotMatch(raw,/private\.example|location|streamUrl/);
});
test("JSPF ignores unsupported, duplicate and ambiguous identities and never reads locations",()=>{
  const raw=JSON.stringify({playlist:{title:"Mix",track:[
    {identifier:["urn:breezze:track:commons:123"],title:"A",creator:"B",location:["https://private.example/secret"]},
    {identifier:["urn:breezze:track:commons:123"],title:"Duplicate",creator:"B"},
    {identifier:["urn:breezze:track:commons:456","urn:breezze:track:commons:789"],title:"Ambiguous",creator:"B"},
    {location:["https://private.example/secret"],title:"Not a recording",creator:"B"}
  ]}});
  assert.deepEqual(parseJspf(raw).tracks,[{id:"commons:123",title:"A",artist:"B",artwork:null}]);
  assert.throws(()=>parseJspf(" ".repeat(PLAYLIST_IMPORT_LIMIT+1)),/1 MiB/);
  assert.throws(()=>parseJspf(JSON.stringify({playlist:{track:Array(1001).fill({})}})),/1,000/);
});
test("CSV escapes quotes and neutralizes spreadsheet formulas",()=>{
  const output=exportPlaylistCsv([{...track,title:'=SUM(1,2)',artist:'a"b'}]);
  assert.equal(output,"recording_id,title,artist\r\n\"commons:123\",\"'=SUM(1,2)\",\"a\"\"b\"\r\n");
});
test("import is atomic, persists safely and is profile scoped",()=>{
  const initial=emptyLibrary(),one=importPortablePlaylist(initial,"Mix",[track,track]);
  assert.equal(currentProfile(one).playlists.length,1);
  assert.deepEqual(currentProfile(sanitizeLibrary(one)).playlists[0].trackIds,[track.id]);
  const second=addLocalProfile(one,"Second");
  assert.equal(currentProfile(second).playlists.length,0);
  assert.equal(currentProfile(switchLocalProfile(second,one.activeId)).playlists.length,1);
  const profile=currentProfile(initial);
  const full={...initial,profiles:[{...profile,savedTracks:Array.from({length:1000},(_,i)=>({...track,id:"commons:"+(i+10000)}))}]};
  assert.equal(importPortablePlaylist(full,"Mix",[track]),full);
});
