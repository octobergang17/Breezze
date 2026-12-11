// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/state/player', () => ({
  getPlayhead: vi.fn(),
  pauseForSleep: vi.fn(),
  setSleepGain: vi.fn(),
  setStopAfterTrack: vi.fn(),
  usePlayer: { getState: () => ({ nowPlaying: null }) },
}));
vi.mock('@/playback/trackLog', () => ({ trackLog: { i: vi.fn() } }));

import { pauseForSleep } from '@/state/player';
import { cancelSleepTimer, clampCustom, setCustomMinutes, setSleepFadeOut, startSleepTimer, useSleepTimer } from './sleepTimer';

describe('Breezze sleep timer', () => {
  afterEach(() => {
    cancelSleepTimer();
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('supports five-minute steps up to twelve hours and rejects non-finite durations', () => {
    for (let minutes = 5; minutes <= 720; minutes += 5) expect(clampCustom(minutes)).toBe(minutes);
    expect(clampCustom(33)).toBe(35);
    expect(clampCustom(-1)).toBe(5);
    expect(clampCustom(1000)).toBe(720);
    expect(clampCustom(NaN)).toBe(90);
    expect(clampCustom(Infinity)).toBe(90);
  });

  it('normalizes the actual running timer, not just the custom picker', () => {
    vi.useFakeTimers();
    startSleepTimer(-1);
    expect(useSleepTimer.getState().endsAt).toBe(Date.now() + 5 * 60_000);
    vi.advanceTimersByTime(5 * 60_000);
    expect(pauseForSleep).toHaveBeenCalledTimes(1);
    expect(useSleepTimer.getState().endsAt).toBeNull();
    startSleepTimer(NaN);
    expect(useSleepTimer.getState().endsAt).toBe(Date.now() + 90 * 60_000);
  });

  it('keeps preferences usable when browser storage is denied', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage denied'); });
    expect(() => setCustomMinutes(720)).not.toThrow();
    expect(() => setSleepFadeOut(false)).not.toThrow();
    expect(useSleepTimer.getState().customMinutes).toBe(720);
    expect(useSleepTimer.getState().fadeOut).toBe(false);
  });
});
