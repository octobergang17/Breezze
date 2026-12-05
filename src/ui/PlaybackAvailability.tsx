import { createContext, useContext } from "react";
import { isOpenRecording, isIndependentAudioRecording } from "../domain/providerTrackId";
import type { Track } from "../api/ytmusic";

export type AudioEvidence = "source" | "playing" | "full" | "missing";
export type VideoEvidence = "playing" | "blocked";
export interface Availability { audio?: AudioEvidence; video?: VideoEvidence }
export const AvailabilityContext = createContext<ReadonlyMap<string, Availability>>(new Map());

export function confirmsFullRecording(track: Track, seconds: number) {
  if (isOpenRecording(track.id) || track.source === "local") return seconds > 0;
  if (!track.duration || !/^\d{1,3}(?::[0-5]\d){1,2}$/.test(track.duration)) return false;
  const expected = track.duration.split(":").reduce((total, part) => total * 60 + Number(part), 0);
  return expected > 0 && Math.abs(expected - seconds) <= 2;
}

export function AvailabilityBadge({ id }: { id: string }) {
  const evidence = useContext(AvailabilityContext).get(id);
  if (!evidence) return null;
  const { audio, video } = evidence;
  const labels = [];
  if (audio === "full") labels.push("Full audio");
  if (audio === "playing") labels.push("Audio available");
  if (audio === "source") labels.push("Audio source found");
  if (video === "playing") labels.push("Video available");
  if (!labels.length) {
    if (audio === "missing" && (video === "blocked" || isIndependentAudioRecording(id))) labels.push("Unavailable");
    else if (audio === "missing") labels.push("Audio unavailable");
    else if (video === "blocked") labels.push("Video unavailable");
  }
  return labels.length ? <span className="track-availability">{labels.join(" · ")}</span> : null;
}
