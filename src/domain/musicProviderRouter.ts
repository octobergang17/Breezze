import type { Track } from "../api/ytmusic.ts";
import {canRecoverIndependentAudio} from "./gatewayErrors.ts";
import { isArchiveTrackId, isCommonsTrackId, isCatalogTrackId } from "./providerTrackId.ts";
import { transportCandidates, type PlaybackFormats, type TransportCandidate } from "./playbackRecovery.ts";

export type SearchMusicProvider = "ytmusic" | "internet_archive" | "wikimedia_commons";
export type PlaybackProvider = SearchMusicProvider | "local";
export type PlaybackStage = "primary" | "catalog-only" | "open-audio";
type Kind = "audio" | "video";
type CatalogSearch = (query: string, signal?: AbortSignal) => Promise<Track[]>;
type CatalogPlayback = PlaybackFormats & { mode: string; expiresInSeconds?:number|null };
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
function expiry(info:CatalogPlayback,startedAt:number):{expiresAt?:number}{
  const ttl=info.expiresInSeconds;
  if(typeof ttl!=="number"||!Number.isFinite(ttl)||ttl<=0)return {};
  return {expiresAt:startedAt+Math.min(ttl,86400)*1000};
}

/** Route by provider-owned ID; never send Archive or local IDs to YouTube. */
export function createMusicProviderRouter(deps: ResolverDeps) {
  return {
    search(provider: SearchMusicProvider, query: string, signal?: AbortSignal, publicDomainOnly = false) {
      signal?.throwIfAborted();
      if(provider==="wikimedia_commons")return deps.commons.search(query,signal);
      return provider === "internet_archive" ? deps.archive.search(query, signal, publicDomainOnly) : deps.youtube.search(query, signal);
    },
    async resolve({id, profileId, mode, stage = "primary", signal, canDecode}: ResolveRequest): Promise<ResolvedPlayback> {
      signal?.throwIfAborted();
      const startedAt=Date.now();
      if (deps.isLocalId(id)) {
        const recording = await deps.openLocal(id, profileId);
        signal?.throwIfAborted();
        if (!canDecode(recording.entry.kind, recording.entry.mimeType))
          throw new Error("This device cannot decode the selected local media format.");
        return {provider:"local", mode:recording.entry.kind, recording, stage:"primary"};
      }
      if (isArchiveTrackId(id) || isCommonsTrackId(id)) {
        if (mode === "video") throw new Error("This open recording is audio-only.");
        const commons=isCommonsTrackId(id);
        const info = await (commons?deps.commons:deps.archive).playback(id, signal);
        signal?.throwIfAborted();
        return {provider:commons?"wikimedia_commons":"internet_archive", mode, options:transportCandidates(info, canDecode, mode), stage:"primary",...expiry(info,startedAt)};
      }
      if (!isCatalogTrackId(id)) throw new Error("Invalid track");
      // The independent provider is allowed to recover a transient upstream
      // outage, not an authentication, permission, quota or malformed response.
      // Every attempt retains the same catalog ID and request cancellation.
      if(mode==="video"){
        const info=await deps.youtube.video(id,signal);
        signal?.throwIfAborted();
        return {provider:"ytmusic",mode,options:transportCandidates(info,canDecode,mode),stage,...expiry(info,startedAt)};
      }
      let primaryFailure:unknown;
      if(stage!=="open-audio"){
        const attempt=async(catalogOnly:boolean)=>{
          try{
            const info=await deps.youtube.playback(id,catalogOnly,signal);
            signal?.throwIfAborted();
            return info;
          }catch(error){
            signal?.throwIfAborted();
            if(!canRecoverIndependentAudio(error))throw error;
            primaryFailure=error;
            return null;
          }
        };
        let info=await attempt(stage==="catalog-only");
        let options=info?transportCandidates(info,canDecode,mode):[];
        if(info&&stage==="primary"&&info.mode==="publisher_audio"&&!options.length){
          stage="catalog-only";
          info=await attempt(true);
          options=info?transportCandidates(info,canDecode,mode):[];
        }
        if(info&&options.length)
          return {provider:"ytmusic",mode,options,stage,...expiry(info,startedAt)};
      }
      // One independent, rights-checked attempt. A metadata match alone is
      // not an authorization to stream; the gateway remains the authority.
      signal?.throwIfAborted();
      const info=await deps.youtube.openAudio(id,signal);
      signal?.throwIfAborted();
      const options=transportCandidates(info,canDecode,mode);
      if(!options.length&&primaryFailure)throw primaryFailure;
      return {provider:"ytmusic",mode,options,stage:"open-audio",...expiry(info,startedAt)};
    },
  };
}

/** Escalate in one direction. Never repeat an exhausted stage or substitute an Archive/local recording. */
export function nextPlaybackStage(
  provider: PlaybackProvider, mode: Kind, stage: PlaybackStage, failed?: TransportCandidate,
): PlaybackStage | null {
  if (provider !== "ytmusic" || mode !== "audio" || stage === "open-audio" ||
      failed?.credits?.sourceProvider === "internet_archive") return null;
  return stage === "primary" && failed?.credits ? "catalog-only" : "open-audio";
}
