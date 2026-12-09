import type { LibraryTrack } from "./localLibrary";
import {
  recapMetadata,
  recapPlaylist,
  type RecapPlaylist,
} from "./recapMetadata.ts";
import { isCatalogTrackId } from "./providerTrackId.ts";
import { recordingIdForLegacy } from "./recordingIdentity.ts";

export interface RecapEntry {
  day: string;
  track: LibraryTrack;
  seconds: number;
  plays: number;
  firstAt: number;
  lastAt?: number;
  playlist?: RecapPlaylist;
  mode?: "audio" | "video";
}
export const MAX_RECAP_ROWS = 20000;
export const QUALIFYING_SECONDS = 30;
export function recapDay(at: number): string {
  const date = new Date(at);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
const validDay = (day: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(day) &&
  Number.isFinite(Date.parse(day)) &&
  new Date(day).toISOString().slice(0, 10) === day;
export function sanitizeRecapRows(
  value: unknown,
  now = Date.now(),
): RecapEntry[] {
  if (!Array.isArray(value)) return [];
  return value.slice(-MAX_RECAP_ROWS).flatMap((row: RecapEntry) => {
    if (
      !row ||
      typeof row.day !== "string" ||
      !validDay(row.day) ||
      row.day > recapDay(now) ||
      !row.track ||
      typeof row.track.id !== "string" ||
      !isCatalogTrackId(row.track.id) ||
      typeof row.track.title !== "string" ||
      !row.track.title.trim() ||
      typeof row.track.artist !== "string" ||
      !Number.isFinite(row.seconds) ||
      row.seconds <= 0 ||
      row.seconds > 86400 ||
      !Number.isSafeInteger(row.plays) ||
      row.plays < 0 ||
      row.plays > 2880 ||
      !Number.isFinite(row.firstAt) ||
      row.firstAt <= 0 ||
      row.firstAt > now
    )
      return [];
    const artwork =
      typeof row.track.artwork === "string" &&
      /^https:\/\//.test(row.track.artwork)
        ? row.track.artwork.slice(0, 2000)
        : null;
    return [
      {
        day: row.day,
        seconds: row.seconds,
        plays: row.plays,
        firstAt: row.firstAt,
        lastAt:
          Number.isFinite(row.lastAt) &&
          row.lastAt! >= row.firstAt &&
          row.lastAt! <= now
            ? row.lastAt
            : row.firstAt,
        track: {
          id: row.track.id,
          recordingId: recordingIdForLegacy(row.track.id)!,
          title: row.track.title.slice(0, 300),
          artist: row.track.artist.slice(0, 300),
          artwork,
          ...(typeof row.track.duration === "string"
            ? { duration: row.track.duration.slice(0, 20) }
            : {}),
          ...(["song", "video", "episode"].includes(
            row.track.recordingKind || "",
          )
            ? { recordingKind: row.track.recordingKind }
            : {}),
          ...recapMetadata(row.track),
        },
        ...(recapPlaylist(row.playlist)
          ? { playlist: recapPlaylist(row.playlist) }
          : {}),
        ...(row.mode === "audio" || row.mode === "video"
          ? { mode: row.mode }
          : {}),
      },
    ];
  });
}
export function addRecapEntry(
  rows: RecapEntry[],
  entry: RecapEntry,
): RecapEntry[] {
  if (
    !Number.isFinite(entry.seconds) ||
    entry.seconds <= 0 ||
    entry.seconds > 30 ||
    !Number.isInteger(entry.plays) ||
    entry.plays < 0 ||
    entry.plays > 1 ||
    !validDay(entry.day)
  )
    return rows;
  const index = rows.findIndex(
    (row) =>
      row.day === entry.day &&
      row.track.id === entry.track.id &&
      row.playlist?.id === entry.playlist?.id &&
      row.mode === entry.mode,
  );
  if (index < 0)
    return [...rows, entry]
      .sort((a, b) => a.day.localeCompare(b.day))
      .slice(-MAX_RECAP_ROWS);
  const result = rows.slice(),
    old = rows[index];
  result[index] = {
    ...old,
    ...entry,
    track: { ...old.track, ...entry.track },
    seconds: Math.min(86400,old.seconds + entry.seconds),
    plays: Math.min(2880,old.plays + entry.plays),
    firstAt: Math.min(old.firstAt, entry.firstAt),
    lastAt: Math.max(old.lastAt || old.firstAt, entry.lastAt || entry.firstAt),
  };
  return result;
}

export type ReceiptKind =
  | "songs"
  | "artists"
  | "albums"
  | "genres"
  | "playlists"
  | "podcasts";
export interface ListeningReceipt {
  id: string;
  title: string;
  subtitle: string;
  artwork: string | null;
  seconds: number;
  plays: number;
  firstAt: number;
  lastAt: number;
  days: string[];
  tracks: LibraryTrack[];
  months: number[];
  monthlyPlays: number[];
  trackCount?: number;
}
type ReceiptMap = Map<string, ListeningReceipt>;
function addReceipt(
  map: ReceiptMap,
  id: string,
  title: string,
  subtitle: string,
  row: RecapEntry,
  weight = 1,
) {
  const old: ListeningReceipt = map.get(id) || {
    id,
    title,
    subtitle,
    artwork: row.track.artwork,
    seconds: 0,
    plays: 0,
    firstAt: row.firstAt,
    lastAt: row.lastAt || row.firstAt,
    days: [],
    tracks: [],
    months: Array(12).fill(0),
    monthlyPlays: Array(12).fill(0),
  };
  old.seconds += row.seconds * weight;
  old.plays += row.plays * weight;
  old.firstAt = Math.min(old.firstAt, row.firstAt);
  old.lastAt = Math.max(old.lastAt, row.lastAt || row.firstAt);
  if (!old.days.includes(row.day)) old.days.push(row.day);
  if (!old.tracks.some((t) => t.id === row.track.id))
    old.tracks.push(row.track);
  old.months[Number(row.day.slice(5, 7)) - 1] += row.seconds * weight;
  old.monthlyPlays[Number(row.day.slice(5, 7)) - 1] += row.plays * weight;
  map.set(id, old);
  return old;
}
const ranked = (map: ReceiptMap, metric: "seconds" | "plays" = "plays") =>
  [...map.values()]
    .filter((r) => r.plays > 0)
    .sort(
      (a, b) =>
        b[metric] - a[metric] ||
        b.seconds - a.seconds ||
        a.id.localeCompare(b.id),
    );

export function summarizeRecap(rows: RecapEntry[], year: number) {
  const selected = rows.filter(
    (r) =>
      r && typeof r.day==="string" && r.day.startsWith(year + "-") &&
      validDay(r.day) &&
      r.seconds > 0 &&
      Number.isFinite(r.seconds) && r.seconds<=86400 &&
      Number.isSafeInteger(r.plays)&&r.plays>=0&&r.plays<=2880 &&
      r.track&&isCatalogTrackId(r.track.id)&&typeof r.track.title==="string"&&typeof r.track.artist==="string",
  );
  const maps: Record<ReceiptKind, ReceiptMap> = {
    songs: new Map(),
    artists: new Map(),
    albums: new Map(),
    genres: new Map(),
    playlists: new Map(),
    podcasts: new Map(),
  };
  const tracks = new Map<string, RecapEntry>(),
    days = new Map<string, number>();
  const months = Array<number>(12).fill(0),
    eras = new Map<number, number>();
  let seconds = 0,
    plays = 0,
    videoSeconds = 0,
    genreSeconds = 0,
    datedSeconds = 0,
    podcastSeconds = 0;
  for (const r of selected) {
    seconds += r.seconds;
    plays += r.plays;
    if (r.mode === "video" || (!r.mode && r.track.recordingKind === "video"))
      videoSeconds += r.seconds;
    days.set(r.day, (days.get(r.day) || 0) + r.seconds);
    months[Number(r.day.slice(5, 7)) - 1] += r.seconds;
    if (r.track.recordingKind === "episode") {
      podcastSeconds += r.seconds;
      if (r.track.podcast)
        addReceipt(
          maps.podcasts,
          r.track.podcast.id,
          r.track.podcast.title,
          "Podcast",
          r,
        );
      continue;
    }
    const old = tracks.get(r.track.id);
    tracks.set(
      r.track.id,
      old
        ? {
            ...old,
            seconds: old.seconds + r.seconds,
            plays: old.plays + r.plays,
            firstAt: Math.min(old.firstAt, r.firstAt),
            lastAt: Math.max(old.lastAt||old.firstAt,r.lastAt||r.firstAt),
          }
        : { ...r },
    );
    addReceipt(maps.songs, r.track.id, r.track.title, r.track.artist, r);
    const artists = r.track.artists?.length
      ? r.track.artists
      : r.track.artist.trim() && r.track.artist !== "Unknown artist"
        ? [{ name: r.track.artist }]
        : [];
    artists.forEach((artist, i) =>
      addReceipt(
        maps.artists,
        artist.id || artist.name,
        artist.name,
        "Artist",
        r,
        artists.length === 1 ? 1 : i === 0 ? 0.7 : 0.3 / (artists.length - 1),
      ),
    );
    if (r.track.album) {
      const album = addReceipt(
        maps.albums,
        r.track.album.id,
        r.track.album.title,
        r.track.artist,
        r,
      );
      if (r.track.album.trackCount) album.trackCount = r.track.album.trackCount;
    }
    if (r.playlist)
      addReceipt(maps.playlists, r.playlist.id, r.playlist.name, "Playlist", r);
    if (r.track.genres?.length) {
      genreSeconds += r.seconds;
      r.track.genres.forEach((genre) =>
        addReceipt(
          maps.genres,
          genre.toLowerCase(),
          genre,
          "Genre",
          r,
          1 / r.track.genres!.length,
        ),
      );
    }
    if (r.track.releaseYear) {
      datedSeconds += r.seconds;
      const decade = Math.floor(r.track.releaseYear / 10) * 10;
      eras.set(decade, (eras.get(decade) || 0) + r.seconds);
    }
  }
  const receipts: Record<ReceiptKind, ListeningReceipt[]> = {
    songs: ranked(maps.songs),
    artists: ranked(maps.artists, "seconds"),
    albums: ranked(maps.albums),
    genres: ranked(maps.genres),
    playlists: ranked(maps.playlists),
    podcasts: ranked(maps.podcasts, "seconds"),
  };
  const topTracks = [...tracks.values()]
    .filter((r) => r.plays > 0)
    .sort(
      (a, b) =>
        b.plays - a.plays ||
        b.seconds - a.seconds ||
        a.track.id.localeCompare(b.track.id),
    );
  const topArtists = receipts.artists.map(
    (r) => [r.title, r.seconds] as [string, number],
  );
  const biggestDays = [...days].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  const first = selected
    .filter((r) => r.track.recordingKind !== "episode")
    .reduce<
      RecapEntry | undefined
    >((a, r) => (!a || r.firstAt < a.firstAt ? r : a), undefined);
  const topShare =
    topArtists[0]?.[1] / Math.max(1, seconds - podcastSeconds) || 0;
  const qualifyingSongPlays = topTracks.reduce((a, r) => a + r.plays, 0);
  const repeatShare = qualifyingSongPlays > 0
    ? 1 - topTracks.length / qualifyingSongPlays : 0;
  const identity =
    topShare >= 0.5
      ? { name: "The Devoted", detail: "One artist kept bringing you home." }
      : repeatShare >= 0.65
        ? {
            name: "The Repeat Romantic",
            detail: "You know when a song deserves another spin.",
          }
        : receipts.genres.length >= 6
          ? {
              name: "The Boundary Breaker",
              detail: "Your sound travelled across genres.",
            }
          : receipts.artists.length >= 20
            ? {
                name: "The Explorer",
                detail: "Your year made room for many different voices.",
              }
            : days.size >= 60
              ? {
                  name: "The Daily Regular",
                  detail: "Music became part of your everyday rhythm.",
                }
              : {
                  name: "The Curator",
                  detail: "A collection of moments, unmistakably yours.",
                };
  const genre = receipts.genres[0]?.title.toLowerCase() || "";
  const place = !genre
    ? null
    : /classical|ambient|piano/.test(genre)
      ? "A quiet reading room"
      : /house|dance|electronic|amapiano/.test(genre)
        ? "A rooftop after dark"
        : /jazz|soul|blues/.test(genre)
          ? "A late-night listening lounge"
          : /rock|metal|punk/.test(genre)
            ? "The front row"
            : /afro|bongo|reggae|dancehall/.test(genre)
              ? "An open-air dance floor"
              : "Your own listening room";
  return {
    year,
    seconds,
    plays,
    topTracks,
    topArtists,
    busiest: biggestDays[0],
    biggestDays,
    first,
    months,
    days: days.size,
    unique: tracks.size,
    videoSeconds,
    podcastSeconds,
    receipts,
    identity,
    place,
    topShare,
    repeatShare,
    genreSeconds,
    datedSeconds,
    eras: [...eras].sort((a, b) => b[1] - a[1]),
    artistSprint: months.map((_, month) =>
      receipts.artists
        .map((r) => ({ name: r.title, seconds: r.months[month] }))
        .filter((r) => r.seconds > 0)
        .sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name))
        .slice(0, 5),
    ),
  };
}
export type RecapSummary = ReturnType<typeof summarizeRecap>;
export function recapYears(
  rows: RecapEntry[],
  current = new Date().getFullYear(),
): number[] {
  return [
    ...new Set([
      current,
      ...rows
        .map((r) => Number(r.day.slice(0, 4)))
        .filter((y) => y >= 2000 && y <= current),
    ]),
  ].sort((a, b) => b - a);
}

/** Elapsed listening, never the recording duration. Retries and mode switches
 * keep a listen key; a manual replay starts another. Missing samples are excluded. */
export class RecapMeter {
  private key = "";
  private playing = false;
  private last: { position: number; at: number } | null = null;
  private heard = 0;
  private counted = false;
  private firstAt = 0;
  observe(
    key: string,
    type: string,
    position: number | undefined,
    at: number,
    playbackRate = 1,
  ) {
    if (this.key !== key) {
      this.key = key;
      this.playing = false;
      this.last = null;
      this.heard = 0;
      this.counted = false;
      this.firstAt = 0;
    }
    if (!Number.isFinite(at) || at <= 0) return null;
    if (type === "PLAYING") {
      if (!this.playing) this.last = null;
      this.playing = true;
      return null;
    }
    if (type === "SEEKING") {
      this.last = null;
      return null;
    }
    if (type !== "POSITION") {
      this.playing = false;
      this.last = null;
      if (type === "ENDED") {
        this.heard = 0;
        this.counted = false;
        this.firstAt = 0;
      }
      return null;
    }
    if (
      !this.playing ||
      position === undefined ||
      !Number.isFinite(position) ||
      position < 0
    )
      return null;
    const previous = this.last;
    this.last = { position, at };
    if (!previous) return null;
    const wall = (at - previous.at) / 1000,
      delta = position - previous.position;
    const rate =
      Number.isFinite(playbackRate) && playbackRate >= 0.25 && playbackRate <= 4
        ? playbackRate
        : 1;
    if (wall <= 0 || wall > 3 || delta <= 0 || delta > wall * rate + 0.35)
      return null;
    const seconds = Math.min(wall, delta / rate);
    if (!this.firstAt) this.firstAt = previous.at;
    this.heard += seconds;
    const plays =
      !this.counted && this.heard + 1e-6 >= QUALIFYING_SECONDS ? 1 : 0;
    if (plays) this.counted = true;
    return { seconds, plays, firstAt: this.firstAt, from: previous.at, at };
  }
}
