// @vitest-environment happy-dom
import { QueryClientProvider } from '@tanstack/react-query';
import type { BridgeEvent, SpotifyAuthState, SpotifyPage, SpotifyTrack } from '@bitchord/shared/bridge';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { extensionQueryKey } from '@/extension/useExtension';
import { queryClient } from '@/lib/queryClient';
import { useSpotifyPlaylists, useSpotifyRows } from './queries';

const { extension, listeners } = vi.hoisted(() => {
  const listeners = new Set<(event: BridgeEvent) => void>();
  const extension = {
    info: { capabilities: ['spotify'] },
    bridge: {
      call: vi.fn(),
      subscribe: (listener: (event: BridgeEvent) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  };
  return { extension, listeners };
});

vi.mock('@/extension/bridge', () => ({ getBridge: () => extension.bridge }));
vi.mock('@/extension/useExtension', () => ({
  extensionQueryKey: ['extension'],
  useExtension: () => ({ state: 'present', extension }),
}));
vi.mock('@/data/music/api', () => ({ searchSongs: async () => [] }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Library() {
  const playlists = useSpotifyPlaylists();
  const { rows } = useSpotifyRows('liked');
  return <div>{playlists.data?.map((list) => list.name).join(',')} {rows.map((row) => row.title).join(',')}</div>;
}

function auth(): SpotifyAuthState {
  return { browserSignedIn: true, connected: true, signedIn: true, user: { name: 'Shared name', avatarUrl: null }, problem: null };
}

function track(title: string): SpotifyTrack {
  return { id: title, title, artist: 'Artist', album: 'Album', durationMs: 200_000, imageUrl: null };
}

it('drops private playlists and ignores late pages when the next account has the same name', async () => {
  let resolveOldPage!: (page: SpotifyPage<SpotifyTrack>) => void;
  const oldPage = new Promise<SpotifyPage<SpotifyTrack>>((resolve) => { resolveOldPage = resolve; });
  let account = 'A';
  extension.bridge.call.mockImplementation(async (method: string, params: { offset?: number }) => {
    if (method === 'spotify.authState') return auth();
    if (method === 'spotify.playlists') return { items: [{ id: 'liked', name: `Library ${account}` }], raw: 1, total: 1 };
    if (method === 'spotify.tracks') {
      if (account === 'A' && params.offset === 1) return oldPage;
      return { items: [track(`Private row ${account}`)], raw: 1, total: account === 'A' ? 2 : 1 };
    }
    throw new Error(`Unexpected method: ${method}`);
  });
  queryClient.setQueryData(extensionQueryKey, extension);
  const host = document.createElement('div');
  const root = createRoot(host);
  document.body.append(host);
  try {
    await act(async () => root.render(<QueryClientProvider client={queryClient}><Library /></QueryClientProvider>));
    await vi.waitFor(() => expect(host.textContent).toContain('Library A Private row A'));
    expect(extension.bridge.call).toHaveBeenCalledWith('spotify.tracks', { playlistId: 'liked', offset: 1 }, expect.anything());
    await act(async () => {
      account = 'B';
      const event = { event: 'spotify.authState', data: auth() } as const;
      listeners.forEach((listener) => listener(event));
      resolveOldPage({ items: [track('Late private row A')], raw: 1, total: 2 });
    });
    await vi.waitFor(() => expect(host.textContent).toContain('Library B Private row B'));
    expect(host.textContent).not.toContain('Private row A');
    expect(host.textContent).not.toContain('Late private row A');
  } finally {
    await act(async () => root.unmount());
    queryClient.clear();
    host.remove();
  }
});
