/** Expected runtime is evidence for a selected catalog row, not recording identity. */
export function catalogDurationSeconds(value: unknown): number | undefined {
  if(typeof value!=="string" || !/^\d{1,4}:[0-5]\d(?::[0-5]\d)?$/.test(value))return undefined;
  const seconds=value.split(":").reduce((total,part)=>total*60+Number(part),0);
  return seconds>0&&seconds<=86400?seconds:undefined;
}

/** Adapted from BitChord's same-recording runtime check. Reject previews,
 * wrong versions and indefinite/live streams before recording a play. */
export function recordingDurationMatches(expected: number,actual: number): boolean {
  return Number.isFinite(expected)&&expected>0&&expected<=86400&&
    Number.isFinite(actual)&&actual>0&&Math.abs(expected-actual)<=Math.min(3,Math.max(1,expected*0.015));
}
