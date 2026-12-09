import { isCatalogTrackId } from "./providerTrackId.ts";
/** Breezze P1 local-first, explainable ranking of real provider candidates.

 No network calls, waveform analysis, catalog storage, scraping, profiling or ML.
*/
export interface RecommendationTrack {
  id: string;
  title: string;
  artist: string;
}
export type ListeningKind = "like" | "skip" | "replay" | "complete" | "add_to_playlist";
export interface ListeningSignal {
  videoId: string;
  kind: ListeningKind;
  timestampMs: number;
}
export interface RankedTrack<T extends RecommendationTrack> {
  track: T;
  score: number;
  reason: "favorite" | "familiar artist" | "followed artist" |
    "from your listening" | "provider discovery";
}
const WEEK = 7 * 24 * 60 * 60 * 1000;
const WEIGHTS: Record<ListeningKind, number> = {
  like: 8, replay: 4, complete: 2, add_to_playlist: 5, skip: -5,
};
function artistKey(value: unknown): string {
  const key=typeof value==="string"?value.normalize("NFKC").trim().toLocaleLowerCase("en").replace(/\s+/gu," "):"";
  // Generic or missing credits are not a shared artist identity.
  return ["unknown","unknown artist","various artists"].includes(key)?"":key;
}

/** This scorer never creates tracks: output is a ranked subset of input. */
export function rankRecommendations<T extends RecommendationTrack>(
  candidates: readonly T[],
  favorites: readonly RecommendationTrack[],
  signals: readonly ListeningSignal[] = [],
  options: {
    nowMs?: number; limit?: number; maxPerArtist?: number;
    history?: readonly RecommendationTrack[];
    following?: readonly string[];
  } = {},
): RankedTrack<T>[] {
  const now = typeof options.nowMs==="number"&&Number.isFinite(options.nowMs)&&options.nowMs>0 ? options.nowMs : Date.now();
  const limit = Number.isInteger(options.limit) ? Math.max(0, Math.min(options.limit!, 100)) : 24;
  const maxPerArtist = Number.isInteger(options.maxPerArtist)
    ? Math.max(1, Math.min(options.maxPerArtist!, 100)) : 2;
  if (!limit || !candidates.length) return [];

  const favoriteIds = new Set(favorites.filter(f => f && isCatalogTrackId(f.id)).map(f => f.id));
  const favoredArtists = new Map<string, number>();
  const countedFavorites=new Set<string>();
  for (const f of favorites) {
    if (!f||!isCatalogTrackId(f.id)||countedFavorites.has(f.id)) continue;
    countedFavorites.add(f.id);
    const key = artistKey(f.artist || "");
    if (key) favoredArtists.set(key, Math.min(5, (favoredArtists.get(key) ?? 0) + 1));
  }
  // Active profile history and follows influence OTHER songs by those artists,
  // not just the exact tracks already in Liked Songs. No server-side profile.
  const historyArtists = new Map<string, number>();
  const historyTracks = new Set<string>();
  for (const track of (options.history ?? []).slice(0, 50)) {
    if (!track||!isCatalogTrackId(track.id)) continue;
    if(historyTracks.has(track.id))continue;
    historyTracks.add(track.id);
    const key = artistKey(track.artist || "");
    if (key) historyArtists.set(key, Math.min(5, (historyArtists.get(key) ?? 0) + 1));
  }
  const follows = new Set((options.following ?? []).slice(0, 200).map(artistKey).filter(Boolean));
  const signalStrength = new Map<string, number>();
  for (const signal of signals.slice(-500)) {
    if (!signal||!isCatalogTrackId(signal.videoId) ||
        !Number.isFinite(signal.timestampMs) ||
        signal.timestampMs <= 0 || signal.timestampMs > now || now - signal.timestampMs > WEEK * 12 ||
        !Object.hasOwn(WEIGHTS,signal.kind)) continue;
    const elapsedWeeks = Math.max(0, (now - signal.timestampMs) / WEEK);
    const weighted = WEIGHTS[signal.kind] * Math.pow(0.5, elapsedWeeks / 2);
    signalStrength.set(signal.videoId, (signalStrength.get(signal.videoId) ?? 0) + weighted);
  }
  const seen = new Set<string>();
  const scored = candidates.flatMap((track, index) => {
    if (!track||!isCatalogTrackId(track.id) || typeof track.title!=="string"||!track.title.trim() || seen.has(track.id)) return [];
    seen.add(track.id);
    const artist = artistKey(track.artist || "");
    const favorite = favoriteIds.has(track.id);
    const score = (favorite ? 8 : 0) +
      (favoredArtists.get(artist) || 0) * 1.5 +
      (historyArtists.get(artist) || 0) * 1.1 +
      (follows.has(artist) ? 3 : 0) +
      (historyTracks.has(track.id) ? 0.5 : 0) +
      (signalStrength.get(track.id) || 0);
    return [{ track, score, index, reason: favorite
      ? "favorite" as const
      : favoredArtists.has(artist) ? "familiar artist" as const
      : follows.has(artist) ? "followed artist" as const
      : historyArtists.has(artist) ? "from your listening" as const
      : "provider discovery" as const }];
  }).sort((a, b) => b.score - a.score || a.index - b.index);
  const selected: typeof scored = [];
  const deferred: typeof scored = [];
  const counts = new Map<string, number>();
  for (const item of scored) {
    const artist = artistKey(item.track.artist || "");
    const hits = counts.get(artist) || 0;
    if (artist && hits >= maxPerArtist) {
      deferred.push(item);
    } else {
      selected.push(item);
      if (artist) counts.set(artist, hits + 1);
    }
    if (selected.length >= limit) break;
  }
  if (selected.length < limit) selected.push(...deferred.slice(0, limit - selected.length));
  return selected.slice(0, limit).map(({ track, score, reason }) => ({ track, score, reason }));
}
