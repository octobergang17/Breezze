import type { Track } from "../api/ytmusic.ts";
import { isArchiveTrackId, isCommonsTrackId, isCatalogTrackId } from "./providerTrackId.ts";
import { transportCandidates, type PlaybackFormats, type TransportCandidate } from "./playbackRecovery.ts";

export type SearchMusicProvider = "ytmusic" | "internet_archive" | "wikimedia_commons";
export type PlaybackProvider = SearchMusicProvider | "local";
export type PlaybackStage = "primary" | "catalog-only" | "open-audio";
type Kind = "audio" | "video";
type CatalogSearch = (query: string, signal?: AbortSignal) => Promise<Track[]>;
type CatalogPlayback = PlaybackFormats & { mode: string; publisherVideo?: import("../api/ytmusic.ts").PublisherAudio; recording?: {title:string;artist:string} };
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
    video?(id:string,signal?:AbortSignal):Promise<CatalogPlayback>;
  };
};
type ResolveRequest = {
  id: string; profileId: string; mode: Kind; stage?: PlaybackStage; signal?: AbortSignal; linked?:boolean;
  canDecode(kind: Kind, mime: string): boolean;
};
type ResolvedPlayback = {
  provider: SearchMusicProvider; mode: Kind; options: TransportCandidate[];
  stage: PlaybackStage; recording?: {title:string;artist:string};
} | { provider: "local"; mode: Kind; recording: LocalRecording; stage: "primary" };

/** Route by provider-owned ID; never send Archive or local IDs to YouTube. */
export function createMusicProviderRouter(deps: ResolverDeps) {
  return {
    search(provider: SearchMusicProvider, query: string, signal?: AbortSignal, publicDomainOnly = false) {
      signal?.throwIfAborted();
      if(provider==="wikimedia_commons")return deps.commons.search(query,signal);
      return provider === "internet_archive" ? deps.archive.search(query, signal, publicDomainOnly) : deps.youtube.search(query, signal);
    },
    async resolve({id, profileId, mode, stage = "primary", signal, canDecode, linked=false}: ResolveRequest): Promise<ResolvedPlayback> {
      signal?.throwIfAborted();
      if (deps.isLocalId(id)) {
        const recording = await deps.openLocal(id, profileId);
        signal?.throwIfAborted();
        if (!canDecode(recording.entry.kind, recording.entry.mimeType))
          throw new Error("This device cannot decode the selected local media format.");
        return {provider:"local", mode:recording.entry.kind, recording, stage:"primary"};
      }
      if (isArchiveTrackId(id) || isCommonsTrackId(id)) {
        if (mode==="video") {
          if(!linked||!isArchiveTrackId(id)||!deps.archive.video)throw new Error("This open recording is audio-only.");
          const info=await deps.archive.video(id,signal);
          signal?.throwIfAborted();
          const video=info.publisherVideo;
          return {provider:"internet_archive",mode,stage:"primary",
            options:video&&canDecode("video",video.mimeType)?[{mode:"video",key:"licensed-video",stream:video,credits:video}]:[],
            ...(info.recording?{recording:info.recording}:{})};
        }
        const commons=isCommonsTrackId(id);
        const info = await (commons?deps.commons:deps.archive).playback(id, signal);
        signal?.throwIfAborted();
        return {provider:commons?"wikimedia_commons":"internet_archive", mode, options:transportCandidates(info, canDecode, mode), stage:"primary", ...(info.recording?{recording:info.recording}:{})};
      }
      if (!isCatalogTrackId(id)) throw new Error("Invalid track");
      let info = mode === "video" ? await deps.youtube.video(id, signal)
        : stage === "open-audio" ? await deps.youtube.openAudio(id, signal)
        : await deps.youtube.playback(id, stage === "catalog-only", signal);
      signal?.throwIfAborted();
      let options = transportCandidates(info, canDecode, mode);
      if (mode === "audio" && stage === "primary" && info.mode === "publisher_audio" && !options.length) {
        info = await deps.youtube.playback(id, true, signal);
        signal?.throwIfAborted();
        options = transportCandidates(info, canDecode, mode);
        stage = "catalog-only";
      }
      return {provider:"ytmusic", mode, options, stage};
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
