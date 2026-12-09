/** Deterministic Home shelves assembled from real ytmusicapi track metadata.
 * No preselected video IDs, invented playlists, music bytes or third-party feeds.
 */
import { isCatalogTrackId } from "./providerTrackId.ts";
import { rankRecommendations, type ListeningSignal, type RecommendationTrack } from "./recommendations.ts";

export interface HomeTrack extends RecommendationTrack {
  artwork: string | null;
  duration?: string;
}
export interface HomeMix<T extends HomeTrack> {
  id: "supermix" | "discover" | "replay" | "likes" | "fresh";
  title: string;
  description: string;
  tracks: T[];
}


/** A user can replay pinned and previously listened songs without a provider account. */
export function uniqueHomeTracks<T extends HomeTrack>(source: readonly T[], limit = 60): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  if (!Number.isSafeInteger(limit) || limit <= 0) return result;
  for (const item of source) {
    if (!item || !isCatalogTrackId(item.id) || typeof item.title !== "string" || !item.title.trim() || typeof item.artist !== "string" || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
    if (result.length >= Math.max(0, limit)) break;
  }
  return result;
}
/** Keep the opening track and separate consecutive artists when the queue allows it. */
export function autoMixOrder<T extends HomeTrack>(tracks: readonly T[]): T[] {
  const remaining = uniqueHomeTracks(tracks, 100);
  const ordered: T[] = [];
  const artistKey=(track:T)=>track.artist.normalize("NFKC").trim().toLowerCase().replace(/\s+/gu," ");
  const counts=new Map<string,number>();
  for(const track of remaining){const key=artistKey(track);counts.set(key,(counts.get(key)??0)+1);}
  let lastArtist = "";
  while (remaining.length) {
    let index=0,best=-1;
    // Preserve the selected opening recording. Then prioritize the most
    // represented eligible artist so rare artists are not exhausted early.
    if(ordered.length)for(let i=0;i<remaining.length;i++){
      const key=artistKey(remaining[i]),count=counts.get(key)??0;
      if(key!==lastArtist&&count>best){index=i;best=count;}
    }
    const [track] = remaining.splice(index, 1);
    ordered.push(track);
    lastArtist = artistKey(track);
    counts.set(lastArtist,(counts.get(lastArtist)??1)-1);
  }
  return ordered;
}
export function speedDialTracks<T extends HomeTrack>(
  pinned: readonly string[], saved: readonly T[], history: readonly T[],
  favorites: readonly T[], limit = 27,
): T[] {
  const byId = new Map(uniqueHomeTracks([...saved, ...history, ...favorites], 600)
    .map(track => [track.id,track]));
  const pinnedTracks = pinned.flatMap(id => byId.has(id) ? [byId.get(id)!] : []);
  return uniqueHomeTracks([...pinnedTracks, ...history, ...favorites, ...saved], limit);
}
export function quickPickTracks<T extends HomeTrack>(
  publicCandidates: readonly T[], favorites: readonly T[], history: readonly T[],
  signals: readonly ListeningSignal[], following: readonly string[],
  limit = 18,
): T[] {
  // Familiar songs can seed radio; cold-start gets genuine public candidates.
  const pool = uniqueHomeTracks([...history.slice(0, 5), ...publicCandidates], 120);
  return rankRecommendations(pool, favorites, signals, {
    history, following, maxPerArtist: 3, limit,
  }).map(x => x.track);
}
export function makeHomeMixes<T extends HomeTrack>(args: {
  favorites: readonly T[];
  history: readonly T[];
  personalDiscovery: readonly T[];
  fresh: readonly T[];
  publicDiscovery: readonly T[];
  signals: readonly ListeningSignal[];
  following: readonly string[];
}): HomeMix<T>[] {
  const {favorites,history,personalDiscovery,fresh,publicDiscovery,signals,following} = args;
  const familiar = uniqueHomeTracks([...favorites,...history], 100);
  // The visible familiar shelf is capped, but discovery must exclude all
  // known recordings, including those beyond the first hundred.
  const knownIds = new Set([...favorites,...history].filter(t=>t&&isCatalogTrackId(t.id)).map(t=>t.id));
  const rated = (tracks: readonly T[], limit=24) =>
    rankRecommendations(uniqueHomeTracks(tracks,120),favorites,signals,
      {history,following,maxPerArtist:3,limit}).map(x=>x.track);
  const discover = rated([...personalDiscovery,...publicDiscovery].filter(t=>t&&!knownIds.has(t.id)));
  const freshRated = rated(fresh);
  const mixes: HomeMix<T>[] = [];
  if (familiar.length) mixes.push({
    id:"supermix", title:"Your Supermix",
    description:"Your favorites blended with new discoveries",
    tracks:uniqueHomeTracks([...familiar.slice(0, 8),...discover,...freshRated],24),
  });
  if (discover.length) mixes.push({
    id:"discover",title:"Discover Mix",description:"Explore songs beyond your usual rotation",
    tracks:discover,
  });
  if (freshRated.length) mixes.push({
    id:"fresh",title:"Fresh Picks",description:"New releases and current favorites",
    tracks:freshRated,
  });
  if (favorites.length) mixes.push({
    id:"likes",title:"Favorites Mix",description:"Your liked songs in one place",
    tracks:uniqueHomeTracks(favorites,24),
  });
  if (history.length) mixes.push({
    id:"replay",title:"On Repeat",description:"Continue the songs you've enjoyed",
    tracks:uniqueHomeTracks(history,24),
  });
  return mixes.filter(m=>m.tracks.length>0);
}
