// @vitest-environment happy-dom
import { openDB } from 'idb';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/config', () => ({ config: { partyServerUrl: 'https://presence.example.test' } }));
vi.mock('@/desktop', () => ({ desktop: null }));
vi.mock('idb', () => ({ openDB: vi.fn() }));

import { startLivePresence, usePresenceSettings } from './livePresence';

const ID_KEY = 'breezze:presence-id';
const ENABLED_KEY = 'breezze:presence-enabled';

describe('Breezze optional live presence', () => {
  let stopPresence: (() => void) | undefined;

  afterEach(() => {
    stopPresence?.();
    stopPresence = undefined;
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.mocked(openDB).mockReset();
    usePresenceSettings.getState().setEnabled(false);
    localStorage.clear();
  });

  it('waits for an explicit opt-in before contacting the service or creating an ID', () => {
    const fetch = vi.fn().mockResolvedValue(new Response('{}'));
    vi.stubGlobal('fetch', fetch);
    stopPresence = startLivePresence();
    expect(fetch).not.toHaveBeenCalled();
    expect(localStorage.getItem(ID_KEY)).toBeNull();

    usePresenceSettings.getState().setEnabled(true);
    expect(localStorage.getItem(ENABLED_KEY)).toBe('1');
    expect(fetch).toHaveBeenCalledTimes(1);
    const request = fetch.mock.calls[0]![1] as RequestInit;
    expect(JSON.parse(request.body as string)).toEqual({
      id: localStorage.getItem(ID_KEY),
      sessionId: expect.any(String),
      platform: 'browser',
      open: true,
    });
    expect(request.credentials).toBe('omit');
  });

  it.each(['corrupt-id', '00000000-0000-0000-0000-000000000000'])('repairs invalid legacy installation ID %s', (invalid) => {
    vi.stubGlobal('indexedDB', undefined);
    vi.stubGlobal('navigator', {});
    const fetch = vi.fn().mockImplementation(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetch);
    localStorage.setItem(ID_KEY, invalid);
    stopPresence = startLivePresence();
    expect(fetch).not.toHaveBeenCalled();
    usePresenceSettings.getState().setEnabled(true);
    const id = localStorage.getItem(ID_KEY);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(id).not.toBe(invalid);
    const opened = JSON.parse(fetch.mock.calls[0]![1].body);
    expect(opened.id).toBe(id);
    usePresenceSettings.getState().setEnabled(false);
    expect(JSON.parse(fetch.mock.calls[1]![1].body)).toEqual({ ...opened, open: false });
  });

  it('replaces a corrupt IndexedDB identity with a valid existing legacy UUID', async () => {
    vi.stubGlobal('indexedDB', {});
    const legacy = '93ee206d-6292-4657-bda6-292faf215bf0';
    localStorage.setItem(ID_KEY, legacy);
    const store = { get: vi.fn().mockResolvedValue('invalid'), put: vi.fn().mockResolvedValue(undefined) };
    const transaction = { store, done: Promise.resolve(), abort: vi.fn() };
    const database = { transaction: vi.fn().mockReturnValue(transaction), close: vi.fn() };
    vi.mocked(openDB).mockResolvedValue(database as unknown as Awaited<ReturnType<typeof openDB>>);
    const fetch = vi.fn().mockImplementation(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetch);
    stopPresence = startLivePresence();
    usePresenceSettings.getState().setEnabled(true);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    expect(store.put).toHaveBeenCalledWith(legacy, ID_KEY);
    expect(JSON.parse(fetch.mock.calls[0]![1].body).id).toBe(legacy);
  });

  it('cancels a pending open synchronously on revoke and never schedules a late heartbeat', async () => {
    vi.useFakeTimers();
    let resolveOpen!: (value: Response) => void;
    const pending = new Promise<Response>((resolve) => { resolveOpen = resolve; });
    const fetch = vi.fn().mockReturnValueOnce(pending).mockResolvedValue(new Response('{}'));
    vi.stubGlobal('fetch', fetch);
    stopPresence = startLivePresence();
    usePresenceSettings.getState().setEnabled(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    usePresenceSettings.getState().setEnabled(false);
    expect(localStorage.getItem(ENABLED_KEY)).toBe('0');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0]![1].signal.aborted).toBe(true);
    expect(JSON.parse(fetch.mock.calls[1]![1].body).open).toBe(false);
    expect(fetch.mock.calls[1]![1].keepalive).toBe(true);
    resolveOpen(new Response('{"intervalSec":60}'));
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('times out a hung heartbeat and retries only while consent remains active', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockImplementationOnce((_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
      }),
    ).mockImplementation(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetch);
    stopPresence = startLivePresence();
    usePresenceSettings.getState().setEnabled(true);
    const first = fetch.mock.calls[0]![1] as RequestInit;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(first.signal!.aborted).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(330_001);
    expect(fetch).toHaveBeenCalledTimes(2);
    usePresenceSettings.getState().setEnabled(false);
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(fetch.mock.calls.map((call) => JSON.parse(call[1].body).open)).toEqual([true, true, false]);
  });

  it('stops all presence work when a different tab revokes consent', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockImplementation(async () => new Response('{"intervalSec":60}'));
    vi.stubGlobal('fetch', fetch);
    usePresenceSettings.getState().setEnabled(true);
    stopPresence = startLivePresence();
    await vi.advanceTimersByTimeAsync(0);

    localStorage.setItem(ENABLED_KEY, '0');
    window.dispatchEvent(new StorageEvent('storage', {
      key: ENABLED_KEY,
      newValue: '0',
      storageArea: localStorage,
    }));
    expect(usePresenceSettings.getState().enabled).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetch.mock.calls[1]![1].body).open).toBe(false);
    window.dispatchEvent(new Event('pageshow'));
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('closes on page hide and on disposal without adding duplicate or late heartbeats', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockImplementation(async () => new Response('{"intervalSec":60}'));
    vi.stubGlobal('fetch', fetch);
    usePresenceSettings.getState().setEnabled(true);
    const stop = startLivePresence();
    stopPresence = stop;
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('pageshow'));
    window.dispatchEvent(new Event('pageshow'));
    stop();
    window.dispatchEvent(new Event('pageshow'));
    await vi.advanceTimersByTimeAsync(3_600_000);
    const events = fetch.mock.calls.map((call) => JSON.parse(call[1].body));
    expect(events.map((event) => event.open)).toEqual([true, false, true, false]);
    expect(events[1].sessionId).toBe(events[0].sessionId);
    expect(events[2].sessionId).not.toBe(events[0].sessionId);
    expect(events[3].sessionId).toBe(events[2].sessionId);
  });

  it('does not initialize or send a close when consent is revoked while waiting for the installation lock', () => {
    let begin!: () => void;
    const request = vi.fn((_name: string, _options: LockOptions, acquired: () => void) => {
      begin = acquired;
      return Promise.resolve();
    });
    vi.stubGlobal('navigator', { locks: { request } });
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    stopPresence = startLivePresence();

    usePresenceSettings.getState().setEnabled(true);
    const signal = request.mock.calls[0]![1].signal;
    expect(request.mock.calls[0]![0]).toBe(ID_KEY);
    expect(fetch).not.toHaveBeenCalled();
    expect(localStorage.getItem(ID_KEY)).toBeNull();
    // The write in another tab can precede its storage event in this document.
    localStorage.setItem(ENABLED_KEY, '0');
    begin();
    expect(signal?.aborted).toBe(true);
    expect(usePresenceSettings.getState().enabled).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    expect(localStorage.getItem(ID_KEY)).toBeNull();
  });

  it('recovers from denied IndexedDB and Web Locks and preserves its installation ID', async () => {
    vi.stubGlobal('indexedDB', {});
    vi.mocked(openDB).mockRejectedValue(new DOMException('Storage unavailable', 'SecurityError'));
    const request = vi.fn().mockRejectedValue(new DOMException('Lock unavailable', 'NotAllowedError'));
    vi.stubGlobal('navigator', { locks: { request } });
    const fetch = vi.fn().mockImplementation(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetch);
    stopPresence = startLivePresence();
    usePresenceSettings.getState().setEnabled(true);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    const id = localStorage.getItem(ID_KEY);
    expect(id).toBeTruthy();
    const { sessionId } = JSON.parse(fetch.mock.calls[0]![1].body);
    expect(sessionId).toBeTruthy();
    usePresenceSettings.getState().setEnabled(false);
    expect(fetch.mock.calls.map((call) => JSON.parse(call[1].body))).toEqual([
      { id, sessionId, platform: 'browser', open: true }, { id, sessionId, platform: 'browser', open: false },
    ]);
  });

  it('does not create an ID or send presence after revocation during database open', async () => {
    vi.stubGlobal('indexedDB', {});
    let opened!: (value: Awaited<ReturnType<typeof openDB>>) => void;
    vi.mocked(openDB).mockReturnValue(new Promise((resolve) => { opened = resolve; }));
    const database = { transaction: vi.fn(), close: vi.fn() };
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    stopPresence = startLivePresence();

    usePresenceSettings.getState().setEnabled(true);
    expect(openDB).toHaveBeenCalledOnce();
    usePresenceSettings.getState().setEnabled(false);
    opened(database as unknown as Awaited<ReturnType<typeof openDB>>);
    await vi.waitFor(() => expect(database.close).toHaveBeenCalledOnce());

    expect(database.transaction).not.toHaveBeenCalled();
    expect(localStorage.getItem(ID_KEY)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('falls back after a stalled database open and closes the late database without changing identity', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('indexedDB', {});
    vi.stubGlobal('navigator', {});
    let opened!: (value: Awaited<ReturnType<typeof openDB>>) => void;
    vi.mocked(openDB).mockReturnValue(new Promise((resolve) => { opened = resolve; }));
    const database = { transaction: vi.fn(), close: vi.fn() };
    const fetch = vi.fn().mockImplementation(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetch);
    stopPresence = startLivePresence();
    usePresenceSettings.getState().setEnabled(true);
    await vi.advanceTimersByTimeAsync(2_999);
    expect(fetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    const identity = JSON.parse(fetch.mock.calls[0]![1].body);
    opened(database as unknown as Awaited<ReturnType<typeof openDB>>);
    await vi.advanceTimersByTimeAsync(0);
    expect(database.close).toHaveBeenCalledOnce();
    expect(database.transaction).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
    usePresenceSettings.getState().setEnabled(false);
    expect(JSON.parse(fetch.mock.calls[1]![1].body)).toEqual({ ...identity, open: false });
  });

  it('falls back from a stalled Web Lock and ignores late acquisition', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('indexedDB', undefined);
    let acquired!: () => void;
    const request = vi.fn((_name: string, _options: LockOptions, callback: () => void) => {
      acquired = callback;
      return new Promise<void>(() => {});
    });
    vi.stubGlobal('navigator', { locks: { request } });
    const fetch = vi.fn().mockImplementation(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetch);
    stopPresence = startLivePresence();
    usePresenceSettings.getState().setEnabled(true);
    const lockSignal = request.mock.calls[0]![1].signal;
    await vi.advanceTimersByTimeAsync(3_000);
    expect(lockSignal?.aborted).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    acquired();
    expect(fetch).toHaveBeenCalledTimes(1);
    usePresenceSettings.getState().setEnabled(false);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('cancels the identity deadline when consent is revoked before a stalled lock resolves', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('indexedDB', undefined);
    const request = vi.fn(() => new Promise<void>(() => {}));
    vi.stubGlobal('navigator', { locks: { request } });
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    stopPresence = startLivePresence();
    usePresenceSettings.getState().setEnabled(true);
    usePresenceSettings.getState().setEnabled(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetch).not.toHaveBeenCalled();
    expect(localStorage.getItem(ID_KEY)).toBeNull();
  });

  it('keeps consent and an installation ID for this document when storage is blocked', () => {
    const unavailable = () => { throw new DOMException('Storage unavailable', 'SecurityError'); };
    vi.stubGlobal('localStorage', { getItem: unavailable, setItem: unavailable });
    const fetch = vi.fn().mockImplementation(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetch);
    stopPresence = startLivePresence();
    expect(fetch).not.toHaveBeenCalled();

    usePresenceSettings.getState().setEnabled(true);
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('pageshow'));
    usePresenceSettings.getState().setEnabled(false);
    const messages = fetch.mock.calls.map((call) => JSON.parse(call[1].body));
    expect(messages.map((message) => message.open)).toEqual([true, false, true, false]);
    expect(new Set(messages.map((message) => message.id))).toEqual(new Set([messages[0].id]));
  });
});
