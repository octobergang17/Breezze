import { useSyncExternalStore } from 'react';
import type { DetectedExtension } from '@bitchord/shared/bridge';
import { extensionQueryKey } from '@/extension/useExtension';
import { identityOf, useYtAuth, ytAuthSnapshot } from '@/extension/useYtAuth';
import { queryClient } from '@/lib/queryClient';

export const genres = [
  'Afrobeats', 'Amapiano', 'Bongo Flava', 'Classical', 'Electronic', 'Gospel', 'Hip-Hop', 'Jazz', 'Pop', 'R&B', 'Rock',
] as const;
export const moods = {
  Chill: 'chill music',
  Focus: 'focus instrumental music',
  Happy: 'feel-good music',
  Energetic: 'upbeat music',
  Workout: 'workout music',
  Relaxation: 'relaxing music',
  Party: 'party music',
  'Late night': 'late-night music',
} as const;

export type Selection = { genre: typeof genres[number] | ''; mood: keyof typeof moods | '' };
type Preferences = { status: 'complete'; selection: Selection } | { status: 'restart' };

const WELCOME_KEY = 'breezze:welcome-complete';
const KEY_PREFIX = 'breezze:discovery:';
const CHANGE = 'breezze:discovery-change';
const legacyKeys = ['bitchord:theme', 'bitchord:player', 'bitchord:addons', 'bitchord:history'];
const sessionValues = new Map<string, string>();
const preferencesKey = (scope: string) => KEY_PREFIX + encodeURIComponent(scope);
const scopeFor = (identity: string) => identity === 'anonymous' ? 'guest' : `channel:${identity}`;

function read(key: string): string | null {
  if (sessionValues.has(key)) return sessionValues.get(key) ?? null;
  try { return localStorage.getItem(key); } catch { return null; }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
    sessionValues.delete(key);
  } catch {
    sessionValues.set(key, value);
  }
}

function subscribe(listener: () => void): () => void {
  window.addEventListener('storage', listener);
  window.addEventListener(CHANGE, listener);
  return () => {
    window.removeEventListener('storage', listener);
    window.removeEventListener(CHANGE, listener);
  };
}

export function useDiscoveryProfile(): { scope: string; name: string } | null {
  const auth = useYtAuth();
  if (auth.state === 'checking') return null;
  if (auth.state === 'ready' && auth.auth.signedIn && auth.auth.active) {
    return { scope: scopeFor(identityOf(auth.auth)), name: auth.auth.active.name };
  }
  return { scope: 'guest', name: 'Guest' };
}

export function isCurrentDiscoveryScope(scope: string): boolean {
  const extension = queryClient.getQueryData<DetectedExtension | null>(extensionQueryKey);
  if (extension === undefined) return false;
  const current = extension?.info.capabilities.includes('yt.auth') ? scopeFor(identityOf(ytAuthSnapshot())) : 'guest';
  return scope === current;
}

function parsePreferences(raw: string | null): Preferences | null {
  if (!raw) return null;
  try {
    const record = JSON.parse(raw) as Preferences | null;
    if (record?.status === 'restart') return { status: 'restart' };
    if (record?.status !== 'complete') return null;
    const genre = record.selection?.genre;
    const mood = record.selection?.mood;
    return {
      status: 'complete',
      selection: {
        genre: genres.some((option) => option === genre) ? genre : '',
        mood: typeof mood === 'string' && Object.hasOwn(moods, mood) ? mood : '',
      },
    };
  } catch {
    return null;
  }
}

export function useDiscoveryPreferences(scope: string | null): Preferences | null {
  const raw = useSyncExternalStore(subscribe, () => scope === null ? null : read(preferencesKey(scope)));
  return parsePreferences(raw);
}

function hasVisitedBreezze(): boolean {
  return read(WELCOME_KEY) === '1' || legacyKeys.some((key) => read(key) !== null);
}

export function useHasVisitedBreezze(): boolean {
  return useSyncExternalStore(subscribe, hasVisitedBreezze);
}

export function saveDiscoveryPreferences(scope: string, selection: Selection | null): boolean {
  if (!isCurrentDiscoveryScope(scope)) return false;
  const record: Preferences = selection === null ? { status: 'restart' } : { status: 'complete', selection };
  write(preferencesKey(scope), JSON.stringify(record));
  write(WELCOME_KEY, '1');
  window.dispatchEvent(new Event(CHANGE));
  return true;
}
