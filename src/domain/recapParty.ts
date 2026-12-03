import type { RecapSummary } from "./recap.ts";
import { isCatalogTrackId } from "./providerTrackId.ts";
export interface PartyCard {
  format: "breezze-recap-party";
  version: 1;
  year: number;
  name: string;
  createdAt: number;
  minutes: number;
  days: number;
  songCount: number;
  songs: { id: string; title: string; artist: string }[];
  artists: string[];
}
const DAY = 86400000;
export function makePartyCard(
  summary: RecapSummary,
  name: string,
  now = Date.now(),
): PartyCard {
  if (!name.trim() || !summary.topTracks.length)
    throw new Error(
      "Add a nickname and record at least one qualifying song first.",
    );
  return {
    format: "breezze-recap-party",
    version: 1,
    year: summary.year,
    name: name.trim().slice(0, 40),
    createdAt: now,
    minutes: Math.floor(summary.seconds / 60),
    days: summary.days,
    songCount: summary.unique,
    songs: summary.topTracks
      .slice(0, 20)
      .map((r) => ({
        id: r.track.id,
        title: r.track.title.slice(0, 200),
        artist: r.track.artist.slice(0, 200),
      })),
    artists: summary.receipts.artists
      .slice(0, 20)
      .map((r) => r.title.slice(0, 200)),
  };
}
/** A consented summary, never an account export or a trusted source of global ranks. */
export function parsePartyCard(
  text: string,
  year: number,
  now = Date.now(),
): PartyCard {
  if (new TextEncoder().encode(text).byteLength > 24000)
    throw new Error("This party card is too large.");
  let raw: PartyCard;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Choose a Breezze Recap party card.");
  }
  if (
    !raw ||
    raw.format !== "breezze-recap-party" ||
    raw.version !== 1 ||
    raw.year !== year ||
    typeof raw.name !== "string" ||
    !raw.name.trim() ||
    raw.name.length > 40 ||
    !Number.isFinite(raw.createdAt) ||
    raw.createdAt > now + 60000 ||
    now - raw.createdAt > DAY ||
    ![raw.minutes, raw.days, raw.songCount].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    raw.minutes > 527040 ||
    raw.days > 366 ||
    raw.songCount > 100000 ||
    !Array.isArray(raw.songs) ||
    !raw.songs.length ||
    raw.songs.length > 20 ||
    !raw.songs.every(
      (r) =>
        r &&
        typeof r.id === "string" &&
        isCatalogTrackId(r.id) &&
        typeof r.title === "string" &&
        r.title.length <= 200 &&
        typeof r.artist === "string" &&
        r.artist.length <= 200,
    ) ||
    new Set(raw.songs.map((r) => r.id)).size !== raw.songs.length ||
    !Array.isArray(raw.artists) ||
    raw.artists.length > 20 ||
    !raw.artists.every((a) => typeof a === "string" && a.length <= 200)
  )
    throw new Error(
      "This card is invalid, expired, or belongs to a different year. Ask your friend to export a fresh card.",
    );
  // Project onto known fields. Imported arbitrary URLs, markup and identity IDs never survive.
  return {
    format: raw.format,
    version: 1,
    year,
    name: raw.name.trim(),
    createdAt: raw.createdAt,
    minutes: raw.minutes,
    days: raw.days,
    songCount: raw.songCount,
    songs: raw.songs.map(({ id, title, artist }) => ({ id, title, artist })),
    artists: raw.artists.filter(
      (a, i, all) =>
        all.findIndex(
          (b) => b.toLocaleLowerCase() === a.toLocaleLowerCase(),
        ) === i,
    ),
  };
}
export function comparePartyCards(own: PartyCard, other: PartyCard) {
  if (own.year !== other.year)
    throw new Error("Compare cards from the same year.");
  const yours = new Set(own.artists.map((a) => a.toLocaleLowerCase())),
    theirs = new Set(other.artists.map((a) => a.toLocaleLowerCase()));
  const commonArtists = [
    ...new Set(other.artists.map((a) => a.toLocaleLowerCase())),
  ].filter((a) => yours.has(a));
  const songIds = new Set(own.songs.map((r) => r.id));
  const commonSongs = other.songs.filter((r) => songIds.has(r.id));
  const union = new Set([...yours, ...theirs]).size;
  const artistOverlap = union ? commonArtists.length / union : 0;
  const songUnion = new Set([...songIds, ...other.songs.map((r) => r.id)]).size;
  const songOverlap = songUnion ? commonSongs.length / songUnion : 0;
  return {
    name: other.name,
    score: Math.round((artistOverlap * 0.6 + songOverlap * 0.4) * 100),
    commonArtists,
    commonSongs,
    gift: other.songs.find((r) => !songIds.has(r.id)) || null,
  };
}
export function partyAwards(cards: PartyCard[]) {
  return (
    [
      ["The marathon listener", "minutes"],
      ["The daily regular", "days"],
      ["The wide explorer", "songCount"],
    ] as const
  ).map(([title, key]) => {
    const max = Math.max(0, ...cards.map((c) => c[key]));
    return {
      title,
      winners: cards.filter((c) => c[key] === max).map((c) => c.name),
      value: max,
    };
  });
}
