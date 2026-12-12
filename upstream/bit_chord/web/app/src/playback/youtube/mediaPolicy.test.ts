import { expect, it, vi } from 'vitest';
import type { Innertube } from 'youtubei.js/web';

const { mint, getInnertube, getSignedInnertube } = vi.hoisted(() => ({
  mint: vi.fn(),
  getInnertube: vi.fn(),
  getSignedInnertube: vi.fn(),
}));

vi.mock('./botguard', () => ({ botguard: { mint } }));
vi.mock('./innertube', () => ({ getInnertube, getSignedInnertube }));

import { fetchTrackAudio } from '@/playback/automix/fetchAudio';
import { playerRequest, resolvePlayer, UnplayableError } from './resolver';

it('blocks signed and anonymous raw media requests before token or provider access', async () => {
  const execute = vi.fn();
  const yt = { actions: { execute } } as unknown as Innertube;

  await expect(resolvePlayer(yt, 'catalog-id')).rejects.toBeInstanceOf(UnplayableError);
  await expect(resolvePlayer(yt, 'catalog-id', new Set(), true)).rejects.toBeInstanceOf(UnplayableError);
  await expect(playerRequest(yt, 'catalog-id', 'YTMUSIC')).rejects.toBeInstanceOf(UnplayableError);
  expect(mint).not.toHaveBeenCalled();
  expect(execute).not.toHaveBeenCalled();
});

it('rejects AutoMix raw media analysis before starting either provider session', async () => {
  await expect(fetchTrackAudio('catalog-id', undefined, { premium: true })).rejects.toBeInstanceOf(UnplayableError);
  expect(getInnertube).not.toHaveBeenCalled();
  expect(getSignedInnertube).not.toHaveBeenCalled();
});
