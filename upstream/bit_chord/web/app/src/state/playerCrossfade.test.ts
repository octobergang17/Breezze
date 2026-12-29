// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { bindOfflineMedia, getAudio, pauseForSleep, setPartyHooks, usePlayer } from './player';

afterEach(() => setPartyHooks(null));

const { stopped, nextLoad } = vi.hoisted(() => ({ stopped: vi.fn(), nextLoad: vi.fn<() => Promise<void>>() }));
vi.mock('@/playback/youtube/videoDeck', () => ({ followVideo: vi.fn() }));
vi.mock('@/playback/youtube/engine', () => ({
  YouTubeEngine: class {
    constructor(readonly audio: HTMLAudioElement) {
      let paused = true;
      Object.defineProperties(audio, {
        duration: { get: () => 100 },
        currentTime: { get: () => 98 },
        paused: { get: () => paused },
      });
      audio.pause = () => {
        paused = true;
        audio.dispatchEvent(new Event('pause'));
      };
      audio.play = async () => {
        paused = false;
        audio.dispatchEvent(new Event('playing'));
      };
    }
    async load(videoId: string) {
      void this.audio.play();
      if (videoId === 'second') await nextLoad();
      return { videoId, author: 'Artist', thumbnails: [], durationSec: 100 };
    }
    async stop() {
      stopped(this.audio);
      this.audio.pause();
    }
  },
}));

const tracks = ['first', 'second'].map((videoId) => ({
  videoId, title: videoId, artists: [], album: null, thumbnail: null,
  explicit: false, durationSec: 100, index: null, plays: null,
}));

it.each(['sleep', 'offline'] as const)('cancels a pending crossfade on %s without advancing the queue', async (reason) => {
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => { finish = resolve; });
  nextLoad.mockReturnValueOnce(pending);
  usePlayer.setState({ crossfadeSec: 4, preferMusicOnly: false, automix: false, autoplay: false, shuffle: false });
  usePlayer.getState().playTracks(tracks, 0, { title: 'Test', type: 'other' });
  await vi.waitFor(() => expect(usePlayer.getState().status).toBe('playing'));
  const front = getAudio()!;
  stopped.mockClear();
  front.dispatchEvent(new Event('timeupdate'));
  expect(nextLoad).toHaveBeenCalled();
  const local = document.createElement('audio');
  const release = bindOfflineMedia(local);
  try {
    if (reason === 'sleep') pauseForSleep();
    else local.dispatchEvent(new Event('play'));
    finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(stopped).toHaveBeenCalledTimes(1);
    expect(getAudio()).toBe(front);
    expect(front.paused).toBe(true);
    expect(usePlayer.getState()).toMatchObject({ status: 'paused', index: 0 });
  } finally { release(); }
});

it('publishes sleep pauses and offline handoffs through Listen Together transport hooks', async () => {
  const onIntent = vi.fn();
  const onLockedTransport = vi.fn(() => false);
  setPartyHooks({ onIntent, onLockedTransport, shouldDeferPlay: () => false, inParty: () => true });
  usePlayer.setState({ crossfadeSec: 0, preferMusicOnly: false, automix: false, autoplay: false, shuffle: false });
  usePlayer.getState().playTracks(tracks, 0, { title: 'Test', type: 'other' });
  await vi.waitFor(() => expect(usePlayer.getState().status).toBe('playing'));
  onIntent.mockClear();
  onLockedTransport.mockClear();

  pauseForSleep();
  expect(onLockedTransport).toHaveBeenCalledWith(false);
  expect(onIntent).toHaveBeenCalledTimes(1);

  const local = document.createElement('audio');
  const release = bindOfflineMedia(local);
  try {
    onIntent.mockClear();
    onLockedTransport.mockClear();
    local.dispatchEvent(new Event('play'));
    expect(onLockedTransport).toHaveBeenCalledWith(false);
    expect(onIntent).toHaveBeenCalledTimes(1);
  } finally {
    release();
  }
});

it('keeps a locked listener pause local instead of publishing a host transport intent', async () => {
  const onIntent = vi.fn();
  const onLockedTransport = vi.fn(() => true);
  setPartyHooks({ onIntent, onLockedTransport, shouldDeferPlay: () => false, inParty: () => true });
  usePlayer.setState({ crossfadeSec: 0, preferMusicOnly: false, automix: false, autoplay: false, shuffle: false });
  usePlayer.getState().playTracks(tracks, 0, { title: 'Test', type: 'other' });
  await vi.waitFor(() => expect(usePlayer.getState().status).toBe('playing'));
  onIntent.mockClear();
  onLockedTransport.mockClear();

  pauseForSleep();

  expect(onLockedTransport).toHaveBeenCalledWith(false);
  expect(onIntent).not.toHaveBeenCalled();
});

it('stops the outgoing deck and pauses the incoming one during a running crossfade', async () => {
  nextLoad.mockResolvedValueOnce(undefined);
  usePlayer.setState({ crossfadeSec: 4, preferMusicOnly: false, automix: false, autoplay: false, shuffle: false });
  usePlayer.getState().playTracks(tracks, 0, { title: 'Test', type: 'other' });
  await vi.waitFor(() => expect(usePlayer.getState().status).toBe('playing'));
  const outgoing = getAudio()!;
  stopped.mockClear();
  outgoing.dispatchEvent(new Event('timeupdate'));
  await vi.waitFor(() => expect(usePlayer.getState().index).toBe(1));
  pauseForSleep();
  expect(stopped).toHaveBeenCalledWith(outgoing);
  expect(getAudio()!.paused).toBe(true);
  expect(outgoing.paused).toBe(true);
  expect(usePlayer.getState().status).toBe('paused');
});
