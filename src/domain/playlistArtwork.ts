/** Select up to four distinct, available cover URLs in playlist order. */
export function selectPlaylistArtwork(
  trackIds: readonly string[],
  tracks: ReadonlyMap<string, { artwork?: string | null }>,
): string[] {
  const covers = new Set<string>();
  for (const id of trackIds) {
    const artwork = tracks.get(id)?.artwork?.trim();
    if (artwork) covers.add(artwork);
    if (covers.size === 4) break;
  }
  return [...covers];
}
