import type { CatalogCard, Track } from "../api/ytmusic";
import {isAddonTrackId,isCatalogTrackId} from "./providerTrackId.ts";
import {compareRecordingEvidence} from "./recordingMatching.ts";
import {catalogDurationSeconds} from "./catalogDuration.ts";

export type RecoveryCard=CatalogCard & {recording?:Track};
/** BitChord-inspired alternate-source discovery, not an authorization or identity
 * grant. Require exact metadata and bounded duration, then let the listener choose.
 * Preserve the entire source-owned Track so its playback duration is validated. */
export function connectedRecordingAlternatives(anchor:Track, tracks:readonly Track[]):RecoveryCard[]{
  if(!isCatalogTrackId(anchor.id)||anchor.recordingKind!=="song")return [];
  const evidence=(track:Track)=>{
    const seconds=catalogDurationSeconds(track.duration);
    return {id:track.id,title:track.title,artist:track.artist,kind:track.recordingKind,
      durationMs:seconds===undefined?undefined:seconds*1000};
  };
  const seen=new Set<string>();
  const out:RecoveryCard[]=[];
  for(const track of tracks.slice(0,96)){
    if(!isAddonTrackId(track.id)||track.source!=="addon"||track.recordingKind!=="song"||seen.has(track.id))continue;
    if(compareRecordingEvidence(evidence(anchor),evidence(track)).kind!=="candidate")continue;
    seen.add(track.id);
    out.push({id:track.id,title:track.title,subtitle:track.artist,artwork:track.artwork,
      category:"songs",playable:true,recording:track});
    if(out.length===8)break;
  }
  return out;
}

function words(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function matchesSong(card: CatalogCard, track: Pick<Track,"title"|"artist">): boolean {
  // Parenthesized recording labels may vary between releases of the same song.
  const title = (name: string) => words(name.replace(/\s*[([](?:official audio|album version|radio edit|live|acoustic|remaster(?:ed)?(?: \d{4})?)[)\]]\s*$/i, ""));
  return title(card.title) === title(track.title) && words(card.subtitle) === words(track.artist);
}

/** These are candidates only: owner embed restrictions are verified by the
 * actual YouTube player, never by ytmusicapi video search results.
 */
export function inAppVideoAlternatives(
  results: readonly CatalogCard[], failedId: string, limit = 8, category: "songs" | "videos" = "videos",
  song?: Pick<Track,"title"|"artist">,
): CatalogCard[] {
  if (!Number.isSafeInteger(limit) || limit <= 0) return [];
  const seen = new Set<string>();
  const alternatives: CatalogCard[] = [];
  for (const card of results) {
    if (card.category !== category || !card.playable ||
        !/^[A-Za-z0-9_-]{11}$/.test(card.id) || card.id === failedId ||
        seen.has(card.id) || !card.title?.trim() || (song && !matchesSong(card, song))) continue;
    seen.add(card.id);
    alternatives.push(card);
    if (alternatives.length >= Math.min(12, limit)) break;
  }
  return alternatives;
}
