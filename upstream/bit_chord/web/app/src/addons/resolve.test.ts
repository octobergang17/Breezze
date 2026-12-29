import { expect, it, vi } from 'vitest';
import { addonStreamFor, searchAddons, streamForKey } from './resolve';
import { AddonAccessDenied } from './client';
import { useAddons, type AddonConfig } from './store';

const { call } = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/extension/bridge', () => ({ getBridge: () => ({ call }), waitForBridge: async () => ({ call }) }));

const response = (body: unknown, status = 200) => ({ status, body: JSON.stringify(body), headers: {}, authed: false });
const searchRow = { id: 'recording', title: 'The Song', streamURL: 'https://cdn.example/search-grant.mp3' };

function connect(
  id: string,
  resources: string[],
  stream: () => ReturnType<typeof response>,
  downloadPolicy: () => boolean | undefined = () => undefined,
  search: () => unknown[] = () => [searchRow],
) {
  const source: AddonConfig = {
    id, label: 'Test addon', baseUrl: `https://addon.example/${id}`, enabled: true,
    qualityOptions: [], pickedQuality: null, bitchordAuth: null,
  };
  useAddons.setState({ sources: [source] });
  call.mockClear();
  call.mockImplementation(async (_method: string, { url }: { url: string }) => {
    const path = new URL(url).pathname;
    if (path.endsWith('/manifest.json')) return response({ id, resources, allowDownloads: downloadPolicy() });
    if (path.endsWith('/search')) {
      return response({ tracks: search() });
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

it('renews an expired search grant for the exact selected recording', async () => {
  let nextExpiry = 1;
  connect('expiring-search-grant', ['search'], () => { throw new Error('No stream endpoint declared'); },
    undefined, () => [{ ...searchRow, expiresAt: nextExpiry }]);
  const [row] = await searchAddons('original query');
  const key = row!.key;
  await expect(streamForKey(key)).resolves.toBeNull();
  nextExpiry = 4_102_444_800;
  await expect(streamForKey(key)).resolves.toMatchObject({ url: searchRow.streamURL });
  const queries = call.mock.calls.map(([, { url }]) => new URL(url)).filter((url) => url.pathname.endsWith('/search'));
  expect(queries.map((url) => url.searchParams.get('q'))).toEqual(['original query', 'original query', 'original query']);
});

it.each(['outage', 'missing row', 'missing grant'])('retries the selected recording after a refresh with %s', async (failure) => {
  let attempt = 0;
  const renewed = 'https://cdn.example/new-grant.mp3';
  connect('retry-' + failure, ['search'], () => { throw new Error('No stream endpoint declared'); },
    undefined, () => {
      attempt++;
      if (attempt === 1) return [{ ...searchRow, expiresAt: 1 }];
      if (attempt === 2) {
        if (failure === 'outage') throw new Error('Temporary outage');
        if (failure === 'missing row') return [{ ...searchRow, id: 'another-recording' }];
        return [{ id: 'recording', title: searchRow.title }];
      }
      return [{ ...searchRow, streamURL: renewed }];
    });
  const [row] = await searchAddons('original query');
  await expect(streamForKey(row!.key)).resolves.toBeNull();
  expect(attempt).toBe(2);
  await expect(streamForKey(row!.key)).resolves.toMatchObject({ url: renewed, trackId: 'recording' });
  expect(attempt).toBe(3);
  expect(call.mock.calls.some(([, { url }]) => url.includes('/stream/'))).toBe(false);
});

it.each([
  { trackId: 'another-recording' },
  { encrypted: true },
  { error: 'Not available' },
])('rejects restricted search grants (%o)', async (details) => {
  const id = `restricted-search-${Object.keys(details)[0]}`;
  connect(id, ['search'], () => { throw new Error('No stream endpoint declared'); },
    undefined, () => [{ ...searchRow, ...details }]);
  const [row] = await searchAddons('The Song');
  await expect(streamForKey(row!.key)).resolves.toBeNull();
});

it('uses current search grants when downloading and never saves another recording', async () => {
  let tracks: unknown[] = [searchRow];
  connect('search-download', ['search'], () => { throw new Error('No stream endpoint declared'); },
    () => true, () => tracks);
  const [row] = await searchAddons('The Song');
  const key = row!.key;

  tracks = [{ ...searchRow, allowDownloads: false }];
  await expect(streamForKey(key, { download: true })).resolves.toBeNull();
  tracks = [{ ...searchRow, id: 'another-recording' }];
  await expect(streamForKey(key, { download: true })).resolves.toBeNull();
  tracks = [{ ...searchRow, mimeType: 'application/dash+xml' }];
  await expect(streamForKey(key, { download: true })).resolves.toBeNull();
  tracks = [{ ...searchRow, streamURL: 'https://cdn.example/current-grant.mp3' }];
  await expect(streamForKey(key, { download: true })).resolves.toMatchObject({ url: 'https://cdn.example/current-grant.mp3' });
  expect(call.mock.calls.some(([, { url }]) => new URL(url).pathname.includes('/stream/'))).toBe(false);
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

it('rejects a stream grant whose recording differs from the selected row', async () => {
  let grant: unknown = { url: 'https://cdn.example/stream.mp3', track: { id: 'another-recording' } };
  connect('wrong-recording', ['search', 'stream'], () => response(grant));
  const [row] = await searchAddons('The Song');
  const key = row!.key;
  await expect(streamForKey(key, { fresh: true })).resolves.toBeNull();

  grant = { url: 'https://cdn.example/stream.mp3', trackId: 'another-recording', track: { id: 'recording' } };
  await expect(streamForKey(key, { fresh: true })).resolves.toBeNull();

  grant = { url: 'https://cdn.example/stream.mp3', trackId: 'recording', track: { id: 'recording' } };
  await expect(streamForKey(key, { fresh: true })).resolves.toMatchObject({ trackId: 'recording' });
});

it('tries the next enabled provider after the preferred provider returns a different recording', async () => {
  const sources: AddonConfig[] = ['primary', 'secondary'].map((id) => ({
    id, label: id, baseUrl: `https://addon.example/${id}`, enabled: true,
    qualityOptions: [], pickedQuality: null, bitchordAuth: null,
  }));
  useAddons.setState({ sources, playFromAddons: true });
  call.mockImplementation(async (_method: string, { url }: { url: string }) => {
    const [, source, endpoint] = new URL(url).pathname.split('/');
    if (endpoint === 'manifest.json') return response({ id: source, resources: ['search', 'stream'] });
    if (endpoint === 'search') return response({ tracks: [{ id: 'recording', title: 'The Song', artist: 'The Artist', duration: 200 }] });
    return response({ url: `https://cdn.example/${source}.flac`, track: { id: source === 'primary' ? 'wrong' : 'recording' } });
  });

  await expect(addonStreamFor({ title: 'The Song', artist: 'The Artist', durationSec: 200 })).resolves.toMatchObject({
    configId: 'secondary', trackId: 'recording', url: 'https://cdn.example/secondary.flac',
  });
});

it('checks the current manifest before downloading and keeps permitted streaming available', async () => {
  let allowed: boolean | undefined;
  connect('download-policy', ['search', 'stream'], () => response({ url: 'https://cdn.example/track.mp3' }), () => allowed);
  const [row] = await searchAddons('The Song');
  const key = row!.key;
  await expect(streamForKey(key, { download: true })).resolves.toBeNull();
  expect(call.mock.calls.some(([, { url }]) => new URL(url).pathname.includes('/stream/'))).toBe(false);

  allowed = true;
  await expect(streamForKey(key, { download: true })).resolves.toMatchObject({ url: 'https://cdn.example/track.mp3' });
  allowed = false;
  await expect(streamForKey(key, { download: true })).resolves.toBeNull();
  await expect(streamForKey(key)).resolves.toMatchObject({ url: 'https://cdn.example/track.mp3' });
});

it.each([
  ['recording restriction', { url: 'https://cdn.example/track.mp3', allowDownloads: false }],
  ['manifest URL', { url: 'https://cdn.example/track.m3u8' }],
  ['manifest MIME type', { url: 'https://cdn.example/opaque', mimeType: 'application/dash+xml' }],
] as const)('filters a download with a %s even when the addon allows downloads', async (name, grant) => {
  connect(name.replaceAll(' ', '-'), ['search', 'stream'], () => response(grant), () => true);
  const [row] = await searchAddons('The Song');
  await expect(streamForKey(row!.key, { download: true })).resolves.toBeNull();
});

it('refuses a saved row after the listener disables its source', async () => {
  connect('disabled', ['search', 'stream'], () => response({ url: 'https://cdn.example/track.mp3' }), () => true);
  const [row] = await searchAddons('The Song');
  useAddons.setState({ sources: useAddons.getState().sources.map((source) => ({ ...source, enabled: false })) });
  await expect(streamForKey(row!.key)).resolves.toBeNull();
  await expect(streamForKey(row!.key, { download: true })).resolves.toBeNull();
  expect(call.mock.calls.some(([, { url }]) => new URL(url).pathname.includes('/stream/'))).toBe(false);
});

it('does not replay a cached search grant after editing the provider address', async () => {
  connect('edited', ['search'], () => response({}));
  const [row] = await searchAddons('The Song');
  useAddons.setState({ sources: [{ ...row!.source, baseUrl: 'https://other.example/catalog' }] });
  await expect(streamForKey(row!.key)).resolves.toBeNull();
});

const target = { title: 'The Song', artist: 'The Artist', durationSec: 200 };

function twoProviders(id: string, answer: (endpoint: string) => Promise<ReturnType<typeof response> | null>) {
  const sources = ['first', 'second'].map((name) => ({
    id: id + name, label: name, baseUrl: 'https://addon.example/' + name, enabled: true,
    qualityOptions: [], pickedQuality: null, bitchordAuth: null,
  }));
  useAddons.setState({ sources, playFromAddons: true });
  call.mockClear();
  call.mockImplementation(async (_method: string, { url }: { url: string }) => {
    if (_method === 'addon.saveSources') return {};
    const [, name, endpoint] = new URL(url).pathname.split('/');
    if (name === 'first') {
      const result = await answer(endpoint!);
      if (result) return result;
    }
    if (endpoint === 'manifest.json') return response({ id: name, resources: ['search', 'stream'] });
    if (endpoint === 'search') return response({ tracks: [{ id: 'recording', ...target, duration: 200 }] });
    return response({ url: 'https://cdn.example/' + name + '.flac' });
  });
}

it.each([
  ['manifest.json', 401], ['search', 403], ['stream', 451],
] as const)('stops automatic selection on %s denial (%i)', async (endpoint, status) => {
  twoProviders('denied-' + status, async (path) => path === endpoint ? response({}, status) : null);
  await expect(addonStreamFor(target)).rejects.toBeInstanceOf(AddonAccessDenied);
  if (endpoint === 'manifest.json') {
    expect(call.mock.calls.some(([, { url }]) => url?.includes('/first/search'))).toBe(false);
  }
});

it('allows an eligible equivalent after a temporary provider outage', async () => {
  twoProviders('outage', async (path) => path === 'stream' ? response({}, 503) : null);
  await expect(addonStreamFor(target)).resolves.toMatchObject({ configId: 'outagesecond' });
});

it('cancels a pending stream without selecting another provider or breaking shared calls', async () => {
  let complete!: (value: ReturnType<typeof response>) => void;
  let markStarted!: () => void;
  const pending = new Promise<ReturnType<typeof response>>((resolve) => { complete = resolve; });
  const started = new Promise<void>((resolve) => { markStarted = resolve; });
  twoProviders('abort', async (path) => {
    if (path !== 'stream') return null;
    markStarted();
    return pending;
  });
  const controller = new AbortController();
  const cancelled = addonStreamFor(target, controller.signal);
  const active = addonStreamFor(target);
  await started;
  controller.abort();
  const outcome = await Promise.race([cancelled, new Promise((resolve) => setTimeout(() => resolve('pending'), 100))]);
  complete(response({ url: 'https://cdn.example/first.flac' }));
  await expect(active).resolves.toMatchObject({ configId: 'abortfirst' });
  expect(outcome).toBeNull();
});

it.each([
  ['refusal', { error: 'Access denied' }],
  ['structured refusal', { error: { code: 403 } }],
  ['encrypted grant', { encrypted: 'widevine' }],
] as const)('stops automatic selection on HTTP 200 with %s', async (name, fields) => {
  twoProviders('body-' + name, async (path) => path === 'stream'
    ? response({ url: 'https://cdn.example/restricted.flac', ...fields }) : null);
  await expect(addonStreamFor(target)).rejects.toBeInstanceOf(AddonAccessDenied);
});

it.each([
  ['no URL', { error: 'Subscription required' }],
  ['encrypted URL', { streamURL: 'https://cdn.example/locked.mp3', encrypted: true }],
] as const)('honors a search-only refusal with %s for the matched recording', async (name, fields) => {
  twoProviders('search-' + name, async (path) => {
    if (path === 'manifest.json') return response({ id: 'first', resources: ['search'] });
    if (path === 'search') return response({ tracks: [{ id: 'recording', ...target, duration: 200, ...fields }] });
    return null;
  });
  await expect(addonStreamFor(target)).rejects.toBeInstanceOf(AddonAccessDenied);
});

it('does not cache a refusal after the provider grants access on a later request', async () => {
  let allowed = false;
  connect('new-grant', ['search', 'stream'], () => response(allowed
    ? { url: 'https://cdn.example/allowed.flac' }
    : { error: 'Subscription required' }));
  const [row] = await searchAddons('The Song');
  await expect(streamForKey(row!.key)).resolves.toBeNull();
  allowed = true;
  await expect(streamForKey(row!.key)).resolves.toMatchObject({ url: 'https://cdn.example/allowed.flac' });
});

it('rechecks a refused search-only row on a later play without falling back', async () => {
  let allowed = false;
  connect('new-search-grant', ['search'], () => { throw new Error('No stream endpoint declared'); },
    undefined, () => [allowed ? searchRow : { id: 'recording', title: 'The Song', error: 'Access denied' }]);
  const [row] = await searchAddons('The Song');
  await expect(streamForKey(row!.key)).resolves.toBeNull();
  allowed = true;
  await expect(streamForKey(row!.key)).resolves.toMatchObject({ url: searchRow.streamURL });
});

it('preserves a public grant with an explicitly empty error', async () => {
  connect('empty-error', ['search', 'stream'], () => response({ url: searchRow.streamURL, error: '  ' }));
  const [row] = await searchAddons('The Song');
  await expect(streamForKey(row!.key)).resolves.toMatchObject({ url: searchRow.streamURL });
});
