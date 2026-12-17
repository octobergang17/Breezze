import { expect, it, vi } from 'vitest';
import { searchAddons, streamForKey } from './resolve';
import { useAddons, type AddonConfig } from './store';

const { call } = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/extension/bridge', () => ({ getBridge: () => ({ call }), waitForBridge: async () => ({ call }) }));

const response = (body: unknown, status = 200) => ({ status, body: JSON.stringify(body), headers: {}, authed: false });

function connect(id: string, resources: string[], stream: () => ReturnType<typeof response>) {
  const source: AddonConfig = {
    id, label: 'Test addon', baseUrl: `https://addon.example/${id}`, enabled: true,
    qualityOptions: [], pickedQuality: null, bitchordAuth: null,
  };
  useAddons.setState({ sources: [source] });
  call.mockClear();
  call.mockImplementation(async (_method: string, { url }: { url: string }) => {
    const path = new URL(url).pathname;
    if (path.endsWith('/manifest.json')) return response({ id, resources });
    if (path.endsWith('/search')) {
      return response({ tracks: [{ id: 'recording', title: 'The Song', streamURL: 'https://cdn.example/search-grant.mp3' }] });
    }
    return stream();
  });
}

it('does not fall back to a search URL after a stream endpoint denies access', async () => {
  connect('denied', ['search', 'stream'], () => response({ error: 'Access denied' }, 403));
  const [row] = await searchAddons('The Song');
  await expect(streamForKey(row!.key)).resolves.toBeNull();
  expect(call.mock.calls.some(([, { url }]) => new URL(url).pathname.endsWith('/stream/recording'))).toBe(true);
});

it('can still play row grants expressly offered by a public search-only addon', async () => {
  connect('search-only', ['search'], () => { throw new Error('No stream endpoint declared'); });
  const [row] = await searchAddons('The Song');
  await expect(streamForKey(row!.key)).resolves.toMatchObject({ url: 'https://cdn.example/search-grant.mp3' });
  expect(call.mock.calls.some(([, { url }]) => new URL(url).pathname.endsWith('/stream/recording'))).toBe(false);
});

it('rejects expired grants and requests a fresh grant on the next lookup', async () => {
  let nextExpiry = 1;
  connect('expiring', ['search', 'stream'], () => response({ url: 'https://cdn.example/stream.mp3', expiresAt: nextExpiry }));
  const [row] = await searchAddons('The Song');
  await expect(streamForKey(row!.key)).resolves.toBeNull();
  nextExpiry = 4_102_444_800;
  await expect(streamForKey(row!.key)).resolves.toMatchObject({ url: 'https://cdn.example/stream.mp3' });
  expect(call.mock.calls.filter(([, { url }]) => new URL(url).pathname.endsWith('/stream/recording'))).toHaveLength(2);
});
