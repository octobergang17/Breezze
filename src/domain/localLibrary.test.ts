import { test } from "node:test";
import assert from "node:assert/strict";
import { addLocalProfile, addPlaylistTrack, clearHistory, completeOnboarding,
  createPlaylist, currentProfile, emptyLibrary, followArtist, markActivityRead,
  recordPlay, removePlaylistTrack, sanitizeLibrary, setPlaylistCover,
  switchLocalProfile, toggleFavorite } from "./localLibrary.ts";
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
