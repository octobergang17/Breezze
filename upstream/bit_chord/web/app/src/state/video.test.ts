// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { claimVideoSurface, useVideo } from './video';

afterEach(() => {
  useVideo.setState({ surfaces: 0, fullSurfaces: 0, videoId: null, heights: [], activeHeight: null });
});

describe('video surface modes', () => {
  it('tracks mini vs full surfaces separately so miniplayer stays capped until full screen claims', () => {
    const miniHost = document.createElement('div');
    const fullHost = document.createElement('div');

    const releaseMini = claimVideoSurface(miniHost, 'cover', 'mini');
    expect(useVideo.getState().surfaces).toBe(1);
    expect(useVideo.getState().fullSurfaces).toBe(0);

    const releaseFull = claimVideoSurface(fullHost, 'contain', 'full');
    expect(useVideo.getState().surfaces).toBe(2);
    expect(useVideo.getState().fullSurfaces).toBe(1);
    expect(fullHost.querySelector('video')).not.toBeNull();

    releaseFull();
    expect(useVideo.getState().surfaces).toBe(1);
    expect(useVideo.getState().fullSurfaces).toBe(0);
    expect(miniHost.querySelector('video')).not.toBeNull();

    releaseMini();
    expect(useVideo.getState().surfaces).toBe(0);
    expect(useVideo.getState().fullSurfaces).toBe(0);
    expect(miniHost.querySelector('video')).toBeNull();
  });

  it('keeps another surface alive when a previous claim is released twice', () => {
    const mini = document.createElement('div');
    const full = document.createElement('div');
    const releaseMini = claimVideoSurface(mini, 'cover', 'mini');
    const releaseFull = claimVideoSurface(full, 'contain', 'full');
    try {
      releaseMini();
      releaseMini();
      expect(useVideo.getState().surfaces).toBe(1);
      expect(useVideo.getState().fullSurfaces).toBe(1);
      expect(full.querySelector('video')).not.toBeNull();
      releaseFull();
      releaseFull();
      expect(useVideo.getState().surfaces).toBe(0);
      expect(useVideo.getState().fullSurfaces).toBe(0);
      expect(full.querySelector('video')).toBeNull();
    } finally {
      releaseFull();
      releaseMini();
    }
  });

  it('preserves the lower full-screen claim when the upper full-screen claim is cleaned twice', () => {
    const lower = document.createElement('div');
    const upper = document.createElement('div');
    const releaseLower = claimVideoSurface(lower, 'contain', 'full');
    const releaseUpper = claimVideoSurface(upper, 'cover', 'full');
    try {
      releaseUpper();
      releaseUpper();
      expect(useVideo.getState().surfaces).toBe(1);
      expect(useVideo.getState().fullSurfaces).toBe(1);
      expect(lower.querySelector('video')).not.toBeNull();
    } finally {
      releaseUpper();
      releaseLower();
    }
  });
});
