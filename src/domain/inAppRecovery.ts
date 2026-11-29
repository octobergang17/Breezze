import type { CatalogCard } from "../api/ytmusic";

/** These are candidates only: owner embed restrictions are verified by the
 * actual YouTube player, never by ytmusicapi video search results.
 */
export function inAppVideoAlternatives(
  results: readonly CatalogCard[], failedId: string, limit = 8, category: "songs" | "videos" = "videos",
): CatalogCard[] {
  if (!Number.isSafeInteger(limit) || limit <= 0) return [];
  const seen = new Set<string>();
  const alternatives: CatalogCard[] = [];
  for (const card of results) {
    if (card.category !== category || !card.playable ||
        !/^[A-Za-z0-9_-]{11}$/.test(card.id) || card.id === failedId ||
        seen.has(card.id) || !card.title?.trim()) continue;
    seen.add(card.id);
    alternatives.push(card);
    if (alternatives.length >= Math.min(12, limit)) break;
  }
  return alternatives;
}
