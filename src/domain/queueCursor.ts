/** Keep logical queue position stable when switching between a song and
 * its paired music video (different YouTube video IDs for one recording).
 * Neither side is a fabricated track; both have source metadata.
 */
export function resolveQueueCursor<T extends { id: string }>(
  queue: readonly T[], currentMediaId: string | null,
  lastQueueId: string | null,
): number {
  if (!queue.length) return -1;
  const cursor = lastQueueId ?? currentMediaId;
  const index = queue.findIndex(track => track.id === cursor);
  if (index >= 0) return index;
  return currentMediaId !== null
    ? queue.findIndex(track => track.id === currentMediaId) : -1;
}
export function nextQueueCursor<T extends { id: string }>(
  queue: readonly T[], selectedMediaId: string,
  previousQueueId: string | null, preserveQueue: boolean,
): string {
  // Navigating Up Next moves the queue pointer, but swapping to a paired
  // video that is not in the queue must not break Previous/Next.
  return !preserveQueue || queue.some(track => track.id === selectedMediaId)
    ? selectedMediaId : previousQueueId ?? selectedMediaId;
}
