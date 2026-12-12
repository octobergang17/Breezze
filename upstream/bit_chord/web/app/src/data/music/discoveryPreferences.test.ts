// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest';
import { extensionQueryKey } from '@/extension/useExtension';
import { ytAuthQueryKey } from '@/extension/useYtAuth';
import { queryClient } from '@/lib/queryClient';
import { saveDiscoveryPreferences } from './discoveryPreferences';

afterEach(() => {
  queryClient.clear();
  localStorage.clear();
});

function channel(id: string) {
  queryClient.setQueryData(extensionQueryKey, { info: { capabilities: ['yt.auth'] } });
  queryClient.setQueryData(ytAuthQueryKey, { signedIn: true, active: { id } });
}

it('keeps saved genre and mood scoped when one channel restarts setup', () => {
  channel('channel-a');
  expect(saveDiscoveryPreferences('channel:channel-a', { genre: 'Rock', mood: 'Focus' })).toBe(true);
  channel('channel-b');
  expect(saveDiscoveryPreferences('channel:channel-b', { genre: 'Jazz', mood: 'Chill' })).toBe(true);
  expect(saveDiscoveryPreferences('channel:channel-a', null)).toBe(false);
  expect(saveDiscoveryPreferences('channel:channel-b', null)).toBe(true);
  expect(JSON.parse(localStorage.getItem('breezze:discovery:channel%3Achannel-a')!)).toEqual({
    status: 'complete', selection: { genre: 'Rock', mood: 'Focus' },
  });
  expect(JSON.parse(localStorage.getItem('breezze:discovery:channel%3Achannel-b')!)).toEqual({ status: 'restart' });
});

it('saves skipping as a complete guest setup after extension detection', () => {
  expect(saveDiscoveryPreferences('guest', { genre: '', mood: '' })).toBe(false);
  queryClient.setQueryData(extensionQueryKey, null);
  expect(saveDiscoveryPreferences('guest', { genre: '', mood: '' })).toBe(true);
  expect(JSON.parse(localStorage.getItem('breezze:discovery:guest')!)).toEqual({
    status: 'complete', selection: { genre: '', mood: '' },
  });
});
