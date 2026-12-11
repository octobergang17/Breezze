import { config } from '@/config';
import { desktop } from '@/desktop';
import { create } from 'zustand';

/**
 * Tells the configured Breezze service this tab is open, so it can count the web player
 * beside the phone and PC apps (`GET /api/stats/live`), as the apps do
 * (Presence.kt). One small POST every few minutes while the tab is open; the
 * server sets the interval in each reply. Closing the tab sends a
 * close so the count drops straight away; if that is lost, the server forgets
 * the tab a minute or two after its last ping.
 *
 * Only a random per-browser UUID and the platform are sent, never anything
 * about the listener or what they play.
 */

const ID_KEY = 'breezze:presence-id';
const ENABLED_KEY = 'breezze:presence-enabled';

function readEnabled(): boolean {
  try { return localStorage.getItem(ENABLED_KEY) === '1'; } catch { return false; }
}

/** Optional aggregate presence, independent of playback and party membership. */
export const usePresenceSettings = create<{ enabled: boolean; setEnabled: (enabled: boolean) => void }>()((set) => ({
  enabled: readEnabled(),
  setEnabled: (enabled) => {
    try { localStorage.setItem(ENABLED_KEY, enabled ? '1' : '0'); } catch { /* session-only preference */ }
    set({ enabled });
  },
}));
const DEFAULT_INTERVAL_SEC = 300;
const MIN_INTERVAL_SEC = 60;
const MAX_INTERVAL_SEC = 3600;

function installId(): string {
  try {
    const held = localStorage.getItem(ID_KEY);
    if (held) return held;
    const fresh = crypto.randomUUID();
    localStorage.setItem(ID_KEY, fresh);
    return fresh;
  } catch {
    // Storage blocked: an id per page load still counts this tab once.
    return crypto.randomUUID();
  }
}

export function startLivePresence(): () => void {
  const server = config.partyServerUrl.replace(/\/+$/, '');
  if (!server || !usePresenceSettings.getState().enabled) return () => {};
  const endpoint = `${server}/api/presence`;
  const id = installId();
  // The desktop app sends its requests without an Origin, as the phone does
  // (web/desktop/src/main.ts), and the server takes "browser" only with one.
  const platform = desktop ? 'pc' : 'browser';
  let intervalSec = DEFAULT_INTERVAL_SEC;
  let announced = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  let active = false;
  let generation = 0;

  const send = async (open: boolean, epoch: number) => {
    // Set before sending: a ping that times out may still have been counted, so it still needs a close.
    announced = open;
    try {
      // keepalive lets the close outlive the page.
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, platform, open }),
        keepalive: true,
      });
      if (!response.ok) return;
      const reply = (await response.json()) as { intervalSec?: unknown };
      if (open && epoch === generation && typeof reply.intervalSec === 'number' && Number.isFinite(reply.intervalSec)) intervalSec = reply.intervalSec;
    } catch {
      // Offline or the server is down. The next ping is soon enough.
    }
  };

  const loop = async (epoch: number) => {
    if (disposed || !active || epoch !== generation) return;
    await send(true, epoch);
    // A pending fetch must never revive a hidden or unmounted session.
    if (disposed || !active || epoch !== generation) return;
    const base = Math.min(Math.max(intervalSec, MIN_INTERVAL_SEC), MAX_INTERVAL_SEC) * 1000;
    timer = setTimeout(() => void loop(epoch), base + (Math.random() * 0.2 - 0.1) * base);
  };

  const onPageHide = () => {
    active = false;
    generation++;
    clearTimeout(timer);
    timer = undefined;
    if (announced) void send(false, generation);
  };
  const onPageShow = () => {
    if (disposed || active) return;
    active = true;
    void loop(++generation);
  };

  onPageShow();
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);
  return () => {
    if (disposed) return;
    disposed = true;
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('pageshow', onPageShow);
    onPageHide();
  };
}
