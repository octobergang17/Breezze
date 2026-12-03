/** Breezze's OS/browser media-control bridge.
 *
 * This exposes only already selected metadata and directs hardware/lock-screen
 * actions to the in-app player. It cannot create music rights, override
 * YouTube embed restrictions, or promise platform-native background audio.
 */
export interface MediaTrack {
  title: string;
  artist: string;
  artwork?: string | null;
}
export type MediaPhase = "idle" | "resolving" | "ready" | "playing" |
  "paused" | "buffering" | "ended" | "blocked" | "error";

export interface MediaTransportControls {
  play(): void;
  pause(): void;
  previous(): void;
  next(): void;
  seekTo(seconds: number): void;
  seekBackward(seconds: number): void;
  seekForward(seconds: number): void;
}

export function mediaMetadataFor(track: MediaTrack): MediaMetadataInit {
  const art = track.artwork;
  let artwork: MediaImage[] = [];
  if (art && art.length <= 2048) {
    try {
      const url = new URL(art);
      if (url.protocol === "https:" && !url.username && !url.password &&
          !url.hash && url.hostname) artwork = [{ src: url.href }];
    } catch { /* Do not put invalid artwork in lock-screen notifications. */ }
  }
  return {
    title: track.title.slice(0, 250),
    artist: track.artist.slice(0, 250),
    artwork,
  };
}
export function mediaPlaybackState(phase: MediaPhase): MediaSessionPlaybackState {
  if (phase === "playing") return "playing";
  if (phase === "paused" || phase === "buffering" || phase === "ready") return "paused";
  return "none";
}
export function mediaPosition(
  positionSeconds: number, durationSeconds: number | null,
): MediaPositionState | null {
  if (durationSeconds === null || !Number.isFinite(durationSeconds) ||
      durationSeconds <= 0 || !Number.isFinite(positionSeconds) ||
      positionSeconds < 0) return null;
  return {
    duration: durationSeconds,
    position: Math.min(positionSeconds, durationSeconds),
    playbackRate: 1,
  };
}
export function getMediaSession(): MediaSession | null {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator))
    return null;
  return navigator.mediaSession;
}
export function updateMediaSessionMetadata(
  media: MediaSession | null, track: MediaTrack | null,
): void {
  if (!media) return;
  try {
    if (!track) media.metadata = null;
    else if (typeof MediaMetadata !== "undefined")
      media.metadata = new MediaMetadata(mediaMetadataFor(track));
  } catch { /* Some WebViews do not support MediaMetadata. */ }
}
export function updateMediaSessionPosition(
  media: MediaSession | null, phase: MediaPhase,
  positionSeconds: number, durationSeconds: number | null,
): void {
  if (!media) return;
  try { media.playbackState = mediaPlaybackState(phase); } catch { /* Unsupported */ }
  const state = mediaPosition(positionSeconds, durationSeconds);
  if (state && typeof media.setPositionState === "function") {
    try { media.setPositionState(state); } catch { /* Unsupported */ }
  }
}
export function bindMediaSessionActions(
  media: MediaSession | null, controls: MediaTransportControls,
): () => void {
  if (!media || typeof media.setActionHandler !== "function") return () => {};
  const handlers: Partial<Record<MediaSessionAction, MediaSessionActionHandler>> = {
    play: () => controls.play(),
    pause: () => controls.pause(),
    stop: () => controls.pause(),
    previoustrack: () => controls.previous(),
    nexttrack: () => controls.next(),
    seekto: details => {
      if (typeof details.seekTime === "number") controls.seekTo(details.seekTime);
    },
    seekbackward: details => controls.seekBackward(details.seekOffset ?? 10),
    seekforward: details => controls.seekForward(details.seekOffset ?? 10),
  };
  const registered: MediaSessionAction[] = [];
  for (const [action, handler] of Object.entries(handlers) as
       [MediaSessionAction, MediaSessionActionHandler][]) {
    try {
      media.setActionHandler(action, handler);
      registered.push(action);
    } catch { /* Browser may support only a subset of actions. */ }
  }
  return () => {
    for (const action of registered) {
      try { media.setActionHandler(action, null); } catch { /* Unsupported */ }
    }
    try { media.playbackState = "none"; media.metadata = null; } catch { /* Unsupported */ }
  };
}
