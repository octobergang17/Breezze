// @vitest-environment happy-dom
import { BridgeCallError, type BridgeEvent, type YtAuthState } from '@bitchord/shared/bridge';
import { QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { queryClient } from '@/lib/queryClient';
import { extensionQueryKey } from './useExtension';
import {
  ensureYtAuth, identityOf, noteMusicIdentity, useRefreshYtAuth, useSelectChannel, useSetConnected,
  useYtAuth, ytAuthQueryKey, ytAuthSnapshot,
} from './useYtAuth';

vi.mock('@/playback/youtube/resolver', () => ({ onSessionChanged: vi.fn() }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function account(id: string | null): YtAuthState {
  return {
    browserSignedIn: !!id, connected: true, signedIn: !!id, accounts: [], problem: null,
    active: id ? { id, authUser: '0', name: id, handle: null, avatarUrl: null, brand: false } : null,
  };
}

function pendingRead() {
  let resolve!: (state: YtAuthState) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<YtAuthState>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function extension() {
  const listeners = new Set<(event: BridgeEvent) => void>();
  const bridge = {
    call: vi.fn(),
    subscribe(listener: (event: BridgeEvent) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const push = (data: YtAuthState) => listeners.forEach((listener) => listener({ event: 'yt.authState', data }));
  return { detected: { info: { capabilities: ['yt.auth'] }, bridge }, call: bridge.call, listeners, push };
}

let refresh: ReturnType<typeof useRefreshYtAuth>['mutateAsync'];
let select: ReturnType<typeof useSelectChannel>['mutateAsync'];
let connect: ReturnType<typeof useSetConnected>['mutateAsync'];

function Account() {
  const status = useYtAuth();
  refresh = useRefreshYtAuth().mutateAsync;
  select = useSelectChannel().mutateAsync;
  connect = useSetConnected().mutateAsync;
  return <span>{status.state === 'ready' ? identityOf(status.auth) : status.state}</span>;
}

let root: ReturnType<typeof createRoot>;
async function mount(provider: ReturnType<typeof extension>) {
  queryClient.setQueryData(extensionQueryKey, provider.detected);
  const host = document.createElement('div');
  root = createRoot(host);
  await act(async () => root.render(<QueryClientProvider client={queryClient}><Account /></QueryClientProvider>));
  expect(provider.listeners.size).toBe(1);
  return host;
}

afterEach(async () => {
  await act(async () => root.unmount());
  queryClient.clear();
});

for (const outcome of ['success', 'failure']) {
  const settle = (read: ReturnType<typeof pendingRead>) => outcome === 'success'
    ? read.resolve(account('old'))
    : read.reject(new Error('old session expired'));

  for (const id of [null, 'channel-b']) {
    it(`keeps the ${id ?? 'sign-out'} push after a late read ${outcome}`, async () => {
      const provider = extension();
      const old = pendingRead();
      provider.call.mockReturnValueOnce(old.promise).mockResolvedValue(account('old'));
      const host = await mount(provider);
      const awaited = ensureYtAuth();
      const next = account(id);
      await act(async () => { provider.push(next); settle(old); });
      expect(await awaited).toEqual(next);
      expect(ytAuthSnapshot()).toEqual(next);
      expect(queryClient.getQueryState(ytAuthQueryKey)).toMatchObject({ status: 'success', fetchStatus: 'idle' });
      expect(provider.call).toHaveBeenCalledOnce();
      await vi.waitFor(() => expect(host.textContent).toBe(id ?? 'anonymous'));
    });
  }

  for (const replacement of [false, true]) {
    it(`rejects an old bridge's events and late read ${outcome} after ${replacement ? 'replacement' : 'removal'}`, async () => {
      const provider = extension();
      provider.call.mockResolvedValueOnce(account('old'));
      const host = await mount(provider);
      await vi.waitFor(() => expect(host.textContent).toBe('old'));
      noteMusicIdentity('old');
      queryClient.setQueryData(['music', 'library', 'old'], 'private');
      const old = pendingRead();
      provider.call.mockReturnValueOnce(old.promise);
      let request!: Promise<YtAuthState>;
      await act(async () => { request = refresh(); });
      const next = extension();
      const current = pendingRead();
      next.call.mockReturnValueOnce(current.promise);
      await act(async () => {
        queryClient.setQueryData(extensionQueryKey, replacement ? next.detected : null);
        provider.push(account('late push'));
        expect(ytAuthSnapshot().signedIn).toBe(false);
        settle(old);
        await request;
      });
      expect(queryClient.getQueryData(['music', 'library', 'old'])).toBeUndefined();
      await vi.waitFor(() => expect(provider.listeners.size).toBe(0));
      if (replacement) {
        expect(next.call).toHaveBeenCalledOnce();
        await act(async () => current.resolve(account('new')));
      }
      await vi.waitFor(() => expect(host.textContent).toBe(replacement ? 'new' : 'unavailable'));
      expect(identityOf(await ensureYtAuth())).toBe(replacement ? 'new' : 'anonymous');
    });
  }

  it(`preserves the latest refresh after an earlier read ${outcome}`, async () => {
    const provider = extension();
    const old = pendingRead();
    provider.call.mockReturnValueOnce(old.promise).mockResolvedValueOnce(account('new'));
    const host = await mount(provider);
    await act(async () => { await refresh(); settle(old); });
    expect(ytAuthSnapshot()).toEqual(account('new'));
    expect(queryClient.getQueryState(ytAuthQueryKey)).toMatchObject({ status: 'success', fetchStatus: 'idle' });
    await vi.waitFor(() => expect(host.textContent).toBe('new'));
    expect(provider.call).toHaveBeenCalledTimes(2);
  });
}

it('applies channel and disconnect responses even when the extension push is missed', async () => {
  const provider = extension();
  const old = pendingRead();
  const disconnected = { ...account(null), connected: false };
  provider.call.mockReturnValueOnce(old.promise).mockResolvedValueOnce(account('new')).mockResolvedValueOnce(disconnected);
  const host = await mount(provider);
  await act(async () => { await select('new'); old.resolve(account('old')); });
  await vi.waitFor(() => expect(host.textContent).toBe('new'));
  await act(async () => { await connect(false); });
  expect(ytAuthSnapshot()).toEqual(disconnected);
});

it('drops the previous session when the retained bridge stops answering and can recover', async () => {
  const provider = extension();
  const error = new BridgeCallError('unavailable', 'Worker unavailable');
  provider.call.mockResolvedValueOnce(account('old')).mockRejectedValueOnce(error).mockResolvedValueOnce(account('new'));
  const host = await mount(provider);
  await vi.waitFor(() => expect(host.textContent).toBe('old'));
  await act(async () => { await expect(refresh()).rejects.toBe(error); });
  expect(ytAuthSnapshot().signedIn).toBe(false);
  await act(async () => { await refresh(); });
  await vi.waitFor(() => expect(host.textContent).toBe('new'));
});

it('ignores a mutation result from a replaced bridge', async () => {
  const provider = extension();
  const change = pendingRead();
  provider.call.mockResolvedValueOnce(account('old')).mockReturnValueOnce(change.promise);
  const host = await mount(provider);
  await vi.waitFor(() => expect(host.textContent).toBe('old'));
  let request!: Promise<YtAuthState>;
  await act(async () => { request = select('late'); });
  const next = extension();
  next.call.mockResolvedValueOnce(account('new'));
  await act(async () => { queryClient.setQueryData(extensionQueryKey, next.detected); });
  await vi.waitFor(() => expect(host.textContent).toBe('new'));
  await act(async () => { change.resolve(account('late')); await request; });
  expect(ytAuthSnapshot()).toEqual(account('new'));
});

it('does not let an older manual refresh suppress a successful switch if its push is missed', async () => {
  const provider = extension();
  const old = pendingRead();
  const change = pendingRead();
  provider.call.mockResolvedValueOnce(account('old')).mockReturnValueOnce(old.promise).mockReturnValueOnce(change.promise);
  const host = await mount(provider);
  await vi.waitFor(() => expect(host.textContent).toBe('old'));
  let read!: Promise<YtAuthState>;
  let request!: Promise<YtAuthState>;
  await act(async () => { read = refresh(); });
  await act(async () => { request = select('new'); });
  await act(async () => { old.resolve(account('old')); await read; });
  await act(async () => { change.resolve(account('new')); await request; });
  expect(ytAuthSnapshot()).toEqual(account('new'));
});
