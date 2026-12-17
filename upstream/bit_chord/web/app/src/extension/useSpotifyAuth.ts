import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { DetectedExtension, SpotifyAuthState } from '@bitchord/shared/bridge';
import { queryClient } from '@/lib/queryClient';
import { extensionQueryKey, useExtension } from './useExtension';

/**
 * The browser's Spotify session as the extension reports it (prompt §7.1):
 * a name and a picture, never the cookie or a token. Kept current like the
 * YouTube one: a read on start, the extension's pushes, a re-read on focus.
 */

export const spotifyAuthQueryKey = ['spotify', 'auth'] as const;

const SIGNED_OUT: SpotifyAuthState = { browserSignedIn: false, connected: true, signedIn: false, user: null, problem: null };
interface SpotifyAuthObservation { auth: SpotifyAuthState; cacheScope: number }
let nextCacheScope = 0;
const observedSnapshots = new WeakSet<SpotifyAuthState>();

function detected(): DetectedExtension | null {
  return queryClient.getQueryData<DetectedExtension | null>(extensionQueryKey) ?? null;
}

const supported = (extension: DetectedExtension | null) => !!extension?.info.capabilities.includes('spotify');

function currentObservation(): SpotifyAuthObservation | undefined {
  return queryClient.getQueryData<SpotifyAuthObservation>(spotifyAuthQueryKey);
}

function adopt(state: SpotifyAuthState): SpotifyAuthObservation {
  const before = currentObservation();
  // Multiple mounted consumers can receive the same bridge event.
  if (before && observedSnapshots.has(state)) return before;
  observedSnapshots.add(state);
  // Display names and avatars cannot establish that two observations belong to the same account.
  const observation = { auth: state, cacheScope: ++nextCacheScope };
  void queryClient.cancelQueries({ queryKey: ['spotify', 'data'] });
  queryClient.removeQueries({ queryKey: ['spotify', 'data'], type: 'inactive' });
  queryClient.setQueryData(spotifyAuthQueryKey, observation);
  return observation;
}

async function readAuth(refresh: boolean): Promise<SpotifyAuthObservation> {
  const extension = detected();
  if (!extension || !supported(extension)) return adopt({ ...SIGNED_OUT });
  const before = currentObservation();
  const state = await extension.bridge.call('spotify.authState', { refresh }, { timeoutMs: 30_000 });
  const current = currentObservation();
  if (current && current !== before) return current;
  return adopt(detected() === extension ? state : { ...SIGNED_OUT });
}

export type SpotifyAuthStatus = { state: 'checking' } | { state: 'unavailable' } | ({ state: 'ready' } & SpotifyAuthObservation);

export function useSpotifyAuth(): SpotifyAuthStatus {
  const extension = useExtension();
  const present = extension.state === 'present' ? extension.extension : null;
  const enabled = supported(present);
  const query = useQuery({
    queryKey: spotifyAuthQueryKey,
    queryFn: () => readAuth(false),
    enabled,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: 1,
  });

  useEffect(() => {
    if (!present || !enabled) return;
    return present.bridge.subscribe((event) => {
      if (event.event === 'spotify.authState') adopt(event.data);
    });
  }, [present, enabled]);

  if (extension.state === 'checking' || (enabled && query.isPending)) return { state: 'checking' };
  if (!enabled) return { state: 'unavailable' };
  return { state: 'ready', ...(query.data ?? { auth: SIGNED_OUT, cacheScope: 0 }) };
}

export function useSpotifyCacheScope(): number | null {
  const status = useSpotifyAuth();
  return status.state === 'ready' && status.auth.signedIn ? status.cacheScope : null;
}

export function isCurrentSpotifyCacheScope(scope: number): boolean {
  const current = currentObservation();
  return !!current?.auth.signedIn && current.cacheScope === scope && supported(detected());
}

/** True once Spotify requests will be made as the user. */
export function useSpotifySignedIn(): boolean {
  const status = useSpotifyAuth();
  return status.state === 'ready' && status.auth.signedIn;
}

export function useSetSpotifyConnected() {
  return useMutation({
    mutationFn: async (connected: boolean) => {
      const extension = detected();
      if (!extension) throw new Error('The extension is not installed');
      return extension.bridge.call('spotify.setConnected', { connected });
    },
    onSuccess: adopt,
  });
}

export function useRefreshSpotifyAuth() {
  return useMutation({ mutationFn: () => readAuth(true) });
}

export function openSpotifySignIn(): void {
  void detected()?.bridge.call('spotify.signIn', {});
}
