/** Player volume is 0–100 regardless of provider-specific control scale. */
export function clampPlayerVolume(value: number): number {
  return Number.isFinite(value) ? Math.max(0,Math.min(100,Math.round(value))) : 100;
}
