import { resolveCommonsTrack,searchCommonsTracks,searchCommonsTracksPage } from "./commons";
import { createMusicProviderRouter } from "../domain/musicProviderRouter";
import { createUniversalCatalogGateway } from "../domain/universalCatalogGateway";
import { isOfflineMediaId, openLocalMedia } from "../offline/offlineMedia";
import {
  getOpenAudioPlayback, getOpenTrackPlayback, getPlayback,
  getPlaybackOrGuest, searchOpenTracks, searchSongs, searchSongsPage, searchOpenTracksPage, searchPublisherTracks, searchAddonTracks, searchAddonTracksPage, getAddonPlayback, addonConfigured,
  getExploreFeed, getHome, getChartFeed, getRelated, getLyrics, getQueueContext, getArtistDetail, getAlbumDetail, getProviderPlaylistDetail,
  getSongRadio, getMoodCategories, getMoodShelves, getArtistMore, searchCatalog, getSearchSuggestions, searchCatalogPage, searchTasteSeed,
} from "./ytmusic";

const providerRouter = createMusicProviderRouter({
  isLocalId:isOfflineMediaId,
  openLocal:openLocalMedia,
  youtube:{search:searchSongs, playback:getPlayback, video:getPlaybackOrGuest, openAudio:getOpenAudioPlayback},
  addon:{search:searchAddonTracks,playback:getAddonPlayback},
  commons:{search:searchCommonsTracks,playback:resolveCommonsTrack},
  archive:{search:searchOpenTracks, playback:getOpenTrackPlayback},
});

const gateway = createUniversalCatalogGateway(providerRouter,{
  ytmusic:searchSongsPage,internet_archive:searchOpenTracksPage,wikimedia_commons:searchCommonsTracksPage,addon:searchAddonTracksPage,
});

/** Provider-specific metadata is behind the same application gateway boundary.
 * Keep existing response types and request cancellation; no new network requests. */
export const musicProviders = {
  ...gateway,
  metadata: {
    searchPublisherTracks,addonConfigured,
    getExploreFeed, getHome, getChartFeed, getRelated, getLyrics, getQueueContext, getArtistDetail, getAlbumDetail, getProviderPlaylistDetail,
    getSongRadio, getMoodCategories, getMoodShelves, getArtistMore, searchCatalog, getSearchSuggestions, searchCatalogPage, searchTasteSeed,
  },
};
