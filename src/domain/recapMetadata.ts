/** Source metadata only. Never infer genres, birth dates or releases from titles. */
export interface RecapMetadata {
  artists?: { id?: string; name: string }[];
  album?: { id: string; title: string; trackCount?: number };
  genres?: string[];
  releaseYear?: number;
  podcast?: { id: string; title: string };
}
export interface RecapPlaylist {
  id: string;
  name: string;
}
const object = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
const text = (v: unknown, length = 200): string =>
  typeof v === "string" ? v.trim().slice(0, length) : "";
export function recapMetadata(value: unknown): RecapMetadata {
  const v = object(value);
  if (!v) return {};
  const result: RecapMetadata = {};
  if (Array.isArray(v.artists)) {
    const artists = v.artists.slice(0, 12).flatMap((raw) => {
      const a = object(raw),
        name = text(a?.name),
        id = text(a?.id);
      return name && name !== "Unknown artist"
        ? [{ name, ...(id ? { id } : {}) }]
        : [];
    });
    if (artists.length)
      result.artists = artists.filter(
        (a, i) => artists.findIndex((b) => b.name === a.name) === i,
      );
  }
  const album = object(v.album),
    title = text(album?.title ?? album?.name),
    id = text(album?.id);
  if (title && id)
    result.album = {
      id,
      title,
      ...(Number.isSafeInteger(album?.trackCount) &&
      Number(album?.trackCount) > 0 &&
      Number(album?.trackCount) <= 1000
        ? { trackCount: Number(album?.trackCount) }
        : {}),
    };
  const genres = Array.isArray(v.genres)
    ? v.genres
    : typeof v.genre === "string"
      ? [v.genre]
      : [];
  const cleaned:string[]=[];
  const seenGenres=new Set<string>();
  for(const raw of genres.slice(0,20)){
    const genre=text(raw,80),key=genre.normalize("NFKC").toLocaleLowerCase("en");
    if(genre&&!seenGenres.has(key)){seenGenres.add(key);cleaned.push(genre);}
  }
  if (cleaned.length) result.genres = cleaned;
  const rawYear=v.releaseYear??v.year;
  const year=typeof rawYear==="number"?rawYear:typeof rawYear==="string"&&/^\d{4}$/.test(rawYear.trim())?Number(rawYear):NaN;
  if (
    Number.isInteger(year) &&
    year >= 1800 &&
    year <= new Date().getFullYear() + 1
  )
    result.releaseYear = year;
  const podcast = object(v.podcast);
  if (text(podcast?.id) && text(podcast?.title))
    result.podcast = { id: text(podcast?.id), title: text(podcast?.title) };
  return result;
}
export function recapPlaylist(value: unknown): RecapPlaylist | undefined {
  const v = object(value),
    id = text(v?.id, 180),
    name = text(v?.name, 100);
  return id && name ? { id, name } : undefined;
}
