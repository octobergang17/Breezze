const DEV_ORIGIN = 'http://localhost:5173';
const configuredOrigins = process.env.BITCHORD_SITE_ORIGINS;
const storeBuild = process.env.BITCHORD_STORE_BUILD === '1';

/** The first origin is linked from the extension popup and manifest. */
export const SITE_ORIGINS = [...new Set(
  (configuredOrigins ?? (storeBuild ? '' : DEV_ORIGIN))
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => {
      const url = new URL(value);
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username || url.password || url.pathname !== '/' || url.search || url.hash
      ) {
        throw new Error('BITCHORD_SITE_ORIGINS accepts only HTTP or HTTPS web origins.');
      }
      return url.origin;
    }),
)];

if (SITE_ORIGINS.length === 0) {
  throw new Error('Set BITCHORD_SITE_ORIGINS to the Breezze web origin before packaging the extension.');
}

/**
 * Match patterns can't carry a port, so `http://localhost:5173` becomes
 * `http://localhost/*`. The exact origin, port included, is still enforced at
 * runtime against SITE_ORIGINS.
 */
export function matchPatternsFor(origins: string[]): string[] {
  return [...new Set(origins.map((o) => {
    const url = new URL(o);
    return `${url.protocol}//${url.hostname}/*`;
  }))];
}
