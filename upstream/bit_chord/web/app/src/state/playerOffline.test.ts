// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { bindOfflineMedia, usePlayer } from './player';
import { cancelSleepTimer, setSleepFadeOut, sleepAfterThisSong, startSleepTimer, useSleepTimer } from '@/playback/sleepTimer';

afterEach(() => {
  cancelSleepTimer();
  usePlayer.setState({ volume: 1, muted: false, status: 'idle' });
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it.each(['audio', 'video'] as const)('applies volume, mute and timer expiry to offline %s', (kind) => {
  vi.useFakeTimers();
  usePlayer.setState({ volume: 0.7, muted: true });
  const element = document.createElement(kind);
  const pause = vi.spyOn(element, 'pause');
  const release = bindOfflineMedia(element);
  try {
    expect(element.volume).toBe(0);
    usePlayer.getState().toggleMute();
    expect(element.volume).toBeCloseTo(0.7);
    usePlayer.getState().setVolume(0.4);
    expect(element.volume).toBeCloseTo(0.4);
    setSleepFadeOut(true);
    startSleepTimer(5);
    vi.advanceTimersByTime(285_000);
    expect(element.volume).toBeCloseTo(0.4 * Math.SQRT1_2);
    vi.advanceTimersByTime(15_000);
    expect(pause).toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(element.volume).toBeCloseTo(0.4);
  } finally { release(); }
});

it('uses the active offline timeline and clears after-track sleep at natural completion', () => {
  vi.useFakeTimers();
  const element = document.createElement('audio');
  vi.spyOn(element, 'duration', 'get').mockReturnValue(75);
  vi.spyOn(element, 'currentTime', 'get').mockReturnValue(60);
  const release = bindOfflineMedia(element);
  try {
    element.dispatchEvent(new Event('play'));
    setSleepFadeOut(true);
    sleepAfterThisSong();
    expect(element.volume).toBeCloseTo(Math.SQRT1_2);
    element.dispatchEvent(new Event('ended'));
    expect(useSleepTimer.getState().afterTrack).toBe(false);
  } finally { release(); }
});

it('pauses offline media when a catalog track loads and detaches the previous player', () => {
  const element = document.createElement('video');
  const pause = vi.spyOn(element, 'pause');
  const release = bindOfflineMedia(element);
  usePlayer.setState({ status: 'loading' });
  expect(pause).toHaveBeenCalledTimes(1);
  release();
  expect(pause).toHaveBeenCalledTimes(2);
  usePlayer.setState({ status: 'playing' });
  expect(pause).toHaveBeenCalledTimes(2);
});
