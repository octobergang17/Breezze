import type { SpotifyTrack } from '@bitchord/shared/bridge';
import { expect, it, vi } from 'vitest';
import type { Track } from '@/data/music/types';
import { matchToYouTube } from './api';

const { searchSongs } = vi.hoisted(() => ({ searchSongs: vi.fn() }));
vi.mock('@/data/music/api', () => ({ searchSongs }));
vi.mock('@/extension/bridge', () => ({ getBridge: () => null }));
vi.mock('@/extension/useSpotifyAuth', () => ({ isCurrentSpotifyCacheScope: () => false }));

const imported: SpotifyTrack = {
  id: 'imported', title: 'The Song', artist: 'Artist, Guest', album: 'Album', durationMs: 200_000, imageUrl: null,
};
const result: Track = {
  videoId: 'original', title: imported.title, artists: [{ id: null, name: 'Artist' }], album: null,
  durationSec: 202, explicit: false, thumbnail: null, index: null, plays: null,
};

it('does not use the first result when its recording identity does not match', async () => {
  searchSongs.mockResolvedValue([{ ...result, videoId: 'unrelated', title: 'Other song' }]);
  await expect(matchToYouTube(imported)).resolves.toBeNull();
});

it('rejects a cover with an overlapping guest credit and a remix', async () => {
  searchSongs.mockResolvedValue([
    { ...result, videoId: 'cover', artists: [{ id: null, name: 'Cover Artist' }, { id: null, name: 'Guest' }] },
    { ...result, videoId: 'remix', title: 'The Song (Remix)' },
  ]);
  await expect(matchToYouTube({ ...imported, id: 'cover-item' })).resolves.toBeNull();
});

it('selects the corroborated recording when a different version ranks first in search', async () => {
  searchSongs.mockResolvedValue([{ ...result, videoId: 'live', title: 'The Song (Live)' }, result]);
  await expect(matchToYouTube({ ...imported, id: 'another-item' })).resolves.toEqual(result);
});
