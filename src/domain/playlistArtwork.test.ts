import { test } from "node:test";
import assert from "node:assert/strict";
import { selectPlaylistArtwork } from "./playlistArtwork.ts";

test("selects four distinct covers in playlist order, skipping missing and repeated art", () => {
  const tracks = new Map([
    ["a", { artwork: "a.jpg" }], ["b", { artwork: "a.jpg" }],
    ["c", { artwork: " " }], ["d", { artwork: "b.jpg" }],
    ["e", { artwork: "c.jpg" }], ["f", { artwork: "d.jpg" }],
    ["g", { artwork: "e.jpg" }],
  ]);
  assert.deepEqual(selectPlaylistArtwork(["missing","a","b","c","d","e","f","g"], tracks),
    ["a.jpg","b.jpg","c.jpg","d.jpg"]);
});

test("returns fewer covers when fewer are available, with no fabricated artwork", () => {
  const tracks = new Map([["a", { artwork: "a.jpg" }]]);
  assert.deepEqual(selectPlaylistArtwork(["a","a","missing"], tracks), ["a.jpg"]);
  assert.deepEqual(selectPlaylistArtwork(["missing"], tracks), []);
  assert.deepEqual(selectPlaylistArtwork([], tracks), []);
});
