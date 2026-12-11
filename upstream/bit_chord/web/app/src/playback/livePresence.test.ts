// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/config', () => ({ config: { partyServerUrl: 'https://presence.example.test' } }));
vi.mock('@/desktop', () => ({ desktop: null }));

import { startLivePresence, usePresenceSettings } from './livePresence';

const ID_KEY = 'breezze:presence-id';
const ENABLED_KEY = 'breezze:presence-enabled';

describe('Breezze optional live presence', () => {
  let stopPresence: (() => void) | undefined;

  afterEach(() => {
    stopPresence?.();
    stopPresence = undefined;
    usePresenceSettings.setState({ enabled: false });
    localStorage.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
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
      platform: 'browser',
      open: true,
    });
    expect(request.credentials).toBe('omit');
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
    expect(fetch.mock.calls.map((call) => JSON.parse(call[1].body).open)).toEqual([true, false, true, false]);
  });
});
