import {sourceLink,type SourceLink} from "./recordingIdentity.ts";

export interface RecordingMatchInput {
  id:string; title:string; artist:string; duration?:string;
  isrc?:string; recordingKind?:"song"|"video"|"episode";
}
export type MatchEvidence="same-source"|"isrc-candidate"|"metadata-candidate"|"rejected";
export interface MatchAssessment { evidence:MatchEvidence; reason:string; durationDelta?:number }
export interface RecordingCandidate {source:SourceLink; assessment:MatchAssessment}

/** Identifiers are syntax-checked, not independently authenticated. */
export function normalizeISRC(value:unknown):string|null {
  if(typeof value!=="string")return null;
  const code=value.trim().toUpperCase();
  if(/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(code))return code;
  if(!/^[A-Z]{2}-[A-Z0-9]{3}-\d{2}-\d{5}$/.test(code))return null;
  return code.replace(/-/g,"");
}
export function durationSeconds(value:unknown):number|null {
  if(typeof value!=="string"||!/^\d{1,3}:\d{2}(?::\d{2})?$/.test(value))return null;
  const parts=value.split(":").map(Number);
  if(parts.slice(1).some(p=>p>=60))return null;
  const seconds=parts.reduce((total,p)=>total*60+p,0);
  return seconds>0&&seconds<=86400?seconds:null;
}
const normalized=(v:string)=>typeof v==="string"?v.normalize("NFKC").toLowerCase().trim().replace(/\s+/gu," "):"";
const known=(v:string)=>!!v&&!["unknown","unknown artist","various artists","untitled"].includes(v);
const reject=(reason:string):MatchAssessment=>({evidence:"rejected",reason});

/** Conservative candidate evidence only: no merging, entitlement or playback authorization. */
export function assessRecordingMatch(a:RecordingMatchInput,b:RecordingMatchInput):MatchAssessment {
  const left=sourceLink(a.id),right=sourceLink(b.id);
  if(!left||!right)return reject("invalid-source");
  if(left.sourceId===right.sourceId)return {evidence:"same-source",reason:"identical-provider-key"};
  if(left.provider===right.provider)return reject("different-keys-in-same-provider");
  // User-owned files remain scoped to their owning profile; no public linking here.
  if(left.provider==="local"||right.provider==="local")return reject("profile-scoped-local-source");
  if(a.recordingKind!=="song"||b.recordingKind!=="song")return reject("unknown-or-non-song-kind");
  const ai=normalizeISRC(a.isrc),bi=normalizeISRC(b.isrc);
  if((a.isrc!==undefined&&!ai)||(b.isrc!==undefined&&!bi))return reject("invalid-isrc");
  if(ai&&bi&&ai!==bi)return reject("conflicting-isrc");
  const title=normalized(a.title),artist=normalized(a.artist);
  // Keep version suffixes and punctuation; do not strip remix/live/cover markers.
  if(!known(title)||!known(artist)||title!==normalized(b.title)||artist!==normalized(b.artist))
    return reject("title-or-artist-conflict");
  const ad=durationSeconds(a.duration),bd=durationSeconds(b.duration);
  if(ad===null||bd===null)return reject("missing-duration");
  const durationDelta=Math.abs(ad-bd);
  if(durationDelta>2)return reject("duration-conflict");
  return {evidence:ai&&bi?"isrc-candidate":"metadata-candidate",
    reason:ai&&bi?"matching-isrc-and-metadata":"matching-title-artist-duration",durationDelta};
}

/** Rank only explicitly supplied candidates, bounded to 500 inputs. Never resolve streams. */
export function findRecordingCandidates(anchor:RecordingMatchInput,tracks:readonly RecordingMatchInput[]):RecordingCandidate[]{
  const candidates=new Map<string,RecordingCandidate>();
  for(const track of tracks.slice(0,500)){
    const assessment=assessRecordingMatch(anchor,track);
    if(assessment.evidence!=="isrc-candidate"&&assessment.evidence!=="metadata-candidate")continue;
    const source=sourceLink(track.id)!;
    const prior=candidates.get(source.sourceId);
    if(!prior||prior.assessment.evidence==="metadata-candidate"&&assessment.evidence==="isrc-candidate")
      candidates.set(source.sourceId,{source,assessment});
  }
  return [...candidates.values()].sort((a,b)=>
    Number(b.assessment.evidence==="isrc-candidate")-Number(a.assessment.evidence==="isrc-candidate")||
    (a.assessment.durationDelta??0)-(b.assessment.durationDelta??0)||
    (a.source.sourceId<b.source.sourceId?-1:a.source.sourceId>b.source.sourceId?1:0));
}
