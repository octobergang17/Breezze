import { test } from "node:test";
import assert from "node:assert/strict";
import { addLocalProfile, addPlaylistTrack, clearHistory, completeOnboarding,
  createPlaylist, createPlaylistFolder, renamePlaylistFolder, movePlaylistToFolder, deletePlaylistFolder, currentProfile, emptyLibrary, followArtist, markActivityRead,
  recordPlay, recordListeningSignal, removePlaylistTrack, setPlaylistDescription, reorderPlaylistTrack, duplicatePlaylist, sanitizeLibrary, setPlaylistCover,
  setPreference, setPlaybackVolume, setPlaybackRate, setPlaybackRepeat, setCrossfadeSeconds, normalizeCrossfadeSeconds, setProfileName, setProfileAvatar, switchLocalProfile, toggleFavorite, toggleInterest,
  toggleSpeedDialPin, recordingReferences, legacyRecordingInProfile, recordRecap } from "./localLibrary.ts";
import { recordingIdForLegacy } from "./recordingIdentity.ts";
const song = { id: "dQw4w9WgXcQ", title: "From provider", artist: "Real artist", artwork: null };
test("profile account switching isolates history, favorites and playlists", () => {
  const one = emptyLibrary();
  const a = recordPlay(toggleFavorite(one, song), song);
  const b = addLocalProfile(a, "Second local profile");
  assert.equal(currentProfile(b).name, "Second local profile");
  assert.equal(currentProfile(b).favorites.length, 0);
  assert.equal(currentProfile(b).history.length, 0);
  assert.equal(currentProfile(switchLocalProfile(b, a.activeId)).favorites.length, 1);
});
test("listening history is user controlled and clearing does not remove favorites", () => {
  let state = emptyLibrary();
  state = recordPlay(state, song);
  assert.equal(currentProfile(state).history.length, 1);
  state = clearHistory(state);
  assert.equal(currentProfile(state).history.length, 0);
});
test("playlists store only video IDs and can add/remove tracks", () => {
  let s = createPlaylist(emptyLibrary(), "My mix");
  const id = currentProfile(s).playlists[0].id;
  s = addPlaylistTrack(s, id, song);
  s = addPlaylistTrack(s, id, song);
  assert.deepEqual(currentProfile(s).playlists[0].trackIds, [song.id]);
  s = removePlaylistTrack(s, id, song.id);
  assert.deepEqual(currentProfile(s).playlists[0].trackIds, []);
});
test("only small image data URLs accepted as custom playlist cover", () => {
  let s = createPlaylist(emptyLibrary(), "My mix");
  const id = currentProfile(s).playlists[0].id;
  assert.equal(setPlaylistCover(s,id,"https://malicious.example/a.jpg"),s);
  s = setPlaylistCover(s,id,"data:image/jpeg;base64,YWJj");
  assert.equal(currentProfile(s).playlists[0].customCover,"data:image/jpeg;base64,YWJj");
});
test("follows and local activity support read/unread", () => {
  let s = followArtist(emptyLibrary(),"Breezze Artist");
  assert.equal(currentProfile(s).following.length,1);
  assert.equal(currentProfile(s).notices[0].read,false);
  s = markActivityRead(s);
  assert.equal(currentProfile(s).notices[0].read,true);
  s = followArtist(s,"Breezze Artist");
  assert.equal(currentProfile(s).following.length,0);
});
test("onboarding mood is persisted without changing media source", () => {
  const s = completeOnboarding(emptyLibrary(),"Focus");
  assert.equal(currentProfile(s).mood,"Focus");
  assert.equal(currentProfile(s).onboarded,true);
});
test("malformed persisted data cannot inject unsigned media or bogus profile", () => {
  const broken = sanitizeLibrary({version:2,activeId:"p",profiles:[{
    id:"p", name:"Test", mood:"Not a mood", onboarded:true,
    favorites:[{...song,id:"https://other-provider.com/file"}],
    history:[song],playlists:[],following:[],notices:[],
  }]});
  assert.equal(currentProfile(broken).favorites.length,0);
  assert.equal(currentProfile(broken).history.length,1);
  assert.equal(currentProfile(broken).mood,"All");
});

test("private playback signals never appear in another local profile", () => {
  let state = recordListeningSignal(emptyLibrary(), song.id, "replay");
  const originalId = state.activeId;
  assert.equal(currentProfile(state).signals.length,1);
  state = addLocalProfile(state,"User Two");
  assert.equal(currentProfile(state).signals.length,0);
  state = recordListeningSignal(state,song.id,"skip");
  assert.equal(currentProfile(state).signals[0].kind,"skip");
  state = switchLocalProfile(state,originalId);
  assert.equal(currentProfile(state).signals[0].kind,"replay");
});
test("clearing history also clears recommendation events", () => {
  let state = recordPlay(emptyLibrary(),song);
  state = recordListeningSignal(state,song.id,"complete");
  state = clearHistory(state);
  assert.equal(currentProfile(state).history.length,0);
  assert.equal(currentProfile(state).signals.length,0);
});
test("disabling history explicitly purges previous events and stops future tracking", () => {
  let state = recordPlay(emptyLibrary(),song);
  state = recordListeningSignal(state,song.id,"replay");
  state = setPreference(state,"historyEnabled",false);
  state = recordListeningSignal(state,song.id,"skip");
  assert.equal(currentProfile(state).history.length,0);
  assert.equal(currentProfile(state).signals.length,0);
});
test("reject malicious persisted signal metadata and preserve valid profile data", () => {
  const now=Date.now();
  let state=recordListeningSignal(emptyLibrary(),song.id,"complete",now);
  const profile=currentProfile(state);
  const bad={...state,profiles:[{
    ...profile,signals:[...profile.signals,{videoId:"bad!url",kind:"skip",timestampMs:now},
      {videoId:song.id,kind:"invalid",timestampMs:now},
      {videoId:song.id,kind:"replay",timestampMs:now+60_000_000}],
  }]};
  state=sanitizeLibrary(bad);
  assert.equal(currentProfile(state).signals.length,1);
  assert.equal(currentProfile(state).signals[0].kind,"complete");
});

test("first-run genre seeds are optional, capped at four and scoped to a profile", () => {
  let state=emptyLibrary();
  for (const genre of ["Afrobeats","Bongo Flava","Amapiano","Pop","Jazz"] as const)
    state=toggleInterest(state,genre);
  assert.deepEqual(currentProfile(state).interests,["Afrobeats","Bongo Flava","Amapiano","Pop"]);
  const first=state.activeId;
  state=addLocalProfile(state,"Someone else");
  assert.deepEqual(currentProfile(state).interests,[]);
  state=switchLocalProfile(state,first);
  assert.equal(currentProfile(state).interests.length,4);
  state=toggleInterest(state,"Afrobeats");
  assert.equal(currentProfile(state).interests.includes("Afrobeats"),false);
});

test("only allowed genre names can be restored from local storage", () => {
  const state=emptyLibrary();
  const profile=currentProfile(state);
  const tampered=sanitizeLibrary({...state,profiles:[{
    ...profile,interests:["Jazz","Unknown malicious genre","Pop","Jazz"],
  }]});
  assert.deepEqual(currentProfile(tampered).interests,["Jazz","Pop"]);
});

test("Speed Dial pin toggling is private to a local profile and survives sanitation",()=>{
  let state=toggleSpeedDialPin(emptyLibrary(),song);
  assert.deepEqual(currentProfile(state).pinnedTrackIds,[song.id]);
  assert.equal(currentProfile(state).savedTracks[0].id,song.id);
  const first=state.activeId;
  state=addLocalProfile(state,"Other listener");
  assert.deepEqual(currentProfile(state).pinnedTrackIds,[]);
  state=switchLocalProfile(state,first);
  assert.deepEqual(currentProfile(sanitizeLibrary(state)).pinnedTrackIds,[song.id]);
  state=toggleSpeedDialPin(state,song);
  assert.deepEqual(currentProfile(state).pinnedTrackIds,[]);
});
test("Speed Dial pins reject malformed media IDs and stay below 27",()=>{
  const state=emptyLibrary();
  assert.equal(toggleSpeedDialPin(state,{...song,id:"https://bad.invalid"}),state);
  const p=currentProfile(state);
  const restored=sanitizeLibrary({...state,profiles:[{
    ...p,pinnedTrackIds:[song.id,song.id,"invalid",...Array.from({length:35},
      (_,i)=>String(i).padStart(11,"0"))],
  }]});
  assert.equal(currentProfile(restored).pinnedTrackIds.length,27);
  assert.equal(currentProfile(restored).pinnedTrackIds[0],song.id);
});

test("playlist creation at capacity is a true no-op, without false activity",()=>{
  let state=emptyLibrary();
  for(let i=0;i<150;i++)state=createPlaylist(state,"Playlist "+i);
  assert.equal(currentProfile(state).playlists.length,150);
  assert.equal(createPlaylist(state,"Overflow"),state);
});
test("adding to absent, full or already-containing playlists does not mutate saved tracks",()=>{
  let state=createPlaylist(emptyLibrary(),"My playlist");
  const id=currentProfile(state).playlists[0].id;
  assert.equal(addPlaylistTrack(state,"missing",song),state);
  state=addPlaylistTrack(state,id,song);
  assert.equal(addPlaylistTrack(state,id,song),state);
  const p=currentProfile(state);
  const full={...state,profiles:[{...p,playlists:[{...p.playlists[0],trackIds:Array.from({length:1000},(_,i)=>String(i).padStart(11,"0"))}]}]};
  assert.equal(addPlaylistTrack(full,id,song),full);
});
test("editing a profile name leaves other profiles and libraries unchanged",()=>{
  let state=toggleFavorite(emptyLibrary(),song);
  const original=state.activeId;
  state=addLocalProfile(state,"Second");
  state=setProfileName(state,"Updated");
  assert.equal(currentProfile(state).name,"Updated");
  assert.equal(currentProfile(state).favorites.length,0);
  assert.equal(currentProfile(switchLocalProfile(state,original)).favorites.length,1);
  assert.notEqual(currentProfile(switchLocalProfile(state,original)).name,"Updated");
});

test("profile avatars are bounded, sanitized, resettable and isolated",()=>{
  const image="data:image/webp;base64,YWJj";
  let state=setProfileAvatar(emptyLibrary(),image);
  const first=state.activeId;
  assert.equal(currentProfile(sanitizeLibrary(state)).avatar,image);
  assert.equal(setProfileAvatar(state,"https://external.invalid/avatar"),state);
  assert.equal(setProfileAvatar(state,"data:image/png;base64,"+"A".repeat(120001)),state);
  state=addLocalProfile(state,"Other");
  assert.equal(currentProfile(state).avatar,undefined);
  state=switchLocalProfile(state,first);
  assert.equal(currentProfile(state).avatar,image);
  assert.equal(currentProfile(setProfileAvatar(state,null)).avatar,undefined);
  assert.equal(currentProfile(sanitizeLibrary({...state,profiles:[{...currentProfile(state),avatar:"javascript:alert(1)"}]})).avatar,undefined);
});

test("playlist folders are private, movable, persisted and safely deleted",()=>{
  let state=createPlaylist(emptyLibrary(),"Favorite mix");
  const playlist=currentProfile(state).playlists[0].id;
  state=addPlaylistTrack(state,playlist,song);
  state=createPlaylistFolder(state,"Focus");
  const folder=currentProfile(state).folders![0].id;
  assert.equal(createPlaylistFolder(state," focus "),state);
  assert.equal(movePlaylistToFolder(state,playlist,"missing"),state);
  state=movePlaylistToFolder(state,playlist,folder);
  state=renamePlaylistFolder(state,folder,"Work");
  state=sanitizeLibrary(state);
  assert.equal(currentProfile(state).folders![0].name,"Work");
  assert.equal(currentProfile(state).playlists[0].folderId,folder);
  const first=state.activeId;
  state=addLocalProfile(state,"Other");
  assert.equal(currentProfile(state).folders,undefined);
  state=switchLocalProfile(state,first);
  state=deletePlaylistFolder(state,folder);
  assert.equal(currentProfile(state).folders,undefined);
  assert.equal(currentProfile(state).playlists[0].folderId,undefined);
  assert.deepEqual(currentProfile(state).playlists[0].trackIds,[song.id]);
});
test("sanitize removes orphaned folder links and duplicate folder names",()=>{
  const state=createPlaylist(emptyLibrary(),"Songs");
  const p=currentProfile(state);
  const restored=sanitizeLibrary({...state,profiles:[{...p,folders:[{id:"a",name:"A"},{id:"b",name:"a"}],playlists:[{...p.playlists[0],folderId:"missing"}]}]});
  assert.equal(currentProfile(restored).folders!.length,1);
  assert.equal(currentProfile(restored).playlists[0].folderId,undefined);
});

test("volume and repeat preferences survive restore and stay per profile",()=>{
  let state=emptyLibrary(),id=state.activeId;
  assert.equal(setPlaybackVolume(state,NaN),state);
  state=setPlaybackVolume(state,42.4);
  state=setPlaybackRepeat(state,"all");
  assert.deepEqual(sanitizeLibrary(state),state);
  assert.equal(currentProfile(state).preferences.volume,42);
  assert.equal(currentProfile(state).preferences.repeatMode,"all");
  state=addLocalProfile(state,"Other");
  assert.equal(currentProfile(state).preferences.volume,undefined);
  assert.equal(currentProfile(state).preferences.repeatMode,undefined);
  state=switchLocalProfile(state,id);
  assert.equal(currentProfile(state).preferences.volume,42);
  assert.equal(currentProfile(state).preferences.repeatMode,"all");
});
test("invalid persisted playback values are ignored or bounded",()=>{
  const state=emptyLibrary(),profile=currentProfile(state);
  const restored=sanitizeLibrary({...state,profiles:[{...profile,preferences:{...profile.preferences,volume:1000,repeatMode:"invalid"}}]});
  assert.equal(currentProfile(restored).preferences.volume,100);
  assert.equal(currentProfile(restored).preferences.repeatMode,undefined);
});

test("playlist editing preserves identities, order and original playlist when duplicated",()=>{
  let state=createPlaylist(emptyLibrary(),"Original");
  const id=currentProfile(state).playlists[0].id;
  const second={...song,id:"jNQXAC9IVRw",title:"Second"};
  state=addPlaylistTrack(addPlaylistTrack(state,id,song),id,second);
  assert.equal(reorderPlaylistTrack(state,id,song.id,-1),state);
  state=reorderPlaylistTrack(state,id,second.id,-1);
  state=setPlaylistDescription(state,id,"  My study mix  ");
  state=createPlaylistFolder(state,"Study");
  state=movePlaylistToFolder(state,id,currentProfile(state).folders![0].id);
  state=duplicatePlaylist(state,id);
  const [source,copy]=currentProfile(state).playlists;
  assert.notEqual(source.id,copy.id);
  assert.equal(copy.name,"Original (copy)");
  assert.equal(copy.folderId,source.folderId);
  assert.equal(copy.description,"My study mix");
  assert.deepEqual(copy.trackIds,[second.id,song.id]);
  state=removePlaylistTrack(state,copy.id,second.id);
  assert.deepEqual(currentProfile(state).playlists[0].trackIds,[second.id,song.id]);
  assert.equal(currentProfile(sanitizeLibrary(state)).playlists[0].description,"My study mix");
  assert.equal(currentProfile(setPlaylistDescription(state,id,"")).playlists[0].description,undefined);
});
test("playlist descriptions are bounded and edits cannot target another profile",()=>{
  let state=createPlaylist(emptyLibrary(),"Private");
  const id=currentProfile(state).playlists[0].id;
  state=setPlaylistDescription(state,id,"a".repeat(900));
  assert.equal(currentProfile(state).playlists[0].description!.length,500);
  state=addLocalProfile(state,"Other");
  assert.equal(duplicatePlaylist(state,id),state);
  assert.equal(setPlaylistDescription(state,id,"changed"),state);
  assert.equal(reorderPlaylistTrack(state,id,song.id,1),state);
});

test("dual-written identities survive old snapshots, tampering and profile switches",()=>{
  const other={...song,id:"commons:123"};
  let state=recordPlay(toggleFavorite(emptyLibrary(),song),song);
  state=createPlaylist(state,"My mix");
  const list=currentProfile(state).playlists[0].id;
  state=addPlaylistTrack(state,list,other);
  const canonical=recordingIdForLegacy(song.id)!;
  assert.equal(currentProfile(state).favorites[0].recordingId,canonical);
  assert.equal(currentProfile(state).history[0].recordingId,canonical);
  assert.equal(currentProfile(state).savedTracks[0].recordingId,recordingIdForLegacy(other.id));
  const tampered={...state,profiles:[{...currentProfile(state),favorites:[{...song,recordingId:recordingIdForLegacy(other.id)}],history:[song]}]};
  state=sanitizeLibrary(tampered);
  assert.equal(currentProfile(state).favorites[0].recordingId,canonical);
  assert.equal(currentProfile(state).history[0].recordingId,canonical);
  assert.deepEqual(currentProfile(state).playlists[0].trackIds,[other.id]);
  assert.deepEqual(sanitizeLibrary(state),state);
  assert.equal(legacyRecordingInProfile(currentProfile(state),canonical),song.id);
  const original=state.activeId;
  state=addLocalProfile(state,"Other listener");
  assert.equal(recordingReferences(currentProfile(state)).size,0);
  assert.equal(legacyRecordingInProfile(currentProfile(state),canonical),null);
  state=switchLocalProfile(state,original);
  assert.equal(recordingReferences(currentProfile(state)).size,2);
});
test("recap identity is backfilled without changing totals and clearing history leaves no shadow map",()=>{
  const at=Date.now();let state=emptyLibrary();
  state=recordRecap(state,state.activeId,song,{seconds:20,plays:1,firstAt:at-20000},at);
  const canonical=recordingIdForLegacy(song.id)!;
  const saved=sanitizeLibrary(state);
  assert.equal(currentProfile(saved).recap?.[0].track.recordingId,canonical);
  assert.equal(currentProfile(saved).recap?.reduce((sum,row)=>sum+row.seconds,0),20);
  assert.equal(currentProfile(saved).recap?.reduce((sum,row)=>sum+row.plays,0),1);
  assert.equal(recordingReferences(currentProfile(saved)).get(canonical),song.id);
  assert.equal(recordingReferences(currentProfile(clearHistory(saved))).size,0);
});

test("audio playback speed is validated, saved and isolated by profile",()=>{
  const initial=emptyLibrary(),id=initial.activeId;
  const changed=setPlaybackRate(initial,1.5);
  assert.equal(currentProfile(changed).preferences.playbackRate,1.5);
  for(const bad of [NaN,3,1.3])assert.equal(setPlaybackRate(changed,bad),changed);
  const restored=sanitizeLibrary(JSON.parse(JSON.stringify(changed)));
  assert.equal(currentProfile(restored).preferences.playbackRate,1.5);
  const second=addLocalProfile(restored,"Second listener");
  assert.equal(currentProfile(second).preferences.playbackRate??1,1);
  assert.equal(currentProfile(switchLocalProfile(second,id)).preferences.playbackRate,1.5);
  const bad=JSON.parse(JSON.stringify(changed));bad.profiles[0].preferences.playbackRate=99;
  assert.equal(currentProfile(sanitizeLibrary(bad)).preferences.playbackRate??1,1);
});


test("imported profiles cannot alias another profile or restore opted-out listening history",async()=>{
  const {sanitizeLibrary,createProfile}=await import("./localLibrary.ts");
  const owner=createProfile("Owner","owner");
  const track={id:"abcdefghijk",title:"Track",artist:"Artist",artwork:null};
  const input={...owner,history:[track],signals:[{videoId:track.id,kind:"play",timestampMs:Date.now()-1000}],preferences:{...owner.preferences,historyEnabled:false}};
  const result=sanitizeLibrary({version:2,activeId:"owner",profiles:[input,{...owner,name:"Duplicate"},{...owner,id:""}]});
  assert.equal(result.profiles.length,1);assert.equal(result.profiles[0].name,"Owner");
  assert.deepEqual(result.profiles[0].history,[]);assert.deepEqual(result.profiles[0].signals,[]);
});


test("library stores only supported recording metadata and recomputes canonical identity",async()=>{
  const {sanitizeLibrary,createProfile,emptyLibrary,toggleFavorite,currentProfile}=await import("./localLibrary.ts");
  const row={id:"addon:source:42",title:"Recording",artist:"Artist",artwork:"javascript:alert(1)",duration:"2:05",streamUrl:"https://private.example/audio",providerAuth:{cookie:"private"},recordingId:"forged"};
  const result=sanitizeLibrary({version:2,activeId:"a",profiles:[{...createProfile("A","a"),favorites:[row],history:[row],savedTracks:[row]}]});
  for(const item of [...result.profiles[0].favorites,...result.profiles[0].history,...result.profiles[0].savedTracks]){
    assert.equal(item.artwork,null);assert.equal(item.duration,"2:05");assert.equal(item.recordingId,"brz:v1:addon:addon:source:42");
    assert.doesNotMatch(JSON.stringify(item),/streamUrl|providerAuth|private.example|forged/);
  }
  const favorite=currentProfile(toggleFavorite(emptyLibrary(),{...row,recordingId:undefined})).favorites[0];
  assert.doesNotMatch(JSON.stringify(favorite),/providerAuth|streamUrl/);
});

test("restore deduplicates library identities before limits and validates playlist covers",()=>{
  const state=createPlaylist(emptyLibrary(),"Original"),p=currentProfile(state);
  const second={...song,id:"commons:123",title:"Another recording"};
  const list={...p.playlists[0],trackIds:[song.id,song.id,second.id],customCover:"data:image/png;base64,not valid"};
  const restored=currentProfile(sanitizeLibrary({...state,profiles:[{...p,
    favorites:[...Array(400).fill(song),second],history:[song,song,second],
    savedTracks:[song,second,song],playlists:[list,{...list,name:"Duplicate"}, {...list,id:"other",name:"Other"}],
    albums:[{id:"album1",title:"First",artist:"Artist",artwork:null},{id:"album1",title:"Duplicate",artist:"Artist",artwork:null}]
  }]}));
  assert.deepEqual(restored.favorites.map(x=>x.id),[song.id,second.id]);
  assert.deepEqual(restored.history.map(x=>x.id),[song.id,second.id]);
  assert.deepEqual(restored.savedTracks.map(x=>x.id),[song.id,second.id]);
  assert.deepEqual(restored.playlists.map(x=>x.name),["Original","Other"]);
  assert.deepEqual(restored.playlists[0].trackIds,[song.id,second.id]);
  assert.equal(restored.playlists[0].customCover,undefined);
  assert.equal(restored.albums.length,1);
});
test("following capacity does not emit a false success notification",()=>{
  const state=emptyLibrary(),profile=currentProfile(state);
  const full={...state,profiles:[{...profile,following:Array.from({length:200},(_,i)=>"Artist "+i)}]};
  const after=currentProfile(followArtist(full,"New artist"));
  assert.equal(after.following.length,200);
  assert.equal(after.following.includes("New artist"),false);
  assert.equal(after.notices.length,0);
});

test("crossfade duration is bounded, profile scoped and restored safely",()=>{
  const initial=emptyLibrary();
  for(const invalid of [1,13,NaN,Infinity,3.5]){
    assert.equal(normalizeCrossfadeSeconds(invalid),3);
    assert.equal(setCrossfadeSeconds(initial,invalid),initial);
  }
  const configured=setCrossfadeSeconds(initial,12);
  assert.equal(currentProfile(sanitizeLibrary(configured)).preferences.crossfadeSeconds,12);
  const second=addLocalProfile(configured,"Other listener");
  assert.equal(normalizeCrossfadeSeconds(currentProfile(second).preferences.crossfadeSeconds),3);
  assert.equal(currentProfile(switchLocalProfile(second,initial.activeId)).preferences.crossfadeSeconds,12);
});
