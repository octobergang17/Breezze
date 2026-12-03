import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { explainYoutubeEmbedError } from "../domain/youtubePlaybackAccess";
import { clampPlayerVolume } from "../domain/playerVolume";

/** This component uses the documented YouTube IFrame API.
 * No direct media fetching, proxy, download, crypto or media storage.
 */
interface YouTubePlayerInstance {
  destroy(): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlaybackRate?(): number;
  setVolume(value: number): void;
}
interface YouTubePlayerEvent {
  target: YouTubePlayerInstance;
  data?: number;
}
interface YouTubePlayerParameters {
  videoId: string;
  width: string;
  height: string;
  playerVars: { autoplay: number; controls: number; playsinline: number; origin?: string; start?: number };
  events: {
    onReady: (event: YouTubePlayerEvent) => void;
    onStateChange: (event: YouTubePlayerEvent) => void;
    onError: (event: YouTubePlayerEvent) => void;
    onAutoplayBlocked?: () => void;
  };
}
interface YouTubeNamespace {
  Player: new (element: HTMLElement, parameters: YouTubePlayerParameters) => YouTubePlayerInstance;
}
declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}
export type YouTubePlayerSignal =
  | { type: "READY" | "PLAYING" | "PAUSED" | "BUFFERING" }
  | { type: "ENDED"; completeAudioSeconds?: number }
  | { type: "SEEKING" }
  | { type: "POSITION"; seconds: number; durationSeconds?: number; playbackRate?: number }
  | { type: "BLOCKED" | "ERROR" | "AUTOPLAY_BLOCKED"; message: string; videoUnavailable?: boolean };

export interface YouTubePlayerHandle {
  releaseAudioTail?(): HTMLAudioElement | null;
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  setVolume(volume: number): void;
}
let pendingAPI: Promise<YouTubeNamespace> | null = null;
function obtainPlayerAPI(): Promise<YouTubeNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (pendingAPI) return pendingAPI;
  pendingAPI = new Promise<YouTubeNamespace>((resolve, reject) => {
    let settled = false;
    const previous = window.onYouTubeIframeAPIReady;
    const script = document.createElement("script");
    script.async = true;
    script.src = "https://www.youtube.com/iframe_api";
    script.dataset.breezzeYoutubePlayer = "true";
    const restore = () => {
      if (window.onYouTubeIframeAPIReady === readyCallback)
        window.onYouTubeIframeAPIReady = previous;
    };
    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      restore();
      script.remove();
      pendingAPI = null;
      reject(new Error(message));
    };
    const readyCallback = () => {
      try { previous?.(); } catch { /* Other script handlers cannot break Breezze. */ }
      if (settled || !window.YT?.Player) return;
      settled = true;
      window.clearTimeout(timeout);
      restore();
      pendingAPI = null;
      resolve(window.YT);
    };
    const timeout = window.setTimeout(() => fail("Video player took too long to load"), 12000);
    window.onYouTubeIframeAPIReady = readyCallback;
    // A failed/expired script must not make every later attempt time out.
    document.querySelector("script[data-breezze-youtube-player]")?.remove();
    script.onerror = () => fail("Video player script could not be loaded");
    document.head.appendChild(script);
  });
  return pendingAPI;
}
/** Start loading YouTube's player API alongside Breezze's video lookup. */
export function warmYouTubePlayer(): void {
  void obtainPlayerAPI().catch(() => { /* Mount retries the API load with player state handling. */ });
}
function validId(value: string): boolean { return /^[A-Za-z0-9_-]{11}$/.test(value); }

export const YouTubePlayer = forwardRef<YouTubePlayerHandle, {
  videoId: string;
  startSeconds?: number;
  volume?: number;
  onSignal: (signal: YouTubePlayerSignal) => void;
}>(function YouTubePlayer({ videoId, startSeconds = 0, volume = 100, onSignal }, ref) {
  const container = useRef<HTMLDivElement>(null);
  const player = useRef<YouTubePlayerInstance | null>(null);
  const canStart = useRef(true);
  const latestSignal = useRef(onSignal);
  latestSignal.current = onSignal;
  const latestVolume = useRef(volume);
  latestVolume.current = volume;
  useEffect(() => {
    try { player.current?.setVolume(clampPlayerVolume(volume)); }
    catch { /* Provider may not support volume before it is ready. */ }
  },[volume]);

  useImperativeHandle(ref, () => ({
    play: () => { if (canStart.current && !document.hidden) player.current?.playVideo(); },
    pause: () => player.current?.pauseVideo(),
    seek: seconds => {
      if (Number.isFinite(seconds) && seconds >= 0) {
        latestSignal.current({ type: "SEEKING" });
        player.current?.seekTo(seconds, true);
      }
    },
    setVolume: value => {
      try { player.current?.setVolume(clampPlayerVolume(value)); }
      catch { /* Provider not ready */ }
    },
  }), []);

  useEffect(() => {
    const element = container.current;
    if (!element || !validId(videoId)) {
      latestSignal.current({ type: "ERROR", message: "Invalid video ID" });
      return;
    }
    let abandoned = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    let readyTimer: ReturnType<typeof setTimeout> | null = null;
    let startupTimer: ReturnType<typeof setTimeout> | null = null;
    let didReady = false;
    let didPlay = false;
    let startWhenVisible = false;
    let bufferingTimer: ReturnType<typeof setTimeout> | undefined;
    const clearBuffering = () => { clearTimeout(bufferingTimer); bufferingTimer = undefined; };
    canStart.current = true;
    const tryStart = () => {
      if (startWhenVisible && didReady && canStart.current && !document.hidden && player.current) {
        startWhenVisible = false;
        player.current.playVideo();
      }
    };
    const pauseWhenHidden = () => {
      if (document.hidden) {
        if (didReady) player.current?.pauseVideo();
      } else tryStart();
    };
    const observer = new IntersectionObserver(([entry]) => {
      canStart.current = entry.intersectionRatio > 0.5;
      if (canStart.current) tryStart();
      else if (didReady) player.current?.pauseVideo();
    }, {threshold:[0,0.5,0.51,1]});
    observer.observe(element);
    document.addEventListener("visibilitychange", pauseWhenHidden);
    // A loaded script is not a ready player; a ready player is not audio.
    // Avoid an indefinitely spinning "Preparing playback" on native WebViews.
    readyTimer = setTimeout(() => {
      if (abandoned || didReady) return;
      latestSignal.current({
        type: "ERROR",
        message: "The player didn’t load. Retry or choose another recording.",
      });
    }, 18000);
    void obtainPlayerAPI().then(api => {
      if (abandoned) return;
      // The SDK replaces its mount node with an iframe. Keep React's
      // container intact across retries, track changes and StrictMode cleanup.
      const mount = document.createElement("div");
      element.replaceChildren(mount);
      const instance = new api.Player(mount, {
        videoId, width: "100%", height: "100%",
        playerVars: {
          autoplay: 1, controls: 1, playsinline: 1,
          ...(Number.isFinite(startSeconds) && startSeconds > 0 ? { start: Math.floor(startSeconds) } : {}),
          ...(window.location.protocol === "https:" || window.location.protocol === "http:"
            ? { origin: window.location.origin } : {}),
        },
        events: {
          onReady: event => {
            if (abandoned) return;
            didReady = true;
            if (readyTimer) clearTimeout(readyTimer);
            readyTimer = null;
            try { event.target.setVolume(clampPlayerVolume(latestVolume.current)); }
            catch { /* SDK may not support it on this device. */ }
            latestSignal.current({ type: "READY" });
            tryStart();
            // Some WebViews don't emit onAutoplayBlocked. A real PLAYING
            // event is still required before declaring sound/video started.
            startupTimer = setTimeout(() => {
              if (abandoned || didPlay || bufferingTimer || document.hidden) return;
              latestSignal.current({
                type: "AUTOPLAY_BLOCKED",
                message: "Playback hasn’t started. Press Play to continue.",
              });
            }, 12000);
            timer = setInterval(() => {
              if (!player.current) return;
              try {
                const seconds = player.current.getCurrentTime();
                const durationSeconds = player.current.getDuration();
                if (Number.isFinite(seconds) && seconds >= 0)
                  latestSignal.current({ type: "POSITION", seconds, durationSeconds, playbackRate: player.current.getPlaybackRate?.() || 1 });
              } catch { /* The provider may be temporarily unavailable. */ }
            }, 1000);
          },
          onStateChange: event => {
            if (abandoned) return;
            const mapping: Record<number, "PLAYING" | "PAUSED" | "BUFFERING" | "ENDED"> = {
              1: "PLAYING", 2: "PAUSED", 3: "BUFFERING", 0: "ENDED",
            };
            const state = event.data === undefined ? undefined : mapping[event.data];
            if (state === "BUFFERING" && !bufferingTimer) {
              bufferingTimer = setTimeout(() => {
                if (!abandoned) latestSignal.current({type:"ERROR", message:"The recording stopped loading. Retry or choose another version."});
              }, 25000);
            } else if (state && state !== "BUFFERING") clearBuffering();
            if (state === "PLAYING") {
              didPlay = true;
              if (startupTimer) clearTimeout(startupTimer);
              startupTimer = null;
            } else if (state === "PAUSED") {
              // Manual/provider pause is not evidence that autoplay failed.
              if (startupTimer) clearTimeout(startupTimer);
              startupTimer = null;
            }
            if (state) latestSignal.current({ type: state });
          },
          onError: event => {
            clearBuffering();
            if (startupTimer) clearTimeout(startupTimer);
            startupTimer = null;
            if (readyTimer) clearTimeout(readyTimer);
            readyTimer = null;
            if (!abandoned) latestSignal.current({
              type: "ERROR",
              message: explainYoutubeEmbedError(event.data),
              videoUnavailable: [100,101,150].includes(Number(event.data)),
            });
          },
          onAutoplayBlocked: () => {
            if (startupTimer) clearTimeout(startupTimer);
            startupTimer = null;
            if (!abandoned) latestSignal.current({
              type: "AUTOPLAY_BLOCKED", message: "Autoplay was blocked. Tap play to start music.",
            });
          },
        },
      });
      player.current = instance;
      tryStart();
    }).catch(error => {
      if (readyTimer) clearTimeout(readyTimer);
      readyTimer = null;
      if (!abandoned) latestSignal.current({
        type: "ERROR", message: error instanceof Error ? error.message : "Player failed",
      });
    });
    return () => {
      abandoned = true;
      clearBuffering();
      observer.disconnect();
      document.removeEventListener("visibilitychange", pauseWhenHidden);
      if (readyTimer) clearTimeout(readyTimer);
      if (startupTimer) clearTimeout(startupTimer);
      if (timer) clearInterval(timer);
      try { player.current?.destroy(); } catch { /* Native WebView may have stopped */ }
      player.current = null;
      element.replaceChildren();
    };
  }, [videoId, startSeconds]);

  return <div className="breezze-youtube-surface" aria-label="Music video player">
    <div ref={container} />
  </div>;
});
