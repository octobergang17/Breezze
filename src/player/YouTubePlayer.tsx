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
  | { type: "READY" | "PLAYING" | "PAUSED" | "BUFFERING" | "ENDED" }
  | { type: "POSITION"; seconds: number; durationSeconds?: number }
  | { type: "BLOCKED" | "ERROR" | "AUTOPLAY_BLOCKED"; message: string };

export interface YouTubePlayerHandle {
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
function validId(value: string): boolean { return /^[A-Za-z0-9_-]{11}$/.test(value); }

export const YouTubePlayer = forwardRef<YouTubePlayerHandle, {
  videoId: string;
  startSeconds?: number;
  volume?: number;
  onSignal: (signal: YouTubePlayerSignal) => void;
}>(function YouTubePlayer({ videoId, startSeconds = 0, volume = 100, onSignal }, ref) {
  const container = useRef<HTMLDivElement>(null);
  const player = useRef<YouTubePlayerInstance | null>(null);
  const latestSignal = useRef(onSignal);
  latestSignal.current = onSignal;
  const latestVolume = useRef(volume);
  latestVolume.current = volume;
  useEffect(() => {
    try { player.current?.setVolume(clampPlayerVolume(volume)); }
    catch { /* Provider may not support volume before it is ready. */ }
  },[volume]);

  useImperativeHandle(ref, () => ({
    play: () => player.current?.playVideo(),
    pause: () => player.current?.pauseVideo(),
    seek: seconds => {
      if (Number.isFinite(seconds) && seconds >= 0) player.current?.seekTo(seconds, true);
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
    void obtainPlayerAPI().then(api => {
      if (abandoned) return;
      const instance = new api.Player(element, {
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
            try { event.target.setVolume(clampPlayerVolume(latestVolume.current)); }
            catch { /* SDK may not support it on this device. */ }
            latestSignal.current({ type: "READY" });
            timer = setInterval(() => {
              if (!player.current) return;
              try {
                const seconds = player.current.getCurrentTime();
                const durationSeconds = player.current.getDuration();
                if (Number.isFinite(seconds) && seconds >= 0)
                  latestSignal.current({ type: "POSITION", seconds, durationSeconds });
              } catch { /* The provider may be temporarily unavailable. */ }
            }, 1000);
          },
          onStateChange: event => {
            if (abandoned) return;
            const mapping: Record<number, "PLAYING" | "PAUSED" | "BUFFERING" | "ENDED"> = {
              1: "PLAYING", 2: "PAUSED", 3: "BUFFERING", 0: "ENDED",
            };
            const state = event.data === undefined ? undefined : mapping[event.data];
            if (state) latestSignal.current({ type: state });
          },
          onError: event => {
            if (!abandoned) latestSignal.current({
              type: "ERROR",
              message: explainYoutubeEmbedError(event.data),
            });
          },
          onAutoplayBlocked: () => {
            if (!abandoned) latestSignal.current({
              type: "AUTOPLAY_BLOCKED", message: "Autoplay was blocked. Tap play to start music.",
            });
          },
        },
      });
      player.current = instance;
    }).catch(error => {
      if (!abandoned) latestSignal.current({
        type: "ERROR", message: error instanceof Error ? error.message : "Player failed",
      });
    });
    return () => {
      abandoned = true;
      if (timer) clearInterval(timer);
      try { player.current?.destroy(); } catch { /* Native WebView may have stopped */ }
      player.current = null;
    };
  }, [videoId, startSeconds]);

  return <div className="breezze-youtube-surface" aria-label="YouTube video playback surface">
    <div ref={container} />
  </div>;
});
