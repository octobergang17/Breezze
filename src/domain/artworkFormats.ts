const GOOGLE_ARTWORK = /^(?:[a-z0-9-]+\.)+(?:googleusercontent\.com|ggpht\.com)$/i;
const GOOGLE_SIZE = /=(?:(?:w(\d{1,4})-h(\d{1,4}))|(?:s(\d{1,4})))((?:-[a-z0-9]+)*)$/i;
const YOUTUBE_THUMBNAIL = /^\/vi\/([a-zA-Z0-9_-]{11})\/(default|mqdefault|hqdefault|sddefault|maxresdefault|[0-3])\.jpg$/;
const WIDTHS = [96, 160, 256, 384, 640, 960];

/** Artwork only: never rewrite unknown, authenticated, signed, blob, or local URLs. */
export function webpArtworkVariants(src: string): { url: string; width?: number }[] {
  if (/[?#,\s]/.test(src)) return [];
  let url: URL;
  try { url = new URL(src); } catch { return []; }
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    return [];
  if (url.hostname === "i.ytimg.com" && YOUTUBE_THUMBNAIL.test(url.pathname)) {
    return [{ url: src.replace(/\/vi\//, "/vi_webp/").replace(/\.jpg$/i, ".webp") }];
  }
  if (!GOOGLE_ARTWORK.test(url.hostname)) return [];
  const match = url.pathname.match(GOOGLE_SIZE);
  if (!match || !match.index) return [];
  const width = Number(match[1] ?? match[3]);
  const height = Number(match[2] ?? match[3]);
  if (!width || !height) return [];
  // Do not upscale a thumbnail. Keep the provider crop flags and replace only
  // the known output-format flags, preserving the aspect ratio.
  const flags = match[4].replace(/-r(?:j|p|w)(?=-|$)/gi, "");
  const upper = Math.min(width, WIDTHS[WIDTHS.length - 1]);
  return [...WIDTHS.filter(size => size < upper), upper].map(size => {
    const dimensions = match[3] ? `s${size}` : `w${size}-h${Math.max(1, Math.round(size * height / width))}`;
    return { url: src.slice(0, src.length - match[0].length) + `=${dimensions}${flags}-rw`, width: size };
  });
}

export function webpArtworkSrcSet(src: string): string | undefined {
  const variants = webpArtworkVariants(src);
  return variants.length ? variants.map(({ url, width }) => width ? `${url} ${width}w` : `${url} 1x`).join(", ") : undefined;
}
