// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/config', () => ({ config: { partyServerUrl: 'https://presence.example.test' } }));
vi.mock('@/desktop', () => ({ desktop: null }));

import { startLivePresence, usePresenceSettings } from './livePresence';

describe('Breezze optional live presence', () => {
  afterEach(() => {
    usePresenceSettings.getState().setEnabled(false);
    localStorage.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('does not contact the service without opt-in', () => {
    usePresenceSettings.getState().setEnabled(false);
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    startLivePresence()();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('closes on cleanup and never schedules a late heartbeat', async () => {
    vi.useFakeTimers();
    usePresenceSettings.getState().setEnabled(true);
    let resolveOpen!: (value: Response) => void;
    const pending = new Promise<Response>((resolve) => { resolveOpen = resolve; });
    const fetch = vi.fn().mockReturnValueOnce(pending).mockResolvedValue(new Response('{}'));
    vi.stubGlobal('fetch', fetch);
    const stop = startLivePresence();
    expect(fetch).toHaveBeenCalledTimes(1);
    stop();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetch.mock.calls[1]![1].body).open).toBe(false);
    resolveOpen(new Response('{"intervalSec":60}'));
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
