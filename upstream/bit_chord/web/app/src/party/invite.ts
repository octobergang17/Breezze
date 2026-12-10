export const CODE_LENGTH = 6;

/** Letters and digits only, upper case; null unless it's six of them. */
export function cleanCode(raw: string): string | null {
  const cleaned = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return cleaned.length === CODE_LENGTH ? cleaned : null;
}

export function sanitizeServerUrl(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    return new URL(withScheme).host ? withScheme : null;
  } catch {
    return null;
  }
}

export function parseInvite(value: string): { code: string; serverUrl: string | null } | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const server = sanitizeServerUrl(url.searchParams.get('server'));
  if (url.protocol === 'bitchord:' && url.host.toLowerCase() === 'party') {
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
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) return url;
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
    const raw = server.trim();
    const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : sanitizeServerUrl(raw);
    const backend = withScheme && shareableHttpUrl(withScheme);
    if (!backend || backend.search || backend.hash) return null;
    link.searchParams.set('server', backend.href.replace(/\/+$/, ''));
  }
  return link.href;
}
