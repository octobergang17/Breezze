export const CODE_LENGTH = 6;

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const DONOR_ENDPOINTS = new Set([
  'api.bitchord.kushagrasingh.in',
  'bitchord-listen-together.onrender.com',
  'convx-sync.cosmictaser-dev.workers.dev',
  'devilmi-vivi-music-listen-together.hf.space',
  'vivimusic-listen-together.onrender.com',
]);

/** Letters and digits only, upper case; null unless it's six of them. */
export function cleanCode(raw: string): string | null {
  const cleaned = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return cleaned.length === CODE_LENGTH ? cleaned : null;
}

/** Party endpoints use HTTPS, with HTTP allowed for local development. */
export function sanitizeServerUrl(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || /^[\/]/.test(trimmed) || /[\s\\?#]/.test(trimmed)) return null;
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const url = shareableHttpUrl(withScheme);
  if (!url || url.port === '0') return null;
  const host = url.hostname.replace(/\.$/, '');
  if (DONOR_ENDPOINTS.has(host) || (url.protocol === 'http:' && !LOCAL_HOSTS.has(host))) return null;
  return url.href.replace(/\/+$/, '');
}

/** Only an omitted server may use the configured default. */
export function selectPartyServer(explicit: string | null | undefined, fallback: string): string | null {
  return sanitizeServerUrl(explicit == null ? fallback : explicit);
}

export function parseInvite(value: string): { code: string; serverUrl: string | null } | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const rawServer = url.searchParams.get('server');
  const server = sanitizeServerUrl(rawServer);
  if (url.username || url.password || url.searchParams.getAll('server').length > 1 ||
      (rawServer !== null && server === null)) return null;
  if ((url.protocol === 'breezze:' || url.protocol === 'bitchord:') && url.host.toLowerCase() === 'party') {
    const code = cleanCode(url.pathname.replace(/^\/+|\/+$/g, '') || url.searchParams.get('code') || '');
    return code ? { code, serverUrl: server } : null;
  }
  const match = url.pathname.match(/^\/invite\/([A-Za-z0-9]{6})$/);
  if ((url.protocol === 'https:' || url.protocol === 'http:') && match) return { code: match[1]!.toUpperCase(), serverUrl: server };
  return null;
}

function shareableHttpUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && url.hostname && !url.username && !url.password) return url;
  } catch {
    return null;
  }
  return null;
}

/** Open Breezze and pass along the custom party server, when configured. */
export function inviteUrl(code: string, server: string | null, webOrigin: string): string | null {
  const clean = cleanCode(code);
  const site = shareableHttpUrl(webOrigin);
  if (!clean || !site) return null;

  const link = new URL(`/invite/${clean}`, site.origin);
  if (server !== null) {
    const backend = sanitizeServerUrl(server);
    if (!backend) return null;
    link.searchParams.set('server', backend);
  }
  return link.href;
}
