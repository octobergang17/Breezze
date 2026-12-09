/** Deterministic transport candidates. This does not fetch or store media. */
import type { PublisherAudio } from "../api/ytmusic.ts";
import {declaredAudioQuality} from "./audioFormatQuality.ts";

export type TransportMode = "audio" | "video" | "embed";
export interface FormatCandidate {
  url: string;
  mimeType: string;
  bitrate: number;
  expiresAt?:number;
}
export interface TransportCandidate {
  mode: TransportMode;
  key: string;
  stream: FormatCandidate | null;
  credits?: Pick<PublisherAudio, "credit" | "sourceUrl" | "licenseUrl" | "sourceProvider">;
  expiresAt?:number;
}
export interface PlaybackFormats {
  audio?: FormatCandidate | null;
  video?: FormatCandidate | null;
  audioOptions?: FormatCandidate[] | null;
  videoOptions?: FormatCandidate[] | null;
  embedUrl?: string;
  publisherAudio?: PublisherAudio;
  publisherAudioOptions?: PublisherAudio[];
}

/** The browser capability predicate must be driven by HTMLMediaElement.canPlayType(). */
export function transportCandidates(
  info: PlaybackFormats, canPlay: (kind: "audio" | "video", mime: string) => boolean,
  requested?: "audio" | "video",
  now=Date.now(),
): TransportCandidate[] {
  const result: TransportCandidate[] = [];
  const used = new Set<string>();
  const current=(candidate:FormatCandidate)=>candidate.expiresAt===undefined||
    Number.isSafeInteger(candidate.expiresAt)&&candidate.expiresAt>now;
  if (requested === "video") {
    // Video playback always belongs to YouTube's visible embed player.
    // Direct provider media descriptors remain audio-only in Breezze's UX.
    if (info.embedUrl) result.push({ mode:"embed", key:"embed", stream:null });
    return result;
  }
  const from = (kind: "audio" | "video") => {
    const options = kind === "audio" ? info.audioOptions : info.videoOptions;
    const fallback = kind === "audio" ? info.audio : info.video;
    const all = [...(Array.isArray(options) ? options : []), ...(fallback ? [fallback] : [])];
    for (const candidate of all) {
      if (!candidate || typeof candidate.url !== "string" ||
          typeof candidate.mimeType !== "string" || !candidate.mimeType.startsWith(kind + "/") ||
          used.has(candidate.url) || !current(candidate) || !canPlay(kind, candidate.mimeType)) continue;
      used.add(candidate.url);
      result.push({ mode: kind, key: kind + ":" + result.length, stream: candidate, ...(candidate.expiresAt!==undefined?{expiresAt:candidate.expiresAt}:{}) });
    }
  };
  for (const master of [info.publisherAudio, ...(info.publisherAudioOptions ?? [])]) {
    if (!master || typeof master.url!=="string" || typeof master.mimeType!=="string" || !master.mimeType.startsWith("audio/") || used.has(master.url) || !current(master) || !canPlay("audio", master.mimeType)) continue;
    used.add(master.url);
    result.push({mode:"audio", key:"publisher-audio:" + result.length, stream:master, credits:master, ...(master.expiresAt!==undefined?{expiresAt:master.expiresAt}:{})});
  }
  from("audio");
  if (requested === undefined) {
    from("video");
    if (info.embedUrl) result.push({ mode:"embed", key:"embed", stream:null });
  }
  return result;
}
export function nextCandidate(candidates: readonly TransportCandidate[],
    attempted: ReadonlySet<number>, failedIndex = -1, now=Date.now()): number | null {
  // Try remaining variants *after* the one that just failed, then wrap once.
  // This avoids restarting an earlier variant ahead of a newer valid codec.
  const length = candidates.length;
  if (!length) return null;
  const start = Number.isSafeInteger(failedIndex) && failedIndex >= 0 &&
    failedIndex < length ? (failedIndex + 1) % length : 0;
  for (let offset = 0; offset < length; offset++) {
    const index = (start + offset) % length;
    const candidate=candidates[index];
    if (candidate && !attempted.has(index) && (candidate.expiresAt===undefined||
        Number.isSafeInteger(candidate.expiresAt)&&candidate.expiresAt>now)) return index;
  }
  return null;
}
/** Prefer source queue, otherwise return actual metadata from already discovered cards.
 * Does not invent songs or require downloading any media.
 */
export function restoreQueue<T extends { id: string }>(
  selected: T, provider: readonly T[], discovered: readonly T[], max = 100,
): T[] {
  const source = provider.some(track => track.id === selected.id) && provider.length > 1
    ? provider : discovered;
  const limit = Number.isSafeInteger(max) ? Math.max(1, max) : 100;
  const result: T[] = [], seen = new Set<string>();
  let selectedIndex = -1;
  for (const track of source) {
    if (!track || typeof track.id !== "string" || seen.has(track.id)) continue;
    seen.add(track.id);
    if (track.id === selected.id) selectedIndex = result.length;
    result.push(track);
  }
  if (selectedIndex === -1) return [selected, ...result.slice(0, limit - 1)];
  // Keep the first window for early tracks. Near or beyond its edge, move
  // the window around the selection instead of jumping to unrelated tracks.
  const start = selectedIndex >= limit - 1 && result.length > limit
    ? Math.min(Math.max(0, selectedIndex - Math.floor((limit - 1) / 2)), result.length - limit)
    : 0;
  return result.slice(start, start + limit);
}

/** Prefer formats the device confidently decodes, without changing source
 * authorization precedence or inventing a new transport. Stable ties retain
 * the provider's order, including its quality/bitrate preference. */
// Quality request policy adapted from BitChord SourceResolver.kt (GPL-3.0),
// revision 06b658585891248bb7dafa117000b22540a96673, copyright BitChord contributors.
// Modified 2026-12-07 for existing authorized candidates and soft data ceilings.
export type AudioQualityRequest={kind:"provider-order"}|{kind:"capped";maxBps:number}|{kind:"prefer-lossless"};
export function audioQualityRequest(saveData:boolean,preferLossless=false):AudioQualityRequest{
  return saveData?{kind:"capped",maxBps:128000}:preferLossless?{kind:"prefer-lossless"}:{kind:"provider-order"};
}
export function rankAudioCandidates(
  candidates:readonly TransportCandidate[],
  confidence:(mime:string)=>""|"maybe"|"probably",
  quality:AudioQualityRequest={kind:"provider-order"},
):TransportCandidate[]{
  const cap=quality.kind==="capped"&&Number.isFinite(quality.maxBps)&&quality.maxBps>0?quality.maxBps:null;
  return candidates.map((candidate,index)=>{
    const rate=candidate.stream?.bitrate;
    const known=typeof rate==="number"&&Number.isFinite(rate)&&rate>0;
    const group=candidate.mode!=="audio"?0:quality.kind==="prefer-lossless"?
      (declaredAudioQuality(candidate.stream?.mimeType)==="lossless-format"?0:1):cap===null?0:known?(rate<=cap?0:2):1;
    // Unknown rates remain playable but are never represented as low bitrate.
    const qualityOrder=cap!==null&&known?(group===0?-rate:rate):0;
    return {candidate,index,priority:candidate.credits?0:1,group,qualityOrder,
      confidence:candidate.mode==="audio"&&candidate.stream
        ? (confidence(candidate.stream.mimeType)==="probably"?1:0):0};
  }).sort((a,b)=>a.priority-b.priority||a.group-b.group||b.confidence-a.confidence||a.qualityOrder-b.qualityOrder||a.index-b.index)
    .map(row=>row.candidate);
}

/** Prefetch is an optimization, not a durable stream cache. Require a small
 * expiry margin for the crossfade; unknown lifetimes use a bounded age. */
export function preparedAudioFresh(startedAt:number,now:number,expiresAt?:number):boolean{
  return Number.isFinite(startedAt)&&Number.isFinite(now)&&now>=startedAt&&
    now-startedAt<=15000&&(expiresAt===undefined||
      Number.isFinite(expiresAt)&&expiresAt-now>3000);
}
