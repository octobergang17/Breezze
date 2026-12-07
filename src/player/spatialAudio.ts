/**
 * Optional spatial enhancement for stereo HTML media streams.
 *
 * This is NOT Dolby Atmos.
 * - Dolby Atmos is a licensed, object-based format (AC-4 / DD+ JOC).
 * - YouTube Music does not deliver Atmos streams.
 * - True Atmos requires licensed content + Dolby decoder rights.
 *
 * Only browser-owned blob recordings enter the graph. Remote media can
 * play without CORS but would output silence if routed through Web Audio.
 */

import {createEqualizerChain,equalizerActive,normalizeEqualizer,type EqualizerSettings} from "./equalizer.ts";

export type SpatialMode = "off" | "wide" | "orbit";

export interface SpatialAudioHandle {
  mode: SpatialMode;
  supported: boolean;
  active: boolean;
  setMode(mode: SpatialMode): void;
  setEnabled(enabled: boolean): void;
  dispose(): void;
}

const STORAGE_KEY = "breezze.spatialMode";

export function loadSpatialMode(): SpatialMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === "wide" || raw === "orbit" || raw === "off") return raw;
  } catch {
    /* private mode */
  }
  return "off";
}

export function saveSpatialMode(mode: SpatialMode): void {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* ignore */
  }
}

export function spatialAudioSupported(): boolean {
  return typeof window !== "undefined"
    && typeof (window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) === "function";
}

/** Safe to route without making any assumptions about a server's CORS headers. */
export function isLocalSpatialAudioSource(source: string, pageOrigin: string): boolean {
  try {
    const url = new URL(source);
    return url.protocol === "blob:" && url.origin !== "null" && url.origin === pageOrigin;
  } catch {
    return false;
  }
}

/**
 * Attach a spatial graph to an HTMLMediaElement.
 * Keep one graph for the element’s lifetime; Web Audio binds the element once.
 */
export function attachSpatialAudio(
  element: HTMLMediaElement,
  initialMode: SpatialMode = loadSpatialMode(),
  equalizer:EqualizerSettings=normalizeEqualizer(null),
): SpatialAudioHandle {
  let mode: SpatialMode = initialMode;
  let enabled = mode !== "off";
  let ctx: AudioContext | null = null;
  let source: MediaElementAudioSourceNode | null = null;
  let panner: PannerNode | null = null;
  let gain: GainNode | null = null;
  let eq:ReturnType<typeof createEqualizerChain>|null=null;
  let routedSpatial:boolean|null=null;
  let orbitTimer: number | null = null;
  let active = false;
  let disposed = false;

  const supported = spatialAudioSupported();

  function stopOrbit() {
    if (orbitTimer !== null) {
      cancelAnimationFrame(orbitTimer);
      orbitTimer = null;
    }
  }

  function startOrbit() {
    stopOrbit();
    if (!panner || mode !== "orbit") return;
    const start = performance.now();
    const tick = (now: number) => {
      if (!panner || mode !== "orbit" || disposed) return;
      // Slow horizontal orbit (~18s period) for a mild spatial motion.
      const t = (now - start) / 1000;
      const angle = (t / 18) * Math.PI * 2;
      panner.positionX.value = Math.sin(angle) * 0.85;
      panner.positionZ.value = Math.cos(angle) * 0.85;
      panner.positionY.value = Math.sin(angle * 0.5) * 0.15;
      orbitTimer = requestAnimationFrame(tick);
    };
    orbitTimer = requestAnimationFrame(tick);
  }

  function applyMode() {
    if (!panner || !gain || !source) return;
    const spatial=enabled&&mode!=="off";
    const upstream=eq?.output??source;
    if(routedSpatial!==spatial){
      upstream.disconnect();upstream.connect(spatial?panner:gain);routedSpatial=spatial;
    }
    if (!enabled || mode === "off") {
      stopOrbit();
      panner.positionX.value = 0;
      panner.positionY.value = 0;
      panner.positionZ.value = 0;
      gain.gain.value = 1;
      return;
    }
    if (mode === "wide") {
      stopOrbit();
      // Static wide stage: slight L/R offset via listener-relative placement.
      panner.positionX.value = 0.35;
      panner.positionY.value = 0.05;
      panner.positionZ.value = -0.6;
      gain.gain.value = 1.05;
      return;
    }
    // orbit
    gain.gain.value = 1.02;
    startOrbit();
  }

  function connect(): boolean {
    if (!supported || disposed || active) return active;
    try {
      const AC = window.AudioContext
        || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC();
      panner = ctx.createPanner();
      panner.panningModel = "HRTF";
      panner.distanceModel = "linear";
      panner.refDistance = 1;
      panner.maxDistance = 10;
      panner.rolloffFactor = 0.1;
      panner.coneInnerAngle = 360;
      panner.coneOuterAngle = 360;
      gain = ctx.createGain();
      if(equalizerActive(equalizer))eq=createEqualizerChain(ctx,equalizer);
      source = ctx.createMediaElementSource(element);
      if(eq)source.connect(eq.input);
      panner.connect(gain);
      gain.connect(ctx.destination);
      active = true;
      applyMode();
      // Resume if suspended (autoplay policies).
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => { /* user gesture may be required */ });
      }
      return true;
    } catch {
      // Unsupported browser or an existing media-element source.
      disposeGraph();
      active = false;
      return false;
    }
  }

  function disposeGraph() {
    stopOrbit();
    try { source?.disconnect(); } catch { /* */ }
    try { eq?.dispose(); } catch { /* */ }
    eq=null;routedSpatial=null;
    try { panner?.disconnect(); } catch { /* */ }
    try { gain?.disconnect(); } catch { /* */ }
    source = null;
    panner = null;
    gain = null;
    if (ctx) {
      void ctx.close().catch(() => { /* */ });
      ctx = null;
    }
  }

  // Lazy connect on first non-off mode so we don't grab the element unnecessarily.
  if ((enabled && mode !== "off") || equalizerActive(equalizer)) {
    connect();
  }

  return {
    get mode() { return mode; },
    supported,
    get active() { return active; },
    setMode(next: SpatialMode) {
      if (disposed) return;
      mode = next;
      enabled = next !== "off";
      saveSpatialMode(next);
      if (enabled && !active) connect();
      else applyMode();
    },
    setEnabled(on: boolean) {
      if (disposed) return;
      enabled = on;
      if (!on) {
        mode = "off";
        saveSpatialMode("off");
      }
      if (enabled && !active) connect();
      else applyMode();
    },
    dispose() {
      disposed = true;
      disposeGraph();
      active = false;
    },
  };
}
