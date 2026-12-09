import { test } from "node:test";
import assert from "node:assert/strict";
import { RecapMeter, addRecapEntry, summarizeRecap } from "./recap.ts";
test("only verified forward playback counts and seeks do not", () => {
  const m = new RecapMeter();
  let seconds = 0,
    plays = 0;
  const observe = (type: string, pos: number | undefined, at: number) => {
    const r = m.observe("one", type, pos, at);
    if (r) {
      seconds += r.seconds;
      plays += r.plays;
    }
  };
  observe("PLAYING", undefined, 1000);
  observe("POSITION", 0, 1000);
  for (let i = 1; i <= 30; i++) observe("POSITION", i, 1000 + i * 1000);
  observe("POSITION", 90, 32000);
  observe("PAUSED", undefined, 33000);
  observe("POSITION", 91, 34000);
  assert.equal(seconds, 30);
  assert.equal(plays, 1);
});
test("daily rows aggregate and year isolation is preserved", () => {
  const track = {
    id: "abcdefghijk",
    title: "Example",
    artist: "Artist",
    artwork: null,
  };
  const row = { track, day: "2026-01-01", seconds: 5, plays: 0, firstAt: 1 };
  let rows = addRecapEntry([], row);
  rows = addRecapEntry(rows, { ...row, plays: 1 });
  rows = addRecapEntry(rows, { ...row, day: "2025-01-01" });
  const s = summarizeRecap(rows, 2026);
  assert.equal(s.seconds, 10);
  assert.equal(s.topTracks[0].plays, 1);
  assert.equal(s.unique, 1);
  assert.equal(summarizeRecap(rows, 2024).seconds, 0);
});

import { recapDay, sanitizeRecapRows } from "./recap.ts";
import { buildRecapStories } from "./recapStories.ts";
import { recapMetadata } from "./recapMetadata.ts";
import {
  createProfile,
  currentProfile,
  recordRecap,
  sanitizeLibrary,
  saveRecapPlaylist,
  setPreference,
  clearHistory,
  type LocalLibrary,
} from "./localLibrary.ts";
const year = new Date().getFullYear() - 1;
const at = new Date(year, 4, 1, 12).getTime();
const track = {
  id: "abcdefghijk",
  title: "Recorded song",
  artist: "Primary",
  artwork: null,
  album: { id: "album-one", title: "Recorded album", trackCount: 10 },
  genres: ["Jazz"],
  releaseYear: 1994,
  artists: [
    { id: "primary", name: "Primary" },
    { id: "guest", name: "Guest" },
  ],
};
const entry = {
  track,
  day: recapDay(at),
  seconds: 60,
  plays: 2,
  firstAt: at,
  lastAt: at + 60000,
};
function library(): LocalLibrary {
  return {
    version: 2,
    activeId: "one",
    profiles: [createProfile("One", "one"), createProfile("Two", "two")],
  };
}

test("recap clocks wall time at 2x and does not inflate a stream from seeks", () => {
  const meter = new RecapMeter();
  let seconds = 0,
    plays = 0;
  meter.observe("one", "PLAYING", undefined, at);
  meter.observe("one", "POSITION", 0, at, 2);
  for (let i = 1; i <= 30; i++) {
    const sample = meter.observe("one", "POSITION", i * 2, at + i * 1000, 2);
    seconds += sample?.seconds || 0;
    plays += sample?.plays || 0;
  }
  assert.equal(seconds, 30);
  assert.equal(plays, 1);
  meter.observe("one", "SEEKING", undefined, at + 31000);
  assert.equal(meter.observe("one", "POSITION", 61, at + 31500), null);
});
test("pause, duplicate PLAYING, retry, repeat and long background gaps", () => {
  const meter = new RecapMeter();
  let count = 0;
  const observe = (type: string, pos: number | undefined, time: number) => {
    const r = meter.observe("one", type, pos, at + time * 1000);
    count += r?.plays || 0;
    return r;
  };
  observe("PLAYING", undefined, 0);
  observe("POSITION", 0, 0);
  for (let i = 1; i <= 15; i++) {
    observe("PLAYING", undefined, i);
    observe("POSITION", i, i);
  }
  observe("BUFFERING", undefined, 16);
  assert.equal(observe("POSITION", 99, 20), null);
  observe("PLAYING", undefined, 21);
  observe("POSITION", 15, 21);
  for (let i = 1; i <= 15; i++) observe("POSITION", 15 + i, 21 + i);
  assert.equal(count, 1);
  assert.equal(observe("POSITION", 1000, 1000), null);
  observe("ENDED", undefined, 1001);
  observe("PLAYING", undefined, 1002);
  observe("POSITION", 0, 1002);
  for (let i = 1; i <= 30; i++) observe("POSITION", i, 1002 + i);
  assert.equal(count, 2);
});
test("switching a listen key discards all previous user and song counters", () => {
  const m = new RecapMeter();
  m.observe("one", "PLAYING", undefined, at);
  m.observe("one", "POSITION", 0, at);
  for (let i = 1; i < 30; i++) m.observe("one", "POSITION", i, at + i * 1000);
  assert.equal(m.observe("two", "POSITION", 30, at + 30000), null);
  m.observe("two", "PLAYING", undefined, at + 31000);
  m.observe("two", "POSITION", 30, at + 31000);
  assert.equal(m.observe("two", "POSITION", 31, at + 32000)?.plays, 0);
});
test("all categories keep real metadata, artist credit conserves time, podcasts stay separate", () => {
  const s = summarizeRecap(
    [
      entry,
      {
        ...entry,
        track: {
          ...track,
          id: "bcdefghijkl",
          recordingKind: "episode",
          podcast: { id: "show", title: "Podcast" },
        },
      },
      {
        ...entry,
        seconds: 30,
        plays: 1,
        playlist: { id: "list", name: "Playlist" },
        mode: "video",
      },
    ],
    year,
  );
  assert.equal(s.seconds, 150);
  assert.equal(s.podcastSeconds, 60);
  assert.equal(s.videoSeconds, 30);
  assert.equal(s.topTracks.length, 1);
  assert.equal(s.topTracks[0].plays, 3);
  assert.equal(
    s.receipts.artists.reduce((a, r) => a + r.seconds, 0),
    90,
  );
  assert.equal(s.receipts.artists[0].seconds, 63);
  assert.equal(s.receipts.albums[0].title, "Recorded album");
  assert.equal(s.receipts.genres[0].title, "Jazz");
  assert.equal(s.receipts.playlists[0].plays, 1);
  assert.equal(s.receipts.podcasts[0].seconds, 60);
  assert.equal(s.receipts.songs[0].months[4], 90);
  assert.equal(s.eras[0][0], 1990);
});
test("source metadata cannot invent a genre or release year from a song name", () => {
  assert.deepEqual(
    recapMetadata({
      title: "Jazz 1995",
      genres: [null],
      year: "nope",
      album: { name: "Missing ID" },
    }),
    {},
  );
  assert.equal(
    recapMetadata({ genres: [" Jazz ", "Jazz"], year: "1994" }).releaseYear,
    1994,
  );
});
test("playlist and playback mode contexts aggregate independently", () => {
  const a = {
    ...entry,
    seconds: 5,
    plays: 0,
    playlist: { id: "a", name: "A" },
  };
  let rows = addRecapEntry([], a);
  rows = addRecapEntry(rows, { ...a, playlist: { id: "b", name: "B" } });
  rows = addRecapEntry(rows, { ...a, mode: "video" });
  assert.equal(rows.length, 3);
  assert.equal(summarizeRecap(rows, year).seconds, 15);
});
test("midnight samples split at year boundary without transferring the whole interval", () => {
  const midnight = new Date(year, 0, 1).getTime();
  const l = recordRecap(
    library(),
    "one",
    track,
    { seconds: 2, plays: 1, firstAt: midnight - 30000, from: midnight - 1000 },
    midnight + 1000,
  );
  assert.equal(summarizeRecap(currentProfile(l).recap!, year - 1).seconds, 1);
  assert.equal(summarizeRecap(currentProfile(l).recap!, year).seconds, 1);
  assert.equal(summarizeRecap(currentProfile(l).recap!, year).plays, 1);
});
test("recording, reload, privacy opt-out and clear history remain profile isolated", () => {
  let l = library();
  assert.equal(
    recordRecap(l, "two", track, { seconds: 5, plays: 0, firstAt: at }, at),
    l,
  );
  l = recordRecap(
    l,
    "one",
    track,
    { seconds: 5, plays: 1, firstAt: at },
    at + 5000,
    { playlist: { id: "a", name: "A" } },
  );
  const roundtrip = sanitizeLibrary(JSON.parse(JSON.stringify(l)));
  assert.equal(
    currentProfile(roundtrip).recap![0].track.album!.title,
    "Recorded album",
  );
  assert.equal(currentProfile(roundtrip).recap![0].playlist!.name, "A");
  assert.equal(roundtrip.profiles[1].recap!.length, 0);
  assert.equal(currentProfile(clearHistory(l)).recap!.length, 0);
  l = setPreference(l, "historyEnabled", false);
  l = recordRecap(
    l,
    "one",
    track,
    { seconds: 5, plays: 1, firstAt: at },
    at + 5000,
  );
  assert.equal(currentProfile(l).recap!.length, 0);
});
test("recap restore rejects malformed, future and unsafe metadata", () => {
  const safe = sanitizeRecapRows([
    { ...entry, track: { ...track, artwork: "javascript:alert(1)" } },
  ]);
  assert.equal(safe[0].track.artwork, null);
  for (const bad of [
    { ...entry, day: `${year}-02-31` },
    { ...entry, seconds: Infinity },
    { ...entry, firstAt: Date.now() + 5000 },
    { ...entry, plays: -1 },
    { ...entry, track: { ...track, id: "../../secrets" } },
  ])
    assert.equal(sanitizeRecapRows([bad]).length, 0);
});
test("saving the annual playlist is idempotent and refreshes the ranked order", () => {
  const other = { ...track, id: "bcdefghijkl", title: "Second" };
  let l = saveRecapPlaylist(library(), year, [track, other]);
  l = saveRecapPlaylist(l, year, [other, track]);
  assert.equal(currentProfile(l).playlists.length, 1);
  assert.deepEqual(currentProfile(l).playlists[0].trackIds, [
    other.id,
    track.id,
  ]);
});
test("stories reveal only supported facts; past-year comparison requires prior listening", () => {
  const s = summarizeRecap([entry], year);
  const stories = buildRecapStories(s);
  for (const id of [
    "intro",
    "first",
    "minutes",
    "songs",
    "journey-0",
    "artists",
    "artist-0",
    "sprint",
    "albums",
    "genres",
    "identity",
    "place",
    "era",
    "months",
    "archive",
    "summary",
  ])
    assert.ok(
      stories.some((r) => r.id === id),
      id,
    );
  assert.equal(
    stories.some((r) => r.id === "time-machine"),
    false,
  );
  assert.ok(
    buildRecapStories(s, { ...s, year: year - 1 }).some(
      (r) => r.id === "time-machine",
    ),
  );
  const missing = buildRecapStories(
    summarizeRecap(
      [
        {
          ...entry,
          track: {
            id: track.id,
            title: "Song",
            artist: "Artist",
            artwork: null,
          },
        },
      ],
      year,
    ),
  );
  assert.equal(
    missing.some((r) =>
      ["genres", "albums", "place", "era", "quiz"].includes(r.id),
    ),
    false,
  );
});


test("Recap metadata ignores non-scalar years and deduplicates genre capitalization",()=>{
  assert.deepEqual(recapMetadata({genres:["Jazz","jazz"," JAZZ "],year:{toString:"invalid"}}),{genres:["Jazz"]});
  assert.equal(recapMetadata({year:["1994"]}).releaseYear,undefined);
});
test("Recap daily counters remain reloadable at upper bounds and top track last listen updates",()=>{
  const older={...entry,seconds:86399,plays:2880};
  const updated=addRecapEntry([older],{...entry,seconds:2,plays:1});
  assert.equal(updated[0].seconds,86400);assert.equal(updated[0].plays,2880);
  assert.equal(sanitizeRecapRows(updated).length,1);
  const later={...entry,day:recapDay(at+86400000),firstAt:at+86400000,lastAt:at+86460000};
  const s=summarizeRecap([entry,later],year);assert.equal(s.topTracks[0].lastAt,later.lastAt);
});


test("no qualifying song plays means zero repeat share, including podcast-only listening",()=>{
  for(const rows of [[],[{...entry,seconds:5,plays:0}],
    [{...entry,track:{...track,recordingKind:"episode" as const}}]]){
    const summary=summarizeRecap(rows,year);
    assert.equal(summary.repeatShare,0);
    assert.equal(summary.topTracks.length,0);
    assert.notEqual(summary.identity.name,"The Repeat Romantic");
  }
  assert.equal(summarizeRecap([entry],year).repeatShare,0.5);
});

test("qualifying play at exactly midnight is retained in the preceding year's final interval",()=>{
  const midnight=new Date(year,0,1).getTime();
  const state=recordRecap(library(),"one",track,{
    seconds:1,plays:1,firstAt:midnight-30000,from:midnight-1000,
  },midnight);
  const rows=currentProfile(state).recap!;
  assert.equal(summarizeRecap(rows,year-1).seconds,1);
  assert.equal(summarizeRecap(rows,year-1).plays,1);
  assert.equal(summarizeRecap(rows,year).plays,0);
});
