import {mayTryOpenAudio} from "./gatewayErrors.ts";
import type { Track } from "../api/ytmusic.ts";
import { isAddonTrackId, isArchiveTrackId, isCommonsTrackId, isCatalogTrackId } from "./providerTrackId.ts";
import { transportCandidates, type PlaybackFormats, type TransportCandidate } from "./playbackRecovery.ts";

export type SearchMusicProvider = "ytmusic" | "internet_archive" | "wikimedia_commons" | "addon";
export type PlaybackProvider = SearchMusicProvider | "local";
export type PlaybackStage = "primary" | "catalog-only" | "open-audio" | "addon-refresh" | "dual-engine" | "dual-refresh";
type Kind = "audio" | "video";
type CatalogSearch = (query: string, signal?: AbortSignal) => Promise<Track[]>;
type CatalogPlayback = PlaybackFormats & { mode: string; status?:string; expiresInSeconds?:number|null };
type LocalRecording = { entry: { id: string; kind: Kind; mimeType: string }; blob: Blob };
type ResolverDeps = {
  isLocalId(id: string): boolean;
  openLocal(id: string, profileId: string): Promise<LocalRecording>;
  youtube: {
    search: CatalogSearch;
    playback(id: string, catalogOnly: boolean, signal?: AbortSignal): Promise<CatalogPlayback>;
    video(id: string, signal?: AbortSignal): Promise<CatalogPlayback>;
    openAudio(id: string, signal?: AbortSignal): Promise<CatalogPlayback>;
  };
  addon?: {search:CatalogSearch;playback(id:string,signal?:AbortSignal):Promise<CatalogPlayback>};
  commons: {search:CatalogSearch; playback(id:string, signal?:AbortSignal):Promise<CatalogPlayback>};
  archive: {
    search: (query: string, signal?: AbortSignal, publicDomainOnly?: boolean) => Promise<Track[]>;
    playback(id: string, signal?: AbortSignal): Promise<CatalogPlayback>;
  };
};
type ResolveRequest = {
  id: string; profileId: string; mode: Kind; stage?: PlaybackStage; signal?: AbortSignal;
  canDecode(kind: Kind, mime: string): boolean;
};
type ResolvedPlayback = {
  provider: SearchMusicProvider; mode: Kind; options: TransportCandidate[];
  stage: PlaybackStage; expiresAt?:number;
} | { provider: "local"; mode: Kind; recording: LocalRecording; stage: "primary" };

/** Conservative expiry from the beginning of resolution, not receipt time. */
function expiry(info:CatalogPlayback,startedAt:number,options:readonly TransportCandidate[]):{expiresAt?:number}{
  const ttl=info.expiresInSeconds;
  const times=options.flatMap(source=>typeof source.expiresAt==="number"&&Number.isSafeInteger(source.expiresAt)?[source.expiresAt]:[]);
  if(typeof ttl==="number"&&Number.isFinite(ttl)&&ttl>0)times.push(startedAt+Math.min(ttl,86400)*1000);
  return times.length?{expiresAt:Math.min(...times)}:{};
}

/** Route by provider-owned ID; never send Archive or local IDs to YouTube. */
export function createMusicProviderRouter(deps: ResolverDeps) {
  return {
    async search(provider: SearchMusicProvider, query: string, signal?: AbortSignal, publicDomainOnly = false) {
      signal?.throwIfAborted();
      const results=await (provider==="addon"?(deps.addon?.search(query,signal)??Promise.resolve([])):
        provider==="wikimedia_commons"?deps.commons.search(query,signal):
        provider==="internet_archive"?deps.archive.search(query,signal,publicDomainOnly):deps.youtube.search(query,signal));
      // A provider may finish after navigation has already aborted the search.
      signal?.throwIfAborted();
      return results;
    },
    async resolve({id, profileId, mode, stage = "primary", signal, canDecode}: ResolveRequest): Promise<ResolvedPlayback> {
      signal?.throwIfAborted();
      const startedAt=Date.now();
      if (deps.isLocalId(id)) {
        const recording = await deps.openLocal(id, profileId);
        signal?.throwIfAborted();
        if (recording.entry.id !== id)
          throw new Error("Local media identity mismatch.");
        if (!canDecode(recording.entry.kind, recording.entry.mimeType))
          throw new Error("This device cannot decode the selected local media format.");
        return {provider:"local", mode:recording.entry.kind, recording, stage:"primary"};
      }
      if(isAddonTrackId(id)){
        if(mode!=="audio"||!deps.addon)throw new Error("This music source is not configured for playback.");
        const info=await deps.addon.playback(id,signal);
        signal?.throwIfAborted();
        const options=transportCandidates(info,canDecode,mode);
        return {provider:"addon",mode,options,stage:stage==="addon-refresh"?"addon-refresh":"primary",...expiry(info,startedAt,options)};
      }
      if (isArchiveTrackId(id) || isCommonsTrackId(id)) {
        if (mode === "video") throw new Error("This open recording is audio-only.");
        const commons=isCommonsTrackId(id);
        const info = await (commons?deps.commons:deps.archive).playback(id, signal);
        signal?.throwIfAborted();
        const options=transportCandidates(info,canDecode,mode);
        return {provider:commons?"wikimedia_commons":"internet_archive", mode, options, stage:"primary",...expiry(info,startedAt,options)};
      }
      if (!isCatalogTrackId(id) || stage==="addon-refresh") throw new Error("Invalid track");
      // BitChord SourceResolver treats a failed source as a recovery opportunity.
      // Here only explicit transient upstream failures may enter the existing
      // independently rights-checked open-audio route, never access or quota errors.
      const catalogPlayback=async(catalogOnly:boolean)=>{
        try{return await deps.youtube.playback(id,catalogOnly,signal);}
        catch(error){
          signal?.throwIfAborted();
          if(!mayTryOpenAudio(error))throw error;
          return {mode:"unavailable"} as CatalogPlayback;
        }
      };
      let info = mode === "video" ? await deps.youtube.video(id, signal)
        : stage === "open-audio" ? await deps.youtube.openAudio(id, signal)
        : await catalogPlayback(stage === "catalog-only");
      signal?.throwIfAborted();
      let options = transportCandidates(info, canDecode, mode);
      const dualResult=()=>["APPROVED_LINKED_STREAM_ATTEMPT","LINKED_SOURCES_UNAVAILABLE","DUAL_ENGINE_UNMAPPED"].includes(info.status ?? "");
      const dualStage=stage==="dual-refresh"?"dual-refresh":"dual-engine";
      if (mode === "audio" && (dualResult()||stage==="dual-refresh")) {
        // Refresh is allowed only within the linked engine, never legacy media.
        return {provider:"ytmusic",mode,options:dualResult()?options:[],stage:dualStage,...expiry(info,startedAt,dualResult()?options:[])};
      }
      if (mode === "audio" && stage === "primary" && info.mode === "publisher_audio" && !options.length) {
        info = await catalogPlayback(true);
        signal?.throwIfAborted();
        options = transportCandidates(info, canDecode, mode);
        stage = "catalog-only";
        if(dualResult())return {provider:"ytmusic",mode,options,stage:"dual-engine",...expiry(info,startedAt,options)};
      }
      // A metadata result without a decodable audio transport is not playable.
      // Try the existing rights-checked, exact-recording lookup once before
      // reporting unavailability. Never silently switch to video or another song.
      if (mode === "audio" && stage !== "open-audio" && !options.length) {
        info = await deps.youtube.openAudio(id, signal);
        signal?.throwIfAborted();
        options = transportCandidates(info, canDecode, mode);
        stage = "open-audio";
        if(dualResult())return {provider:"ytmusic",mode,options,stage:"dual-engine",...expiry(info,startedAt,options)};
      }
      return {provider:"ytmusic", mode, options, stage,...expiry(info,startedAt,options)};
    },
  };
}

/** Escalate in one direction. Never repeat an exhausted stage or substitute an Archive/local recording. */
export function nextPlaybackStage(
  provider: PlaybackProvider, mode: Kind, stage: PlaybackStage, failed?: TransportCandidate,
): PlaybackStage | null {
  if (provider !== "ytmusic" || mode !== "audio" || stage === "open-audio" || stage === "dual-engine" || stage === "dual-refresh" ||
      failed?.credits?.sourceProvider === "internet_archive") return null;
  return stage === "primary" && failed?.credits ? "catalog-only" : "open-audio";
}

/** Convx-inspired recovery: one fresh resolution of the exact approved source ID.
 * Browser MediaError cannot establish an HTTP status. Never reinterpret a block
 * as a network failure or try a different recording/provider. */
export function addonRefreshStage(provider:PlaybackProvider, mode:Kind, stage:PlaybackStage,
  failure:{type:string;mediaFailure?:string}, candidate:TransportCandidate|undefined, now=Date.now()):PlaybackStage|null {
  const refresh=provider==="addon"&&stage==="primary"?"addon-refresh":
    provider==="ytmusic"&&stage==="dual-engine"?"dual-refresh":null;
  if(!refresh||mode!=="audio"||failure.type!=="ERROR"||candidate?.mode!=="audio")return null;
  const expired=typeof candidate.expiresAt==="number"&&Number.isSafeInteger(candidate.expiresAt)&&candidate.expiresAt<=now;
  return expired||failure.mediaFailure==="network"?refresh:null;
}
