import type {PlaybackProvider} from "./musicProviderRouter.ts";
import {isAddonTrackId,isArchiveTrackId,isCommonsTrackId,isCatalogTrackId} from "./providerTrackId.ts";

export type RecordingId = `brz:v1:${PlaybackProvider}:${string}`;
export interface SourceLink {provider:PlaybackProvider;sourceId:string}
const LOCAL=/^local:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function sourceLink(id:unknown):SourceLink|null{
  if(typeof id!=="string")return null;
  const provider=LOCAL.test(id)?"local":isAddonTrackId(id)?"addon":isArchiveTrackId(id)?"internet_archive":isCommonsTrackId(id)?"wikimedia_commons":isCatalogTrackId(id)?"ytmusic":null;
  return provider?{provider,sourceId:id}:null;
}
/** Reversible source-anchored seed identity. No cross-source equivalence is implied. */
export function recordingIdForLegacy(id:unknown):RecordingId|null{
  const source=sourceLink(id);return source?`brz:v1:${source.provider}:${source.sourceId}`:null;
}
export function sourceForRecording(id:unknown):SourceLink|null{
  if(typeof id!=="string"||id.length>200)return null;
  const match=/^brz:v1:([^:]+):(.+)$/.exec(id);
  if(!match)return null;
  const source=sourceLink(match[2]);
  return source&&source.provider===match[1]?source:null;
}

/** Recompute the canonical identifier; never trust imported identity claims. */
export function withRecordingIdentity<T extends {id:string;recordingId?:RecordingId}>(track:T):T {
  const id=recordingIdForLegacy(track.id);
  if(!id)return track;
  return track.recordingId===id?track:{...track,recordingId:id};
}
