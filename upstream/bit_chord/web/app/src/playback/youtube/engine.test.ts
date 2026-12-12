// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';

const { streamForKey, player } = vi.hoisted(() => ({
  streamForKey: vi.fn(),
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
vi.mock('@/addons/resolve', () => ({ streamForKey, isAddonKey: (key: string) => key.startsWith('src:') }));
vi.mock('./innertube', () => ({}));
vi.mock('./resolver', () => ({ UnplayableError: class extends Error {} }));
vi.mock('./botguard', () => ({}));

import { YouTubeEngine } from './engine';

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
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it.each(['replaced', 'stopped'] as const)('ignores an addon grant that arrives after playback is %s', async (action) => {
  const { engine, onRecovered, onFatal, failStream } = await startAddon();
  const late = pendingGrant();
  streamForKey.mockReturnValueOnce(late.promise);
  failStream();
  expect(streamForKey).toHaveBeenLastCalledWith('src:test::old', { fresh: true });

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
