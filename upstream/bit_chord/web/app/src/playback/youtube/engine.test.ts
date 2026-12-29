// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';

const { streamForKey, addonStreamFor, getInnertube, host, player } = vi.hoisted(() => ({
  streamForKey: vi.fn(),
  addonStreamFor: vi.fn(),
  getInnertube: vi.fn(),
  host: { desktop: false },
  player: {
    configure: vi.fn(),
    attach: vi.fn(),
    getNetworkingEngine: vi.fn(),
    addEventListener: vi.fn(),
    unload: vi.fn(),
    load: vi.fn(),
    seekRange: () => ({ end: 200 }),
    getVariantTracks: () => [],
  },
}));

vi.mock('shaka-player/dist/shaka-player.compiled', () => ({
  default: {
    Player: Object.assign(function () {
      return player;
    }, { isBrowserSupported: () => true }),
    polyfill: { installAll: vi.fn() },
    net: {
      NetworkingEngine: { registerScheme: vi.fn(), PluginPriority: { FALLBACK: 1 } },
      HttpFetchPlugin: { parse: vi.fn() },
    },
    util: { Error: class extends Error { static Severity = { CRITICAL: 2 }; } },
  },
}));
vi.mock('@/addons/resolve', () => ({ streamForKey, addonStreamFor, isAddonKey: (key: string) => key.startsWith('src:') }));
vi.mock('@/config', () => ({ config: host }));
vi.mock('./innertube', () => ({ getInnertube }));
vi.mock('./botguard', () => ({}));

import { YouTubeEngine } from './engine';
import { AddonAccessDenied } from '@/addons/client';

function grant(url: string) {
  return { url, transport: null, sourceName: 'Addon', durationSec: 200, configId: 'test', format: { codec: 'mp3' } };
}

function pendingGrant() {
  let resolve!: (value: ReturnType<typeof grant>) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<ReturnType<typeof grant>>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

async function startAddon() {
  const audio = document.createElement('audio');
  vi.stubGlobal('HTMLMediaElement', { HAVE_FUTURE_DATA: 3 });
  Object.defineProperty(audio, 'readyState', { value: 3 });
  const engine = new YouTubeEngine(audio);
  const onRecovered = vi.fn();
  const onFatal = vi.fn();
  engine.onRecovered = onRecovered;
  engine.onFatal = onFatal;
  streamForKey.mockResolvedValue(grant('https://cdn.example/old.mp3'));
  await engine.load('src:test::old', { autoplay: false });
  const errorListener = player.addEventListener.mock.calls[0]![1] as (event: { detail: unknown }) => void;
  const failStream = () => errorListener({ detail: { severity: 2 } });
  return { engine, onRecovered, onFatal, failStream };
}

afterEach(() => {
  host.desktop = false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it.each(['replaced', 'stopped'] as const)('ignores an addon grant that arrives after playback is %s', async (action) => {
  const { engine, onRecovered, onFatal, failStream } = await startAddon();
  const late = pendingGrant();
  streamForKey.mockReturnValueOnce(late.promise);
  failStream();
  expect(streamForKey).toHaveBeenLastCalledWith('src:test::old', { fresh: true, signal: expect.anything() });

  if (action === 'replaced') {
    streamForKey.mockResolvedValue(grant('https://cdn.example/new.mp3'));
    await engine.load('src:test::new', { autoplay: false });
  } else {
    await engine.stop();
  }
  late.resolve(grant('https://cdn.example/late.mp3'));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(player.load.mock.calls.map(([url]) => url)).not.toContain('https://cdn.example/late.mp3');
  expect(onRecovered).not.toHaveBeenCalled();
  expect(onFatal).not.toHaveBeenCalled();
});

it('ignores a stale recovery failure without unloading the new recording', async () => {
  const { engine, onRecovered, onFatal, failStream } = await startAddon();
  const late = pendingGrant();
  streamForKey.mockReturnValueOnce(late.promise);
  failStream();
  streamForKey.mockResolvedValue(grant('https://cdn.example/new.mp3'));
  await engine.load('src:test::new', { autoplay: false });
  const unloads = player.unload.mock.calls.length;

  late.reject(new Error('Provider outage'));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(player.unload).toHaveBeenCalledTimes(unloads);
  expect(onRecovered).not.toHaveBeenCalled();
  expect(onFatal).not.toHaveBeenCalled();
});

it('retries a current addon recording once despite duplicate error callbacks', async () => {
  const { onRecovered, onFatal, failStream } = await startAddon();
  const fresh = pendingGrant();
  streamForKey.mockReturnValueOnce(fresh.promise);

  failStream();
  failStream();
  expect(streamForKey).toHaveBeenCalledTimes(2);
  fresh.resolve(grant('https://cdn.example/refreshed.mp3'));
  await vi.waitFor(() => expect(onRecovered).toHaveBeenCalledWith(expect.objectContaining({ videoId: 'src:test::old' })));
  expect(onFatal).not.toHaveBeenCalled();

  failStream();
  expect(onFatal).toHaveBeenCalledWith('src:test::old', expect.any(String), false);
  expect(streamForKey).toHaveBeenCalledTimes(2);
});

it('reports a discovery recording as unavailable without opening raw YouTube audio or video', async () => {
  const engine = new YouTubeEngine(document.createElement('audio'));

  await expect(engine.load('catalog-id')).rejects.toThrow('YouTube playback is unavailable');
  await expect(engine.load('catalog-id', { isVideo: true })).rejects.toThrow('YouTube playback is unavailable');
  await expect(engine.videoStream()).resolves.toBeNull();
  await engine.warm();

  expect(getInnertube).not.toHaveBeenCalled();
  expect(player.load).not.toHaveBeenCalled();
});

it('does not fall back to YouTube when Direct Source Stream receives an explicit provider refusal', async () => {
  host.desktop = true;
  const audio = document.createElement('audio');
  vi.stubGlobal('HTMLMediaElement', { HAVE_FUTURE_DATA: 3 });
  Object.defineProperty(audio, 'readyState', { value: 3 });
  const engine = new YouTubeEngine(audio);
  addonStreamFor.mockRejectedValue(new AddonAccessDenied('Subscription required'));

  await expect(engine.load('catalog-id', {
    autoplay: false,
    meta: { title: 'Recording', artist: 'Artist', durationSec: 200, album: null, artworkUrl: null },
  })).rejects.toThrow('Subscription required');

  expect(getInnertube).not.toHaveBeenCalled();
  expect(player.load).not.toHaveBeenCalled();
});

it('notifies the active fallback when a provider denial arrives after its wait deadline', async () => {
  const engine = new YouTubeEngine(document.createElement('audio'));
  const late = pendingGrant();
  addonStreamFor.mockReturnValueOnce(late.promise);
  const lookup = (engine as unknown as {
    lookUp(meta: { title: string; artist: string; album: string | null; durationSec: number | null }): {
      promise: Promise<unknown>;
      onDenied: ((error: AddonAccessDenied) => void) | null;
    };
  }).lookUp({ title: 'Recording', artist: 'Artist', album: null, durationSec: 200 });
  const onDenied = vi.fn();
  lookup.onDenied = onDenied;
  const refusal = new AddonAccessDenied('Subscription required');
  late.reject(refusal);
  await lookup.promise;
  expect(onDenied).toHaveBeenCalledWith(refusal);
});

it('waits for a configured desktop add-on instead of using the undocumented provider fallback', async () => {
  vi.useFakeTimers();
  host.desktop = true;
  const audio = document.createElement('audio');
  vi.stubGlobal('HTMLMediaElement', { HAVE_FUTURE_DATA: 3 });
  Object.defineProperty(audio, 'readyState', { value: 3 });
  const engine = new YouTubeEngine(audio);
  addonStreamFor.mockResolvedValue(grant('https://cdn.example/eligible.mp3'));

  const track = await engine.load('catalog-id', {
    autoplay: false,
    meta: { title: 'Recording', artist: 'Artist', durationSec: 200, album: null, artworkUrl: null },
  });

  expect(track).toMatchObject({ videoId: 'catalog-id', addon: { configId: 'test' } });
  expect(getInnertube).not.toHaveBeenCalled();
  expect(player.load).toHaveBeenCalledWith('bitchord-media://cdn.example/eligible.mp3', 0, 'audio/mpeg');
});

it('expires an explicit source lookup after 15 seconds without loading a late grant or substituting', async () => {
  vi.useFakeTimers();
  const engine = new YouTubeEngine(document.createElement('audio'));
  const late = pendingGrant();
  streamForKey.mockReturnValueOnce(late.promise);
  const failure = expect(engine.load('src:test::slow')).rejects.toThrow('no stream');
  await vi.advanceTimersByTimeAsync(15_000);
  await failure;
  expect(streamForKey.mock.calls[0]![1].signal.aborted).toBe(true);
  late.resolve(grant('https://cdn.example/too-late.mp3'));
  await vi.advanceTimersByTimeAsync(0);
  expect(player.load).not.toHaveBeenCalled();
  expect(addonStreamFor).not.toHaveBeenCalled();
  expect(getInnertube).not.toHaveBeenCalled();
});
