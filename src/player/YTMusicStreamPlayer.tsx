import { ArtworkImage } from "../ui/ArtworkImage";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { MediaDescriptor } from "../api/ytmusic";
import type { YouTubePlayerHandle, YouTubePlayerSignal } from "./YouTubePlayer";
import { clampPlayerVolume } from "../domain/playerVolume";

/** Native HTML media renderer for a direct format returned by ytmusicapi.get_song.
 * No YouTube Data API credentials, extraction, file storage, proxying or DRM work.
 * Direct signed URLs are short-lived; playback success is only an actual media event.
 */
export const YTMusicStreamPlayer = forwardRef<YouTubePlayerHandle, {
  stream: MediaDescriptor;
  kind: "audio" | "video";
  startSeconds?: number;
  volume?: number;
  artwork?: string | null;
  onSignal: (signal: YouTubePlayerSignal) => void;
}>(function YTMusicStreamPlayer({
  stream, kind, startSeconds = 0, volume = 100, artwork, onSignal,
}, ref) {
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const notifyRef = useRef(onSignal);
  notifyRef.current = onSignal;
  useEffect(() => {
    if (mediaRef.current) mediaRef.current.volume = clampPlayerVolume(volume) / 100;
  },[volume]);

  function playFailure(error: unknown): YouTubePlayerSignal {
    const type = error instanceof DOMException && error.name === "NotAllowedError"
      ? "AUTOPLAY_BLOCKED" : "ERROR";
    return { type, message: type === "AUTOPLAY_BLOCKED"
      ? "Your browser blocked autoplay. Press Play to continue."
      : "The selected media file could not start on this device." };
  }
  useImperativeHandle(ref, () => ({
    play: () => {
      const element = mediaRef.current;
      if (!element) return;
      void element.play().catch(error => {
        if (mediaRef.current === element && !(error instanceof DOMException && error.name === "AbortError"))
          notifyRef.current(playFailure(error));
      });
    },
    pause: () => mediaRef.current?.pause(),
    seek: (seconds: number) => {
      const element = mediaRef.current;
      if (element && Number.isFinite(seconds) && seconds >= 0) {
        try { element.currentTime = Math.min(seconds, element.duration || seconds); }
        catch { /* live stream may not allow seeking */ }
      }
    },
    setVolume: value => {
      if (mediaRef.current) mediaRef.current.volume = clampPlayerVolume(value)/100;
    },
  }), []);

  useEffect(() => {
    const element = mediaRef.current;
    if (!element) return;
    element.volume = clampPlayerVolume(volume)/100;
    let destroyed = false;
    const signal = (message: YouTubePlayerSignal) => {
      if (!destroyed) notifyRef.current(message);
    };
    const ready = () => {
      try {
        if (Number.isFinite(startSeconds) && startSeconds > 0)
          element.currentTime = startSeconds;
      } catch { /* unseekable live media */ }
      signal({ type: "READY" });
    };
    const timeUpdate = () => {
      const seconds = element.currentTime;
      const durationSeconds = element.duration;
      if (Number.isFinite(seconds) && seconds >= 0)
        signal({ type: "POSITION", seconds,
          ...(Number.isFinite(durationSeconds) && durationSeconds >= 0 ?
            { durationSeconds } : {}) });
    };
    const playing = () => signal({ type: "PLAYING" });
    const paused = () => signal({ type: "PAUSED" });
    const waiting = () => signal({ type: "BUFFERING" });
    const ended = () => signal({ type: "ENDED" });
    const error = () => signal({
      type: "ERROR",
      message: "This media file could not play on this device. Check the format or try another file.",
    });
    const handlers: [string, EventListener][] = [
      ["loadedmetadata", ready], ["timeupdate", timeUpdate], ["playing", playing],
      ["pause", paused], ["waiting", waiting], ["ended", ended], ["error", error],
    ];
    handlers.forEach(([event, fn]) => element.addEventListener(event, fn));
    // An explicit media URL was chosen based on codec/browser capabilities.
    // If autoplay is blocked, allow the Play button to resume using the handle.
    if (element.readyState >= 1) ready();
    void element.play().catch(error => {
      if (!(error instanceof DOMException && error.name === "AbortError")) signal(playFailure(error));
    });
    return () => {
      destroyed = true;
      handlers.forEach(([event, fn]) => element.removeEventListener(event, fn));
      element.pause();
      // React owns src. Manually removing it breaks the dev StrictMode
      // mount/cleanup/remount cycle because React won't rewrite an unchanged
      // prop. React removes the keyed media node on source change; object URL
      // cleanup belongs to the parent after switching media.

    };
  }, [stream.url, kind, startSeconds]);

  return <div className={"breezze-native-surface " + (kind === "audio" ? "audio-only" : "video-mode")}
    aria-label={kind === "audio" ? "Song playback" : "Video playback"}>
    {kind === "video"
      ? <video key={stream.url} ref={el => { mediaRef.current = el; }}
          src={stream.url} controls playsInline preload="metadata"/>
      : <audio key={stream.url} ref={el => { mediaRef.current = el; }}
          src={stream.url} preload="metadata"/>}
    {kind === "audio" && <div className="audio-visualization" aria-hidden="true">
      <ArtworkImage sizes="(max-width:800px) 86vw, 620px" className={artwork?"now-cover":"now-mark"} src={artwork || "/brand/breezze-symbol-white.svg"} alt="" referrerPolicy="no-referrer"/>
    </div>}
  </div>;
});
