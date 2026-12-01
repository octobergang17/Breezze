import { isCatalogTrackId } from "./providerTrackId.ts";
/** Pure player state and next-track metadata planning.

  Real playing status must come from the provider player, not API/iframe setup.
*/
export type PlaybackPhase =
  | "idle" | "resolving" | "ready" | "playing" | "paused"
  | "buffering" | "ended" | "blocked" | "error";
export type MediaMode = "video" | "audio";
export interface SessionState {
  phase: PlaybackPhase;
  videoId: string | null;
  requestId: number;
  positionSeconds: number;
  durationSeconds: number | null;
  mode: MediaMode;
  message: string | null;
}
export type PlayerSignal =
  | { type: "SELECT"; videoId: string; requestId: number; mode?: MediaMode }
  | { type: "SWITCH"; requestId: number; mode: MediaMode }
  | { type: "RESTART"; requestId: number }
  | { type: "READY" | "PLAYING" | "PAUSED" | "BUFFERING" | "ENDED"; requestId: number }
  | { type: "POSITION"; requestId: number; seconds: number; durationSeconds?: number }
  | { type: "BLOCKED" | "ERROR" | "AUTOPLAY_BLOCKED"; requestId: number; message: string }
  | { type: "RESET" };

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const LOCAL_OFFLINE_ID = /^local:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_POSITION = 60 * 60 * 24;
export const idleSession: SessionState = Object.freeze({
  phase: "idle", videoId: null, requestId: 0,
  positionSeconds: 0, durationSeconds: null, mode: "audio", message: null,
});

export function advanceSession(state: SessionState, signal: PlayerSignal): SessionState {
  if (signal.type === "RESET") return { ...idleSession };
  if (signal.type === "SELECT") {
    if (!(isCatalogTrackId(signal.videoId) || LOCAL_OFFLINE_ID.test(signal.videoId)) ||
      !Number.isSafeInteger(signal.requestId) ||
      signal.requestId <= state.requestId) return state;
    return {
      phase: "resolving", videoId: signal.videoId, requestId: signal.requestId,
      positionSeconds: 0, durationSeconds: null,
      mode: signal.mode || "audio", message: null,
    };
  }
  // Late events from previous requests cannot control a newer player's UI.
  if (signal.requestId !== state.requestId || !state.videoId) return state;
  if (signal.type === "SWITCH") {
    return { ...state, phase: "resolving", mode: signal.mode,
      durationSeconds: null, message: null };
  }
  if (signal.type === "RESTART") {
    // Repeat-one seeks the *same* player. Wait for a new real PLAYING event;
    // otherwise it stays stuck in 'ended' despite audio having restarted.
    if (state.phase !== "ended") return state;
    return { ...state, phase: "ready", positionSeconds: 0, message: null };
  }
  if (signal.type === "AUTOPLAY_BLOCKED") {
    return { ...state, phase: "ready", message: signal.message.slice(0, 180) };
  }
  if (signal.type === "BLOCKED" || signal.type === "ERROR") {
    return { ...state, phase: signal.type === "BLOCKED" ? "blocked" : "error",
      message: signal.message.slice(0, 180) };
  }
  if (["blocked", "error", "idle"].includes(state.phase)) return state;
  if (signal.type === "POSITION") {
    if (!Number.isFinite(signal.seconds) || signal.seconds < 0) return state;
    const duration = signal.durationSeconds !== undefined &&
      Number.isFinite(signal.durationSeconds) && signal.durationSeconds >= 0
        ? Math.min(signal.durationSeconds, MAX_POSITION)
        : state.durationSeconds;
    return {
      ...state, durationSeconds: duration,
      positionSeconds: Math.min(signal.seconds, duration ?? MAX_POSITION),
    };
  }
  if (signal.type === "READY") {
    if (state.phase !== "resolving") return state;
    return { ...state, phase: "ready" };
  }
  if (signal.type === "PLAYING") {
    if (state.phase === "ended") return state;
    return { ...state, phase: "playing", message: null };
  }
  if (signal.type === "PAUSED") {
    if (!["playing", "buffering", "ready"].includes(state.phase)) return state;
    return { ...state, phase: "paused" };
  }
  if (signal.type === "BUFFERING") {
    if (!["ready", "playing", "paused", "buffering"].includes(state.phase)) return state;
    return { ...state, phase: "buffering" };
  }
  if (signal.type === "ENDED") {
    if (!["playing", "buffering", "paused"].includes(state.phase)) return state;
    return { ...state, phase: "ended" };
  }
  return state;
}

/** Plan *metadata only*. Never fetch/proxy the next song's media bytes. */
export function nextMetadataIds(
  queuedVideoIds: readonly string[], activeId: string, lookAhead = 2,
): string[] {
  if (!Number.isInteger(lookAhead) || lookAhead < 0) return [];
  const index = queuedVideoIds.indexOf(activeId);
  if (index < 0) return [];
  const collected = new Set<string>();
  for (let i = index + 1; i < queuedVideoIds.length && collected.size < Math.min(lookAhead, 5); i++) {
    const id = queuedVideoIds[i];
    if (YOUTUBE_ID.test(id) && id !== activeId) collected.add(id);
  }
  return [...collected];
}

export function canSwitchMode(
  requested: MediaMode, capabilities: { embeddedVideo: boolean; verifiedNativeAudio: boolean },
): boolean {
  return requested === "video" ? capabilities.embeddedVideo : capabilities.verifiedNativeAudio;
}
