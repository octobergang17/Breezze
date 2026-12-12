import { afterEach, expect, it, vi } from 'vitest';
import type { Track } from '@/data/music/types';

const { addonStreamFor, streamForKey, save, fetchMedia } = vi.hoisted(() => ({
  addonStreamFor: vi.fn(),
  streamForKey: vi.fn(),
  save: vi.fn(),
  fetchMedia: vi.fn(),
}));

vi.mock('@/addons/resolve', () => ({
  addonStreamFor, streamForKey, isAddonKey: (key: string) => key.startsWith('src:'),
}));
vi.mock('@/desktop', () => ({ desktop: { downloads: { save } } }));
vi.mock('@/state/toast', () => ({ toast: vi.fn() }));

import { downloadTrack, useDownloads } from './download';

const track: Track = {
  videoId: 'catalog-id', title: 'Recording', artists: [{ name: 'Artist', id: null }], durationSec: 200,
  album: null, explicit: false, thumbnail: null, index: null, plays: null,
};

const authorizedGrant = {
  sourceName: 'Authorized addon', url: 'https://cdn.example/audio.mp3', transport: null, format: { codec: 'mp3' },
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it('does not fetch or save media when the catalog lookup returns no download grant', async () => {
  vi.stubGlobal('fetch', fetchMedia);
  addonStreamFor.mockResolvedValue(null);

  await downloadTrack(track);

  expect(addonStreamFor).toHaveBeenCalledWith(expect.objectContaining({ title: track.title }), undefined, { download: true });
  expect(fetchMedia).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  expect(useDownloads.getState().active).toEqual({});
});

it('saves a directly selected recording using its provider download grant', async () => {
  vi.stubGlobal('fetch', fetchMedia);
  streamForKey.mockResolvedValue(authorizedGrant);
  save.mockResolvedValue('/downloads/recording.mp3');
  const bytes = new Uint8Array([1, 2, 3]);
  fetchMedia.mockResolvedValue(new Response(bytes, { headers: { 'Content-Type': 'audio/mpeg' } }));
  const videoId = 'src:allowed::catalog-id';

  await downloadTrack({ ...track, videoId });

  expect(streamForKey).toHaveBeenCalledWith(videoId, { download: true });
  expect(fetchMedia).toHaveBeenCalledWith(authorizedGrant.url, { credentials: 'omit' });
  expect(save).toHaveBeenCalledWith('Artist - Recording', 'mp3', bytes);
  expect(useDownloads.getState().active).toEqual({});
});

it.each([
  { status: 206, mime: 'audio/mpeg' },
  { status: 200, mime: 'application/vnd.apple.mpegurl' },
])('does not save an incomplete or segmented response ($status $mime)', async ({ status, mime }) => {
  vi.stubGlobal('fetch', fetchMedia);
  addonStreamFor.mockResolvedValue(authorizedGrant);
  fetchMedia.mockResolvedValue(new Response('partial', { status, headers: { 'Content-Type': mime } }));

  await downloadTrack(track);

  expect(fetchMedia).toHaveBeenCalledOnce();
  expect(save).not.toHaveBeenCalled();
  expect(useDownloads.getState().active).toEqual({});
});
