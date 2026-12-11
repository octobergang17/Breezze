/* Generated version and asset manifest are substituted at build time. */
const PREFIX = 'breezze-offline-shell-';
const CACHE = PREFIX + '__CACHE_VERSION__';
const PATHS = __PRECACHE_PATHS__;
const STATIC = new Set(PATHS);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE);
      await cache.addAll(PATHS.map(path => new Request(path, { cache: 'reload', credentials: 'same-origin' })));
    } catch (error) {
      await caches.delete(CACHE);
      throw error;
    }
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Keep old version caches for existing tabs still using their old chunks.
    // The browser may reclaim them; never touch unrelated or user-media caches.
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.search) return;
  if (request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/offline')) {
    event.respondWith((async () => {
      try { return await fetch(request, { cache: 'no-store' }); }
      catch {
        if (url.pathname === '/') return Response.redirect(new URL('/offline', url));
        return (await caches.open(CACHE)).match('/index.html').then(response => response ?? Response.error());
      }
    })());
  } else if (STATIC.has(url.pathname) && url.pathname !== '/index.html') {
    event.respondWith((async () => {
      const cached = await (await caches.open(CACHE)).match(url.pathname);
      return cached ?? fetch(request);
    })());
  }
});
