import {recordingMatchCandidates,type RecordingEvidence} from "./recordingMatching.ts";
import type {Track} from "../api/ytmusic.ts";
import {catalogDurationSeconds} from "./catalogDuration.ts";
import type {CommonsCursor} from "../api/commons.ts";
import {rankAudioCandidates,type AudioQualityRequest,type TransportCandidate} from "./playbackRecovery.ts";
import type {createMusicProviderRouter,PlaybackProvider,SearchMusicProvider} from "./musicProviderRouter.ts";
import {sourceLink,recordingIdForLegacy,sourceForRecording,type RecordingId,type SourceLink} from "./recordingIdentity.ts";
export {sourceLink,recordingIdForLegacy,sourceForRecording,type RecordingId,type SourceLink} from "./recordingIdentity.ts";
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
  addon?:(query:string,page:number,signal?:AbortSignal)=>Promise<NumberPage>;
  ytmusic:(query:string,page:number,signal?:AbortSignal)=>Promise<NumberPage>;
  internet_archive:(query:string,page:number,signal?:AbortSignal,publicDomainOnly?:boolean)=>Promise<NumberPage>;
  wikimedia_commons:(query:string,cursor:CommonsCursor|null,signal?:AbortSignal)=>Promise<CommonsPage>;
}
export function normalizeRecording(track:Track):BreezzeRecording|null{
  const source=sourceLink(track.id),id=recordingIdForLegacy(track.id);
  if(!source||!id||typeof track.title!=="string"||!track.title.trim()||typeof track.artist!=="string"||!track.artist.trim())return null;
  return {id,title:track.title,artist:track.artist,duration:track.duration,artwork:track.artwork,sources:[source]};
}
/** Convert actual catalog Track metadata into matching evidence. Do not infer
 * absent durations, recording kinds or ISRCs from titles or provider IDs. */
export function recordingEvidenceForTrack(track:Track):RecordingEvidence {
  const seconds=catalogDurationSeconds(track.duration);
  const durationMs=seconds===undefined?undefined:seconds*1000;
  return {id:track.id,title:track.title,artist:track.artist,kind:track.recordingKind,durationMs};
}
/** All search routes preserve the selected provider's opaque identity. */
function providerRows(provider:SearchMusicProvider,items:readonly Track[]):Track[]{
  const seen=new Set<string>();
  return items.filter(track=>{
    if(!track||sourceLink(track.id)?.provider!==provider||seen.has(track.id)||!normalizeRecording(track))return false;
    seen.add(track.id);
    return true;
  });
}
const capabilities=(id:PlaybackProvider):CapabilityFlags=>({
  discovery:id!=="local",audio:"resolve-per-recording",
  video:id==="ytmusic"||id==="local"?"resolve-per-recording":"unsupported",
  offline:id==="local"?"user-owned":"grant-required",local:id==="local"
});
/** A single gateway for the active song search and playback paths. The existing
 * provider router remains the authority for per-recording media resolution. */
export function createUniversalCatalogGateway(router:Router,pages:SearchAdapters){
  const ids:PlaybackProvider[]=["ytmusic","internet_archive","wikimedia_commons","addon","local"];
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
    matchTrackCandidates(anchor:Track,items:readonly Track[]){
      if(anchor.recordingKind!=="song")return [];
      return recordingMatchCandidates(recordingEvidenceForTrack(anchor),
        items.slice(0,500).filter(t=>t.recordingKind==="song").map(recordingEvidenceForTrack));
    },
    capabilities:(provider:PlaybackProvider)=>adapters.get(provider)?.capabilities,
    async search(provider:SearchMusicProvider,query:string,signal?:AbortSignal,publicDomainOnly=false){
      const rows=await router.search(provider,query,signal,publicDomainOnly);
      signal?.throwIfAborted();
      return providerRows(provider,rows);
    },
    async searchNumberPage(provider:"ytmusic"|"internet_archive"|"addon",query:string,page:number,signal?:AbortSignal,publicDomainOnly=false){
      signal?.throwIfAborted();
      if(!Number.isSafeInteger(page)||page<1)throw new Error("Invalid search page");
      const result=await (provider==="addon"?(pages.addon?.(query,page,signal)??Promise.resolve({items:[],nextPage:null})):provider==="ytmusic"?pages.ytmusic(query,page,signal):pages.internet_archive(query,page,signal,publicDomainOnly));
      signal?.throwIfAborted();
      return {...result,items:providerRows(provider,result.items),
        nextPage:Number.isSafeInteger(page+1)&&result.nextPage===page+1?page+1:null};
    },
    async searchCommonsPage(query:string,cursor:CommonsCursor|null,signal?:AbortSignal){
      signal?.throwIfAborted();const result=await pages.wikimedia_commons(query,cursor,signal);
      signal?.throwIfAborted();
      return {...result,items:providerRows("wikimedia_commons",result.items)};
    },
    async resolve(input:ResolveInput & {codecConfidence?:(mime:string)=>""|"maybe"|"probably";quality?:AudioQualityRequest}):Promise<Resolved>{
      input.signal?.throwIfAborted();
      const source=sourceForRecording(input.id)??sourceLink(input.id);
      if(!source)throw new Error("Invalid track");
      const adapter=adapters.get(source.provider);
      if(!adapter)throw new Error("Provider not configured");
      const {codecConfidence,quality,...request}=input;
      const result=await adapter.resolve({...request,id:source.sourceId});
      if(result.provider==="local"||result.mode!=="audio"||(!codecConfidence&&!quality))return result;
      return {...result,options:rankAudioCandidates(result.options,codecConfidence??(()=>"maybe"),quality)};
    },
  };
}
