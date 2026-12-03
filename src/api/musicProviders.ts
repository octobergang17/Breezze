import { resolveCommonsTrack,searchCommonsTracks } from "./commons";
import { createMusicProviderRouter } from "../domain/musicProviderRouter";
import { isOfflineMediaId, openLocalMedia } from "../offline/offlineMedia";
import {
  getOpenAudioPlayback, getOpenTrackPlayback, getOpenVideoPlayback, getPlayback,
  getPlaybackOrGuest, searchOpenTracks, searchSongs,
} from "./ytmusic";

export const musicProviders = createMusicProviderRouter({
  isLocalId:isOfflineMediaId,
  openLocal:openLocalMedia,
  youtube:{search:searchSongs, playback:getPlayback, video:getPlaybackOrGuest, openAudio:getOpenAudioPlayback},
  commons:{search:searchCommonsTracks,playback:resolveCommonsTrack},
  archive:{search:searchOpenTracks, playback:getOpenTrackPlayback,video:getOpenVideoPlayback},
});
