import { config } from '@/config';
import { desktop } from '@/desktop';
import { create } from 'zustand';

/**
 * Tells the configured Breezze service this tab is open for aggregate listener
 * counts. One small POST every few minutes while the tab is open; the
 * server sets the interval in each reply. Closing the tab lets the service
 * remove the session during the next count refresh. If the close is lost,
 * the session expires after its heartbeat window.
 *
 * Requests contain a random installation UUID, an ephemeral page session UUID
 * and the platform. The session UUID keeps a closing tab from removing another
 * tab's presence. No listener identity or playback information is sent.
 */

const ID_KEY = 'breezze:presence-id';
const ENABLED_KEY = 'breezze:presence-enabled';

function readEnabled(): boolean | undefined {
  try { return localStorage.getItem(ENABLED_KEY) === '1'; } catch { return undefined; }
}

let sessionOnlyConsent = false;

/** Optional aggregate presence, independent of playback and party membership. */
export const usePresenceSettings = create<{ enabled: boolean; setEnabled: (enabled: boolean) => void }>()((set) => ({
  enabled: readEnabled() ?? false,
  setEnabled: (enabled) => {
    try {
      localStorage.setItem(ENABLED_KEY, enabled ? '1' : '0');
      sessionOnlyConsent = false;
    } catch {
      sessionOnlyConsent = true;
    }
    set({ enabled });
  },
}));
const DEFAULT_INTERVAL_SEC = 300;
const MIN_INTERVAL_SEC = 60;
const MAX_INTERVAL_SEC = 3600;
const REQUEST_TIMEOUT_MS = 15_000;
type PresenceIdentity = { id: string; sessionId: string };
type PresenceSession = { identity?: PresenceIdentity; controller: AbortController };

let fallbackId: string | undefined;

function installId(): string {
  let fresh: string | undefined;
  try {
    const held = localStorage.getItem(ID_KEY);
    if (held) return held;
    fresh = fallbackId ?? crypto.randomUUID();
    localStorage.setItem(ID_KEY, fresh);
    return localStorage.getItem(ID_KEY) || fresh;
  } catch {
    return fallbackId ??= fresh ?? crypto.randomUUID();
  }
}

export function startLivePresence(): () => void {
  const server = config.partyServerUrl.replace(/\/+$/, '');
  if (!server) return () => {};
  const endpoint = `${server}/api/presence`;
  // The desktop app sends its requests without an Origin, as the phone does
  // (web/desktop/src/main.ts), and the server takes "browser" only with one.
  const platform = desktop ? 'pc' : 'browser';
  let session: PresenceSession | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pageOpen = true;

  const send = (identity: PresenceIdentity, open: boolean, signal?: AbortSignal) => fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...identity, platform, open }),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    // Only the close needs to outlive the page.
    keepalive: !open,
    signal,
  });

  const loop = async (identity: PresenceIdentity, signal: AbortSignal, intervalSec: number) => {
    if (signal.aborted || !usePresenceSettings.getState().enabled) return;
    // Bound each request independently from the session so a hung network
    // does not stop the heartbeat loop or leave work running after revocation.
    const request = new AbortController();
    const abortRequest = () => request.abort();
    signal.addEventListener('abort', abortRequest, { once: true });
    const timeout = setTimeout(abortRequest, REQUEST_TIMEOUT_MS);
    try {
      const response = await send(identity, true, request.signal);
      if (response.ok && !request.signal.aborted) {
        const reply = (await response.json()) as { intervalSec?: unknown };
        if (typeof reply.intervalSec === 'number' && Number.isFinite(reply.intervalSec)) {
          intervalSec = reply.intervalSec;
        }
      }
    } catch {
      // Retry at the next interval while the same session is active.
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener('abort', abortRequest);
    }
    if (signal.aborted || !usePresenceSettings.getState().enabled) return;
    const base = Math.min(Math.max(intervalSec, MIN_INTERVAL_SEC), MAX_INTERVAL_SEC) * 1000;
    timer = setTimeout(() => void loop(identity, signal, intervalSec), base + (Math.random() * 0.2 - 0.1) * base);
  };

  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
    if (!session) return;
    const { identity, controller } = session;
    session = undefined;
    controller.abort();
    // The server may already have received an aborted heartbeat for this session.
    if (identity) void send(identity, false).catch(() => { /* the server expires unreachable sessions */ });
  };

  const synchronize = () => {
    if (!pageOpen || !usePresenceSettings.getState().enabled) {
      stop();
    } else if (!session) {
      const active: PresenceSession = { controller: new AbortController() };
      session = active;
      const { signal } = active.controller;
      const begin = () => {
        if (signal.aborted || active.identity) return;
        // Another document can revoke consent while this tab is waiting for the lock.
        const enabled = sessionOnlyConsent ? undefined : readEnabled();
        if (enabled === false) {
          usePresenceSettings.setState({ enabled });
          return;
        }
        active.identity = { id: installId(), sessionId: crypto.randomUUID() };
        void loop(active.identity, signal, DEFAULT_INTERVAL_SEC);
      };
      // Only one document can create the initially missing shared installation ID.
      try {
        const locks = navigator.locks;
        if (locks) {
          void locks.request(ID_KEY, { signal }, begin).catch(begin);
          return;
        }
      } catch { /* restricted browser context */ }
      begin();
    }
  };
  const refreshConsent = () => {
    const enabled = sessionOnlyConsent ? undefined : readEnabled();
    if (enabled !== undefined && enabled !== usePresenceSettings.getState().enabled) {
      usePresenceSettings.setState({ enabled });
    } else {
      synchronize();
    }
  };
  const onPageHide = () => {
    pageOpen = false;
    stop();
  };
  const onPageShow = () => {
    pageOpen = true;
    refreshConsent();
  };
  const onStorage = (event: StorageEvent) => {
    let storage: Storage;
    try { storage = localStorage; } catch { return; }
    if (event.storageArea !== storage) return;
    if (event.key === ENABLED_KEY || event.key === null) {
      sessionOnlyConsent = false;
      refreshConsent();
    }
    // Tabs that could not acquire a lock converge on the ID currently in storage.
    if (event.key === ID_KEY && session?.identity) {
      let storedId: string | null;
      try { storedId = storage.getItem(ID_KEY); } catch { return; }
      if (storedId && session.identity.id !== storedId) {
        stop();
        synchronize();
      }
    }
  };

  // Subscribe directly so revocation takes effect synchronously without waiting for a React effect.
  const unsubscribe = usePresenceSettings.subscribe(synchronize);
  window.addEventListener('storage', onStorage);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);
  refreshConsent();
  return () => {
    unsubscribe();
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('pageshow', onPageShow);
    stop();
  };
}
