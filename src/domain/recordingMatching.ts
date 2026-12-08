import {sourceLink,type SourceLink} from "./recordingIdentity.ts";

/** Metadata evidence is not verification of an identical master, and never grants playback rights. */
export interface RecordingEvidence {
  id:string; title:string; artist:string; durationMs?:number; isrc?:string;
  kind?:"song"|"video"|"episode";
}
export type MatchEvidence =
  | {kind:"same-source";source:SourceLink}
  | {kind:"candidate";basis:"isrc"|"metadata";durationDifferenceMs:number;source:SourceLink}
  | {kind:"none";reason:"invalid"|"different-provider-recording"|"version-or-metadata"|"duration"|"isrc-conflict"};
const normalize=(v:unknown):string=>typeof v==="string"&&v.length<=300?v.normalize("NFKC").toLowerCase().trim().replace(/\s+/gu," "):"";
const duration=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>0&&v<=86400000;
export function normalizeIsrc(value:unknown):string|null{
  if(typeof value!=="string"||value.length>20)return null;
  const normalized=value.toUpperCase().replace(/[-\s]/g,"");
  return /^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$/.test(normalized)?normalized:null;
}
/** Preserve title qualifiers and punctuation: live, remix, edit, acoustic,
 * remaster and featured-artist distinctions must not be stripped. */
export function compareRecordingEvidence(a:RecordingEvidence,b:RecordingEvidence):MatchEvidence{
  const left=sourceLink(a.id),right=sourceLink(b.id);
  if(!left||!right)return {kind:"none",reason:"invalid"};
  if(left.sourceId===right.sourceId)return {kind:"same-source",source:right};
  // The add-on registry contains multiple independent operator-approved sources.
  // The second ID segment is their validated namespace, not a recording ID.
  const distinctAddons=left.provider==="addon"&&right.provider==="addon"&&
    left.sourceId.split(":")[1]!==right.sourceId.split(":")[1];
  if(left.provider===right.provider&&!distinctAddons)return {kind:"none",reason:"different-provider-recording"};
  if(left.provider==="local"||right.provider==="local")return {kind:"none",reason:"invalid"};
  const title=normalize(a.title),artist=normalize(a.artist);
  if(!title||!artist||["unknown","unknown artist","various artists"].includes(artist)||
    title!==normalize(b.title)||artist!==normalize(b.artist)||
    (a.kind!==undefined&&a.kind!=="song")||(b.kind!==undefined&&b.kind!=="song"))
    return {kind:"none",reason:"version-or-metadata"};
  const isrcA=normalizeIsrc(a.isrc),isrcB=normalizeIsrc(b.isrc);
  if((a.isrc!==undefined&&!isrcA)||(b.isrc!==undefined&&!isrcB)||(isrcA&&isrcB&&isrcA!==isrcB))
    return {kind:"none",reason:"isrc-conflict"};
  if(!duration(a.durationMs)||!duration(b.durationMs))return {kind:"none",reason:"duration"};
  const difference=Math.abs(a.durationMs-b.durationMs);
  if(difference>Math.min(2000,Math.min(a.durationMs,b.durationMs)*0.01))return {kind:"none",reason:"duration"};
  return {kind:"candidate",basis:isrcA&&isrcB?"isrc":"metadata",durationDifferenceMs:difference,source:right};
}
/** Bounded discovery hints only: never use these results to auto-merge library records or resolve streams. */
export function recordingMatchCandidates(anchor:RecordingEvidence,items:readonly RecordingEvidence[]){
  const result:Extract<MatchEvidence,{kind:"candidate"}>[]=[];
  const seen=new Set<string>();
  for(const item of items.slice(0,500)){
    const match=compareRecordingEvidence(anchor,item);
    if(match.kind!=="candidate"||seen.has(match.source.sourceId))continue;
    seen.add(match.source.sourceId);result.push(match);
  }
  return result.sort((a,b)=>Number(b.basis==="isrc")-Number(a.basis==="isrc")||a.durationDifferenceMs-b.durationDifferenceMs||a.source.sourceId.localeCompare(b.source.sourceId)).slice(0,20);
}
