/** Runtime-checked models for the single-source Breezze discovery API. */
export interface Track {
  id: string;
  title: string;
  artist: string;
  artwork: string | null;
  duration?: string;
}
export interface Shelf { title: string; tracks: Track[] }
export type Playback = { mode: string; status: string; videoId: string; embedUrl?: string; streamVerified: boolean };
type RecordLike = Record<string, unknown>;

const apiBase = (import.meta.env.VITE_BREEZZE_API_URL || "/api").replace(/\/$/, "");
const idPattern = /^[A-Za-z0-9_-]{11}$/;
function object(value: unknown): RecordLike | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as RecordLike : null;
}
function safeArtwork(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? value : null;
  } catch { return null; }
}
function firstArtwork(item: RecordLike): string | null {
  for (const field of ["thumbnails", "thumbnail"]) {
    const data = item[field];
    const list = Array.isArray(data) ? data : object(data)?.thumbnails;
    if (!Array.isArray(list)) continue;
    for (const candidate of [...list].reverse()) {
      const src = safeArtwork(object(candidate)?.url);
      if (src) return src;
    }
  }
  return null;
}
export function toTrack(value: unknown): Track | null {
  const item = object(value);
  if (!item || typeof item.videoId !== "string" || !idPattern.test(item.videoId)) return null;
  if (typeof item.title !== "string" || !item.title.trim()) return null;
  const artists = Array.isArray(item.artists) ? item.artists : [];
  const names = artists.map(a => object(a)?.name).filter((x): x is string => typeof x === "string" && !!x.trim());
  return {
    id: item.videoId,
    title: item.title.trim(),
    artist: names.join(", ") || (typeof item.artist === "string" ? item.artist : "Unknown artist"),
    artwork: firstArtwork(item),
    duration: typeof item.duration === "string" ? item.duration : undefined,
  };
}
function tracksFrom(data: unknown, limit = 120): Track[] {
  const results: Track[] = [];
  const seen = new Set<string>();
  const visit = (input: unknown, depth: number) => {
    if (depth > 6 || results.length >= limit) return;
    const found = toTrack(input);
    if (found && !seen.has(found.id)) { results.push(found); seen.add(found.id); return; }
    if (Array.isArray(input)) for (const value of input.slice(0, 150)) visit(value, depth + 1);
    else {
      const obj = object(input);
      if (obj) for (const field of ["contents", "results", "tracks", "items", "songs", "videos", "new_releases", "albums", "playlists"]) {
        if (field in obj) visit(obj[field], depth + 1);
      }
    }
  };
  visit(data, 0);
  return results;
}
async function getJson(path: string, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  const stop = () => controller.abort();
  signal?.addEventListener("abort", stop, { once: true });
  try {
    const res = await fetch(apiBase + path, { signal: controller.signal, credentials: "omit", headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(res.status === 502 ? "YouTube Music is temporarily unavailable" : "Music request failed (" + res.status + ")");
    return res.json();
  } finally { clearTimeout(timer); signal?.removeEventListener("abort", stop); }
}
export async function getHome(signal?: AbortSignal): Promise<Shelf[]> {
  const data = await getJson("/v1/home?limit=6", signal);
  if (!Array.isArray(data)) return [];
  return data.map((value, i) => {
    const row = object(value);
    const title = typeof row?.title === "string" ? row.title : "For you " + (i + 1);
    return { title, tracks: tracksFrom(row?.contents) };
  }).filter(shelf => shelf.tracks.length > 0);
}
export async function getExplore(signal?: AbortSignal): Promise<Track[]> {
  return tracksFrom(await getJson("/v1/explore", signal));
}
export async function searchSongs(query: string, signal?: AbortSignal): Promise<Track[]> {
  if (!query.trim()) return [];
  return tracksFrom(await getJson("/v1/search?filter=songs&q=" + encodeURIComponent(query.trim()), signal));
}
export async function getQueue(id: string): Promise<Track[]> {
  if (!idPattern.test(id)) throw new Error("Invalid track");
  return tracksFrom(await getJson("/v1/queue/" + id));
}
export async function getPlayback(id: string): Promise<Playback> {
  if (!idPattern.test(id)) throw new Error("Invalid track");
  const raw = object(await getJson("/v1/playback/" + id));
  if (!raw || typeof raw.mode !== "string") throw new Error("Invalid playback response");
  return {
    mode: raw.mode,
    status: typeof raw.status === "string" ? raw.status : "UNKNOWN",
    videoId: id,
    embedUrl: typeof raw.embedUrl === "string" ? raw.embedUrl : undefined,
    streamVerified: raw.streamVerified === true,
  };
}
