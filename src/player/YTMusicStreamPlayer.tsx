import { MediaProgressWatchdog } from "../domain/mediaProgressWatchdog";
import { normalizePlaybackRate } from "../domain/playbackRate";
import { recordingDurationMatches } from "../domain/catalogDuration";
import {equalizerActive,normalizeEqualizer,type EqualizerSettings} from "./equalizer";
import type { AutoMixTransition } from "./autoMixTransition";
import { ArtworkImage } from "../ui/ArtworkImage";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { MediaDescriptor } from "../api/ytmusic";
import type { YouTubePlayerHandle, YouTubePlayerSignal } from "./YouTubePlayer";
import { clampPlayerVolume } from "../domain/playerVolume";
import { attachSpatialAudio, isLocalSpatialAudioSource, loadSpatialMode, type SpatialAudioHandle } from "./spatialAudio";

/** Shared HTML media renderer for catalog audio, publisher masters, and local media. */
export const YTMusicStreamPlayer = forwardRef<YouTubePlayerHandle, {
  stream: MediaDescriptor;
  equalizerSettings?: EqualizerSettings;
  transition?: AutoMixTransition;
  kind: "audio" | "video";
  startSeconds?: number;
  /** Known catalog runtime for an exact provider recording, never a guessed duration. */
  expectedDurationSeconds?: number;
  autoPlay?: boolean;
  volume?: number;
  playbackRate?: number;
  artwork?: string | null;
  /** Opt-in spatial enhancement (Web Audio HRTF). Not Dolby Atmos. */
  spatialEnabled?: boolean;
  /** Private network playback uses the same decoder and native controls. */
  nativeAudioControls?: boolean;
  audioLabel?: string;
  onAudioStart?: () => void;
  onSignal: (signal: YouTubePlayerSignal) => void;
}>(function YTMusicStreamPlayer({
  equalizerSettings, transition, stream, kind, startSeconds = 0, expectedDurationSeconds, autoPlay = true, volume = 100, playbackRate = 1, artwork, spatialEnabled = true, nativeAudioControls = false, audioLabel, onAudioStart, onSignal,
}, ref) {
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const nextEqualizer=useRef(equalizerSettings);
  nextEqualizer.current=equalizerSettings;
  const initialAutoPlay=useRef(autoPlay);
  initialAutoPlay.current=autoPlay;
  const wantsPlayback=useRef(autoPlay);
  const attempt=useRef(0);
  const released = useRef<HTMLAudioElement | null>(null);
  const spatialRef = useRef<{ element: HTMLMediaElement; handle: SpatialAudioHandle; lease: object } | null>(null);
  const notifyRef = useRef(onSignal);
  notifyRef.current = onSignal;
  const audioStartRef=useRef(onAudioStart);
  audioStartRef.current=onAudioStart;
  useEffect(() => {
    if (mediaRef.current) mediaRef.current.volume = clampPlayerVolume(volume) / 100;
  },[volume]);

  useEffect(() => {
    const element=mediaRef.current;
    if(!element)return;
    try{
      element.playbackRate=kind==="audio"?normalizePlaybackRate(playbackRate):1;
      element.preservesPitch=true;
    }catch{/* Device may restrict playback speed. */}
  },[playbackRate,kind,stream.url,spatialEnabled]);

  function playFailure(error: unknown): YouTubePlayerSignal {
    const type = error instanceof DOMException && error.name === "NotAllowedError"
      ? "AUTOPLAY_BLOCKED" : "ERROR";
    return { type, message: type === "AUTOPLAY_BLOCKED"
      ? "Your browser blocked autoplay. Press Play to continue."
      : "The selected media file could not start on this device." };
  }
  useImperativeHandle(ref, () => ({
    releaseAudioTail: () => {
      const media = mediaRef.current;
      if (!(media instanceof HTMLAudioElement) || media.paused || media.ended ||
          !media.currentSrc.startsWith("https:") || !Number.isFinite(media.duration)) return null;
      // Some mobile players leave gain under hardware control.
      const originalVolume = media.volume;
      const testVolume = originalVolume > 0.5 ? originalVolume - 0.01 : originalVolume + 0.01;
      try {
        media.volume = testVolume;
        const adjustable = Math.abs(media.volume - testVolume) < 0.005;
        media.volume = originalVolume;
        if (!adjustable) return null;
      } catch { return null; }
      released.current = media;
      return media;
    },
    play: () => {
      const element = mediaRef.current;
      if (!element) return;
      wantsPlayback.current=true;
      const token=++attempt.current;
      void element.play().catch(error => {
        if (mediaRef.current === element && wantsPlayback.current && token===attempt.current &&
            !(error instanceof DOMException && error.name === "AbortError"))
          notifyRef.current(playFailure(error));
      });
    },
    pause: () => {
      wantsPlayback.current=false;
      ++attempt.current;
      mediaRef.current?.pause();
    },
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
    if (element instanceof HTMLAudioElement) transition?.attach(element);
    let destroyed = false;
    const signal = (message: YouTubePlayerSignal) => {
      if (!destroyed) notifyRef.current(message);
    };
    // Monitor actual decoded progress, not just the presence of a waiting event.
    // Some decoders resume timeupdates without another playing event; others
    // silently stop advancing without emitting waiting.
    const watchdog = new MediaProgressWatchdog(() => {
      if (!element.paused && !element.ended && !rejected)
        signal({ type:"ERROR", mediaFailure:"network", ...(didReady&&Number.isFinite(element.currentTime)?{positionSeconds:element.currentTime}:{}), message:"The recording stopped loading. Retry or choose another version." });
    });
    const clearStall = () => watchdog.clear();
    const watchStall = () => {
      if (!rejected && !element.paused && !element.ended) watchdog.arm(element.currentTime);
    };
    let didReady=false;
    let rejected=false;
    let audioStarted=false;
    let hasPlayed=false;
    const ready = () => {
      if(rejected)return false;
      if(didReady)return true;
      if(element.readyState<1)return false;
      if(kind==="audio" && expectedDurationSeconds!==undefined &&
          !recordingDurationMatches(expectedDurationSeconds,element.duration)){
        rejected=true;
        wantsPlayback.current=false;
        ++attempt.current;
        clearStall();
        element.pause();
        signal({type:"ERROR",message:"This source returned a recording with an unexpected duration. Try another available version."});
        return false;
      }
      didReady=true;
      try {
        // A failed decoder may report a sub-frame position before any audible
        // progress. Restart at zero instead of seeking a fresh decoder.
        if (Number.isFinite(startSeconds) && startSeconds >= 0.05) {
          const duration=element.duration;
          element.currentTime=Number.isFinite(duration)&&duration>0
            ? Math.min(startSeconds,Math.max(0,duration-0.25)) : startSeconds;
        }
      } catch { /* unseekable live media */ }
      signal({ type: "READY" });
      timeUpdate();
      return true;
    };
    const timeUpdate = () => {
      if(rejected)return;
      if(!element.paused&&!element.ended) watchdog.observe(element.currentTime);
      if(!didReady)return;
      const seconds = element.currentTime;
      const durationSeconds = element.duration;
      if (Number.isFinite(seconds) && seconds >= 0)
        signal({ type: "POSITION", seconds, playbackRate: element.playbackRate,
          ...(Number.isFinite(durationSeconds) && durationSeconds >= 0 ?
            { durationSeconds } : {}) });
    };
    const started = () => {
      if(rejected){element.pause();return;}
      if(element.paused)return;
      // Native controls, PiP, and the user's hardware button can actually play.
      wantsPlayback.current=true;
      watchStall();
    };
    const playing = () => {
      if(element.paused||element.ended||!ready())return;
      watchStall();
      hasPlayed=true;
      if(kind==="audio"&&!audioStarted){
        audioStarted=true;
        audioStartRef.current?.();
      }
      signal({type:"PLAYING"});
    };
    const paused = () => {
      if(rejected)return;
      if(element.paused){
        audioStarted=false;
        wantsPlayback.current=false;
        ++attempt.current;
        clearStall();timeUpdate();
        signal({type:"PAUSED"});
      }
    };
    const waiting = () => {
      if(rejected||element.paused||element.ended)return;
      watchStall();signal({type:"BUFFERING"});
    };
    const ended = () => {
      clearStall();
      if(rejected||!didReady||!hasPlayed)return;
      const ranges = element.played;
      const complete = kind === "audio" && Number.isFinite(element.duration) &&
        ranges.length === 1 && ranges.start(0) <= 0.1 && ranges.end(0) >= element.duration - 0.1;
      signal({ type: "ENDED", completeAudioSeconds: complete ? element.duration : undefined });
    };
    const error = () => {clearStall();if(!rejected)signal({
      type: "ERROR",
      ...(didReady&&Number.isFinite(element.currentTime)?{positionSeconds:element.currentTime}:{}),
      ...(element.error?.code===2 ? {mediaFailure:"network" as const} : element.error?.code===3||element.error?.code===4 ? {mediaFailure:"decode" as const} : {}),
      message: "This media file could not play on this device. Check the format or try another file.",
    });};
    const handlers: [string, EventListener][] = [
      ["loadedmetadata", ready], ["timeupdate", timeUpdate], ["ratechange",timeUpdate], ["playing", playing],
      ["seeking",()=>{if(didReady&&!rejected)signal({type:"SEEKING"});}], ["seeked",timeUpdate], ["play",started],
      ["pause",paused], ["waiting",waiting], ["ended",ended], ["error",error],
    ];
    handlers.forEach(([event, fn]) => element.addEventListener(event, fn));

    if (element.readyState >= 1) ready();
    if (!rejected && initialAutoPlay.current && wantsPlayback.current) {
      const token=++attempt.current;
      void element.play().catch(error => {
        if (wantsPlayback.current && token===attempt.current &&
            !(error instanceof DOMException && error.name === "AbortError")) signal(playFailure(error));
      });
    }
    return () => {
      destroyed = true;
      clearStall();
      handlers.forEach(([event, fn]) => element.removeEventListener(event, fn));
      if (!(element instanceof HTMLAudioElement && released.current === element && transition?.retain(element))) element.pause();
    };
  }, [stream.url, kind, startSeconds, spatialEnabled, expectedDurationSeconds]);

  useEffect(() => {
    const element = mediaRef.current;
    if (kind !== "audio" || !spatialEnabled || !element
        || !isLocalSpatialAudioSource(stream.url, window.location.origin)) return;
    const mode = loadSpatialMode();
    const equalizer=normalizeEqualizer(nextEqualizer.current);
    if (mode === "off" && !equalizerActive(equalizer)) return;
    const lease = {};
    let graph = spatialRef.current;
    if (graph?.element !== element) {
      graph?.handle.dispose();
      graph = { element, handle: attachSpatialAudio(element, mode,equalizer), lease };
      spatialRef.current = graph;
    } else {
      graph.lease = lease;
    }
    const attached = graph;
    return () => {
      // StrictMode immediately sets effects up again on the same element.
      // Closing its context in that cleanup would permanently mute it.
      queueMicrotask(() => {
        if (spatialRef.current === attached && attached.lease === lease) {
          attached.handle.dispose();
          spatialRef.current = null;
        }
      });
    };
  }, [stream.url, kind, spatialEnabled]);

  return <div className={nativeAudioControls && kind === "audio" ? "network-audio-surface" : "breezze-native-surface " + (kind === "audio" ? "audio-only" : "video-mode")}
    aria-label={kind === "audio" ? "Song playback" : "Video playback"}>
    {kind === "video"
      ? <video key={stream.url} ref={el => { mediaRef.current = el; }}
          src={stream.url} controls playsInline preload="metadata"/>
      : <audio key={JSON.stringify([stream.url, spatialEnabled])} ref={el => { mediaRef.current = el; }}
          src={stream.url} controls={nativeAudioControls} aria-label={audioLabel} preload="metadata"/>}
    {kind === "audio" && !nativeAudioControls && <div className="audio-visualization" aria-hidden="true">
      <ArtworkImage sizes="(max-width:800px) 86vw, 620px" className={artwork?"now-cover":"now-mark"} src={artwork || "/brand/breezze-symbol-white.svg"} alt="" referrerPolicy="no-referrer"/>
    </div>}
  </div>;
});
