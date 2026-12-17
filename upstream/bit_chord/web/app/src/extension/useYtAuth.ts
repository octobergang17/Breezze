import { hashKey, isCancelledError, useMutation, useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { BridgeCallError, type DetectedExtension, type YtAuthState } from '@bitchord/shared/bridge';
import { queryClient } from '@/lib/queryClient';
import { extensionQueryKey, useExtension } from './useExtension';
import { AuthReadGuard } from './authReadGuard';

/**
 * Who YouTube requests act as (prompt §5.3). The extension owns the session;
 * this is the page's copy of the names and pictures it reports, kept current
 * three ways: a read on start, the extension's pushes (Bridge.subscribe), and
 * a re-read when the tab regains focus, for the pushes a sleeping worker
 * missed.
 */

export const ytAuthQueryKey = ['yt', 'auth'] as const;

const SIGNED_OUT: YtAuthState = { browserSignedIn: false, connected: true, signedIn: false, accounts: [], active: null, problem: null };
const authReadGuard = new AuthReadGuard();
const authChangeGuard = new AuthReadGuard();

function detected(): DetectedExtension | null {
  return queryClient.getQueryData<DetectedExtension | null>(extensionQueryKey) ?? null;
}

function supportsAuth(extension: DetectedExtension | null): boolean {
  return !!extension?.info.capabilities.includes('yt.auth');
}

/** The current state, for code outside React (the music API, the player). */
export function ytAuthSnapshot(): YtAuthState {
  return queryClient.getQueryData<YtAuthState>(ytAuthQueryKey) ?? SIGNED_OUT;
}

/** A key for "who is asking", which changes whenever the answers YouTube gives would. */
export function identityOf(state: YtAuthState): string {
  return state.signedIn && state.active ? state.active.id : 'anonymous';
}

let lastIdentity: string | null = null;
/**
 * Who the cached ['music', …] queries were fetched as (getMusicClient notes
 * it). Not the same as the last state adopted: a browse request that ran
 * before the auth read came back (or after it failed) went out anonymous, and
 * that has to be noticed when the real identity arrives.
 */
let musicIdentity: string | null = null;

export function noteMusicIdentity(identity: string): void {
  musicIdentity ??= identity;
  if (musicIdentity !== identity) resetMusic();
  musicIdentity = identity;
}

function resetMusic(): void {
  musicIdentity = null;
  void queryClient.cancelQueries({ queryKey: ['music'] }).then(() => queryClient.resetQueries({ queryKey: ['music'] }));
}

/**
 * Takes in a new state. When the identity changes (sign-in, sign-out, a
 * channel switch), everything read as the old identity is dropped: the home
 * feed, the library, playlists, and the resolver's verdicts.
 */
function updateIdentity(state: YtAuthState): void {
  const identity = identityOf(state);
  if (lastIdentity !== null && identity !== lastIdentity) {
    // Loaded on demand: the resolver pulls in BotGuard, which the shell shouldn't.
    void import('@/playback/youtube/resolver').then((m) => m.onSessionChanged());
  }
  if (musicIdentity !== null && identity !== musicIdentity) resetMusic();
  lastIdentity = identity;
}

// A bridge can disappear or be replaced even with no account UI mounted.
// Retire its cached identity synchronously, before React resubscribes.
const extensionHash = hashKey(extensionQueryKey);
let authSource = detected();
queryClient.getQueryCache().subscribe(({ type, query }) => {
  if ((type !== 'updated' && type !== 'removed') || query.queryHash !== extensionHash) return;
  const current = detected();
  if (current === authSource) return;
  authSource = current;
  authReadGuard.invalidate();
  authChangeGuard.invalidate();
  updateIdentity(SIGNED_OUT);
  void queryClient.resetQueries({ queryKey: ytAuthQueryKey });
});

function publish(state: YtAuthState): void {
  authReadGuard.invalidate();
  // A query can still retry or commit its result after setQueryData.
  void queryClient.cancelQueries({ queryKey: ytAuthQueryKey });
  queryClient.setQueryData(ytAuthQueryKey, state);
  updateIdentity(state);
}

async function readAuth(refresh: boolean, signal?: AbortSignal): Promise<YtAuthState> {
  const extension = detected();
  if (!extension || !supportsAuth(extension)) {
    updateIdentity(SIGNED_OUT);
    return SIGNED_OUT;
  }
  const readToken = authReadGuard.begin();
  const stale = () => signal?.aborted || !authReadGuard.isCurrent(readToken) || detected() !== extension;
  let state: YtAuthState;
  try {
    state = await extension.bridge.call('yt.authState', { refresh }, { timeoutMs: 20_000, signal });
  } catch (error) {
    if (stale()) return ytAuthSnapshot();
    // Detection retains a known extension across missed pings. Do not retain
    // its private identity if the current bridge itself stops answering.
    if (error instanceof BridgeCallError && ['unavailable', 'timeout', 'unauthenticated'].includes(error.code)) {
      if (refresh) publish(SIGNED_OUT);
      else {
        queryClient.setQueryData(ytAuthQueryKey, SIGNED_OUT);
        updateIdentity(SIGNED_OUT);
      }
    }
    throw error;
  }
  if (stale()) return ytAuthSnapshot();
  if (refresh) publish(state);
  else updateIdentity(state);
  return state;
}

/** Waits for the extension and the first auth read, so the first browse request already knows who is asking. */
export async function ensureYtAuth(): Promise<YtAuthState> {
  const cached = queryClient.getQueryData<YtAuthState>(ytAuthQueryKey);
  if (cached) return cached;
  try {
    return await queryClient.fetchQuery({ queryKey: ytAuthQueryKey, queryFn: ({ signal }) => readAuth(false, signal), staleTime: 30_000 });
  } catch (error) {
    if (isCancelledError(error)) return ytAuthSnapshot();
    throw error;
  }
}

export type YtAuthStatus = { state: 'checking' } | { state: 'unavailable' } | { state: 'ready'; auth: YtAuthState };

export function useYtAuth(): YtAuthStatus {
  const extension = useExtension();
  const present = extension.state === 'present' ? extension.extension : null;
  const enabled = supportsAuth(present);
  const query = useQuery({
    queryKey: ytAuthQueryKey,
    queryFn: ({ signal }) => readAuth(false, signal),
    enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    retry: 1,
  });

  useEffect(() => {
    if (!present || !enabled) return;
    return present.bridge.subscribe((event) => {
      if (event.event !== 'yt.authState' || detected() !== present) return;
      authChangeGuard.invalidate();
      publish(event.data);
    });
  }, [present, enabled]);

  if (extension.state === 'checking' || (enabled && query.isPending)) return { state: 'checking' };
  if (!enabled) return { state: 'unavailable' };
  return { state: 'ready', auth: query.data ?? SIGNED_OUT };
}

async function changeAuth(change: (extension: DetectedExtension) => Promise<YtAuthState>): Promise<YtAuthState> {
  const extension = detected();
  if (!extension || !supportsAuth(extension)) throw new Error('The extension is not installed');
  const token = authChangeGuard.begin();
  const state = await change(extension);
  if (!authChangeGuard.isCurrent(token) || detected() !== extension) return ytAuthSnapshot();
  publish(state);
  return state;
}

/** Switches the channel requests act as. */
export function useSelectChannel() {
  return useMutation({
    mutationFn: (channelId: string) => changeAuth((extension) => extension.bridge.call('yt.selectChannel', { channelId })),
  });
}

/** Re-reads the accounts from YouTube rather than the extension's cache. */
export function useRefreshYtAuth() {
  return useMutation({ mutationFn: () => readAuth(true) });
}

/** Connect or disconnect BitChord from the browser's YouTube session (it stays signed in to Google). */
export function useSetConnected() {
  return useMutation({
    mutationFn: (connected: boolean) => changeAuth((extension) => extension.bridge.call('yt.setConnected', { connected })),
  });
}
