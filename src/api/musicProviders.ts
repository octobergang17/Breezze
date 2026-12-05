import { resolveCommonsTrack,searchCommonsTracks } from "./commons";
import { createMusicProviderRouter } from "../domain/musicProviderRouter";
import { isOfflineMediaId, openLocalMedia } from "../offline/offlineMedia";
import {
  getOpenAudioPlayback, getOpenTrackPlayback, getPlayback,
  getPlaybackOrGuest, searchOpenTracks, searchSongs, searchExternalTracks, getExternalTrackPlayback,
} from "./ytmusic";

// Both client and gateway must explicitly opt in. Protected deployments stay unchanged.
export const publicExternalCatalogEnabled = import.meta.env?.VITE_BREEZZE_ENABLE_PUBLIC_EXTERNAL_CATALOG==="1";
export const musicProviders = createMusicProviderRouter({
  isLocalId:isOfflineMediaId,
  openLocal:openLocalMedia,
  youtube:{search:searchSongs, playback:getPlayback, video:getPlaybackOrGuest, openAudio:getOpenAudioPlayback},
  commons:{search:searchCommonsTracks,playback:resolveCommonsTrack},
  archive:{search:searchOpenTracks, playback:getOpenTrackPlayback},
  external:publicExternalCatalogEnabled?{search:searchExternalTracks,playback:getExternalTrackPlayback}:undefined,
});
