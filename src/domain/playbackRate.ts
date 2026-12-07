/** Playback rate options mirror BitChord's 0.5–2× audio speed control.
 * Adapted from the GPL-3.0 project at 06b658585891248bb7dafa117000b22540a96673.
 * Only decoded audio is affected; video remains at normal speed.
 */
export const PLAYBACK_RATES=[0.5,0.75,1,1.25,1.5,1.75,2] as const;
export type PlaybackRate=typeof PLAYBACK_RATES[number];
export function normalizePlaybackRate(value:unknown):PlaybackRate{
  return typeof value==="number"&&PLAYBACK_RATES.includes(value as PlaybackRate)?value as PlaybackRate:1;
}
