import type {Track} from "../api/ytmusic.ts";
import type {CommonsCursor} from "../api/commons.ts";
import type {TransportCandidate} from "./playbackRecovery.ts";
import type {createMusicProviderRouter,PlaybackProvider,SearchMusicProvider} from "./musicProviderRouter.ts";
import {isArchiveTrackId,isCommonsTrackId,isCatalogTrackId} from "./providerTrackId.ts";

export type RecordingId = `brz:v1:${PlaybackProvider}:${string}`;
export interface SourceLink {provider:PlaybackProvider;sourceId:string}
export interface BreezzeRecording {
  id:RecordingId; title:string; artist:string; duration?:string;
  artwork:string|null; sources:readonly SourceLink[];
}
export interface CapabilityFlags {
  discovery:boolean;audio:"resolve-per-recording"|"unsupported";video:"resolve-per-recording"|"unsupported";
  offline:"user-owned"|"grant-required";local:boolean;
}
export interface StreamHandle {recordingId:RecordingId;source:SourceLink;candidate:TransportCandidate}
type Router=ReturnType<typeof createMusicProviderRouter>;
type ResolveInput=Parameters<Router["resolve"]>[0];
type Resolved=Awaited<ReturnType<Router["resolve"]>>;
type NumberPage={items:Track[];nextPage:number|null};
type CommonsPage={items:Track[];nextCursor:CommonsCursor|null;retryPending:boolean};
export interface ProviderAdapter {
  id:PlaybackProvider;capabilities:CapabilityFlags;
  resolve(input:ResolveInput):Promise<Resolved>;
}
export interface SearchAdapters {
  ytmusic:(query:string,page:number,signal?:AbortSignal)=>Promise<NumberPage>;
  internet_archive:(query:string,page:number,signal?:AbortSignal,publicDomainOnly?:boolean)=>Promise<NumberPage>;
  wikimedia_commons:(query:string,cursor:CommonsCursor|null,signal?:AbortSignal)=>Promise<CommonsPage>;
}
const LOCAL=/^local:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function sourceLink(id:unknown):SourceLink|null{
  if(typeof id!=="string")return null;
  const provider=LOCAL.test(id)?"local":isArchiveTrackId(id)?"internet_archive":isCommonsTrackId(id)?"wikimedia_commons":isCatalogTrackId(id)?"ytmusic":null;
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
export function normalizeRecording(track:Track):BreezzeRecording|null{
  const source=sourceLink(track.id),id=recordingIdForLegacy(track.id);
  if(!source||!id||!track.title.trim()||!track.artist.trim())return null;
  return {id,title:track.title,artist:track.artist,duration:track.duration,artwork:track.artwork,sources:[source]};
}
const capabilities=(id:PlaybackProvider):CapabilityFlags=>({
  discovery:id!=="local",audio:"resolve-per-recording",
  video:id==="ytmusic"||id==="local"?"resolve-per-recording":"unsupported",
  offline:id==="local"?"user-owned":"grant-required",local:id==="local"
});
/** A single gateway for the active song search and playback paths. The existing
 * provider router remains the authority for per-recording media resolution. */
export function createUniversalCatalogGateway(router:Router,pages:SearchAdapters){
  const ids:PlaybackProvider[]=["ytmusic","internet_archive","wikimedia_commons","local"];
  const adapters=new Map<PlaybackProvider,ProviderAdapter>(ids.map(id=>[id,{
    id,capabilities:capabilities(id),resolve:async(input:ResolveInput)=>{
      const source=sourceLink(input.id);
      if(!source||source.provider!==id)throw new Error("Provider identity mismatch");
      const result=await router.resolve(input);
      input.signal?.throwIfAborted();
      if(result.provider!==id)throw new Error("Provider returned mismatched identity");
      return result;
    }
  }]));
  return {
    capabilities:(provider:PlaybackProvider)=>adapters.get(provider)?.capabilities,
    search:(provider:SearchMusicProvider,query:string,signal?:AbortSignal,publicDomainOnly=false)=>router.search(provider,query,signal,publicDomainOnly),
    async searchNumberPage(provider:"ytmusic"|"internet_archive",query:string,page:number,signal?:AbortSignal,publicDomainOnly=false){
      signal?.throwIfAborted();
      if(!Number.isSafeInteger(page)||page<1)throw new Error("Invalid search page");
      const result=await (provider==="ytmusic"?pages.ytmusic(query,page,signal):pages.internet_archive(query,page,signal,publicDomainOnly));
      signal?.throwIfAborted();return result;
    },
    async searchCommonsPage(query:string,cursor:CommonsCursor|null,signal?:AbortSignal){
      signal?.throwIfAborted();const result=await pages.wikimedia_commons(query,cursor,signal);
      signal?.throwIfAborted();return result;
    },
    async resolve(input:ResolveInput):Promise<Resolved>{
      input.signal?.throwIfAborted();
      const source=sourceForRecording(input.id)??sourceLink(input.id);
      if(!source)throw new Error("Invalid track");
      const adapter=adapters.get(source.provider);
      if(!adapter)throw new Error("Provider not configured");
      return adapter.resolve({...input,id:source.sourceId});
    },
  };
}
