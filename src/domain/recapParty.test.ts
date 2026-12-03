import { test } from "node:test";
import assert from "node:assert/strict";
import {
  comparePartyCards,
  makePartyCard,
  parsePartyCard,
  partyAwards,
} from "./recapParty.ts";
import { summarizeRecap } from "./recap.ts";
const summary = summarizeRecap(
  [
    {
      day: "2025-01-01",
      seconds: 180,
      plays: 1,
      firstAt: 1735732800000,
      track: {
        id: "abcdefghijk",
        title: "Song",
        artist: "Artist",
        artwork: null,
      },
    },
  ],
  2025,
);
test("party cards include only the explicitly shared summary and reject wrong year or expiry", () => {
  const own = makePartyCard(summary, "Metro", 1000000);
  const raw = JSON.stringify({
    ...own,
    accountId: "private",
    url: "https://untrusted.invalid",
    recap: "private history",
  });
  const result = parsePartyCard(raw, 2025, 1000000);
  assert.deepEqual(result, own);
  assert.equal(JSON.stringify(result).includes("private"), false);
  assert.throws(() => parsePartyCard(raw, 2026, 1000000));
  assert.throws(() => parsePartyCard(raw, 2025, 1000000 + 86400001));
  assert.throws(() => parsePartyCard("x".repeat(24001), 2025));
  assert.throws(() =>
    parsePartyCard(
      JSON.stringify({
        ...own,
        songs: [{ id: "../secret", title: "x", artist: "x" }],
      }),
      2025,
      1000000,
    ),
  );
});
test("same taste scores 100, disjoint taste scores zero, duplicates cannot inflate score", () => {
  const own = makePartyCard(summary, "One");
  assert.equal(comparePartyCards(own, own).score, 100);
  const other = {
    ...own,
    name: "Two",
    songs: [{ id: "bcdefghijkl", title: "Another", artist: "Another" }],
    artists: ["Another"],
  };
  assert.equal(comparePartyCards(own, other).score, 0);
  assert.equal(comparePartyCards(own, other).gift?.id, "bcdefghijkl");
  assert.equal(
    comparePartyCards(own, { ...own, artists: ["Artist", "ARTIST"] }).score,
    100,
  );
  assert.deepEqual(partyAwards([own, { ...own, name: "Two" }])[0].winners, [
    "One",
    "Two",
  ]);
});
