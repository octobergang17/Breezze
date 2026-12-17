// @vitest-environment happy-dom
import { CancelledError, QueryClientProvider, type InfiniteData } from '@tanstack/react-query';
import type { YtAuthState } from '@bitchord/shared/bridge';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

const listener = vi.hoisted(() => ({ id: 'listener-a' as string | null, capabilities: ['yt', 'yt.auth'] }));

vi.mock('@/extension/useExtension', () => ({
  extensionQueryKey: ['extension'],
  useExtension: () => ({ state: 'present', extension: { info: { capabilities: listener.capabilities } } }),
}));

vi.mock('@/extension/useYtAuth', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/extension/useYtAuth')>();
  const state = (): YtAuthState => ({
    browserSignedIn: listener.id !== null,
    connected: true,
    signedIn: listener.id !== null,
    active: listener.id ? { id: listener.id, name: listener.id, brand: false, handle: null, avatarUrl: null, authUser: '0' } : null,
    accounts: [],
    problem: null,
  });
  return {
    ...original,
    ytAuthSnapshot: state,
    useYtAuth: () => ({ state: 'ready', auth: state() }),
  };
});

vi.mock('./api', async (importOriginal) => ({
  ...await importOriginal<typeof import('./api')>(),
  fetchHome: vi.fn(() => new Promise(() => {})),
  fetchLibrary: vi.fn(() => new Promise(() => {})),
  fetchSearch: vi.fn(() => new Promise(() => {})),
}));

import { queryClient } from '@/lib/queryClient';
import { fetchHome, fetchSearch, type Paged } from './api';
import { homeQuery, libraryQuery, searchQuery, useHome, useLibrary, useSearch, useYouTubeReady } from './queries';
import type { BrowsePage, SearchResults, Shelf } from './types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function page<T>(data: T): InfiniteData<Paged<T>> {
  return { pages: [{ data, next: null }], pageParams: [null] };
}

function seedListener(identity: string, label: string) {
  queryClient.setQueryData(homeQuery(identity).queryKey, page<Shelf[]>([
    { title: `${label} Home`, strapline: null, layout: 'tracks', items: [], seeAll: null },
  ]));
  queryClient.setQueryData(libraryQuery('recent', identity).queryKey, page<BrowsePage>({
    title: `${label} History`, shelves: [], grid: [], tracks: [],
  }));
}

function ListenerShelves() {
  const home = useHome();
  const history = useLibrary('recent');
  return (
    <>
      <div>{home.data?.pages[0]?.data[0]?.title ?? 'Loading Home'}</div>
      <div>{history.data?.pages[0]?.data.title ?? 'No listening history'}</div>
    </>
  );
}

it('hides cached personal shelves immediately when the listener signs out or switches channel', async () => {
  listener.id = 'listener-a';
  seedListener('listener-a', 'First listener');
  const element = document.createElement('div');
  const root = createRoot(element);
  const render = () => root.render(<QueryClientProvider client={queryClient}><ListenerShelves /></QueryClientProvider>);
  try {
    await act(async () => render());
    expect(element.textContent).toBe('First listener HomeFirst listener History');

    listener.id = 'listener-b';
    await act(async () => render());
    expect(element.textContent).toBe('Loading HomeNo listening history');

    await act(async () => seedListener('listener-b', 'Second listener'));
    await vi.waitFor(() => expect(element.textContent).toBe('Second listener HomeSecond listener History'));

    listener.id = null;
    await act(async () => render());
    expect(element.textContent).toBe('Loading HomeNo listening history');
  } finally {
    await act(async () => root.unmount());
    queryClient.clear();
  }
});

it('discards a personalized response that completes after the selected channel changes', async () => {
  listener.id = 'listener-a';
  let finish!: (result: Paged<Shelf[]>) => void;
  const response = new Promise<Paged<Shelf[]>>((resolve) => { finish = resolve; });
  vi.mocked(fetchHome).mockClear().mockReturnValueOnce(response);
  const options = homeQuery('listener-a');
  try {
    const oldRequest = queryClient.fetchInfiniteQuery(options);
    const rejected = expect(oldRequest).rejects.toBeInstanceOf(CancelledError);
    await vi.waitFor(() => expect(fetchHome).toHaveBeenCalledOnce());
    listener.id = 'listener-b';
    finish({ data: [{ title: 'Old feed', strapline: null, layout: 'tracks', items: [], seeAll: null }], next: null });
    await rejected;
    expect(queryClient.getQueryData(options.queryKey)).toBeUndefined();
  } finally {
    queryClient.clear();
  }
});

function catalogResult(title: string): SearchResults {
  return {
    albums: [], artists: [], playlists: [], songs: [], videos: [],
    top: [{
      kind: 'song', id: 'recording', title, subtitle: '', artists: [], album: null,
      thumbnail: null, wide: false, durationSec: null, explicit: false,
    }],
  };
}

function CatalogSearch() {
  const { missing } = useYouTubeReady();
  const results = useSearch('song');
  return <>{missing ? 'Catalog unavailable' : results.data?.top[0]?.title ?? 'Loading search'}</>;
}

it('uses the current channel search cache and reports a companion without the catalog capability', async () => {
  listener.id = 'listener-a';
  const element = document.createElement('div');
  const root = createRoot(element);
  const render = () => root.render(<QueryClientProvider client={queryClient}><CatalogSearch /></QueryClientProvider>);
  try {
    queryClient.setQueryData(searchQuery('song', 'listener-a').queryKey, catalogResult('First channel result'));
    queryClient.setQueryData(searchQuery('song', 'listener-b').queryKey, catalogResult('Second channel result'));
    await act(async () => render());
    expect(element.textContent).toBe('First channel result');
    listener.id = 'listener-b';
    await act(async () => render());
    expect(element.textContent).toBe('Second channel result');
    listener.capabilities = ['yt.auth'];
    await act(async () => render());
    expect(element.textContent).toBe('Catalog unavailable');
  } finally {
    listener.capabilities = ['yt', 'yt.auth'];
    await act(async () => root.unmount());
    queryClient.clear();
  }
});

it('discards catalog search results that complete after a channel switch', async () => {
  listener.id = 'listener-a';
  let finish!: (result: SearchResults) => void;
  const response = new Promise<SearchResults>((resolve) => { finish = resolve; });
  vi.mocked(fetchSearch).mockClear().mockReturnValueOnce(response);
  const options = searchQuery('song', 'listener-a');
  try {
    const request = queryClient.fetchQuery(options);
    const rejected = expect(request).rejects.toBeInstanceOf(CancelledError);
    await vi.waitFor(() => expect(fetchSearch).toHaveBeenCalledWith('song'));
    listener.id = 'listener-b';
    finish(catalogResult('Old channel result'));
    await rejected;
    expect(queryClient.getQueryData(options.queryKey)).toBeUndefined();
  } finally {
    queryClient.clear();
  }
});
