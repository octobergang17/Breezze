/** Equal-power overlap for independently decoded audio; no provider coupling. */
export function mixGains(progress: number, volume: number) {
  const fraction = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
  const level = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0;
  return {
    outgoing: level * Math.sqrt(1 - fraction),
    incoming: level * Math.sqrt(fraction),
  };
}
