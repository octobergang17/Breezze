import { describe, expect, it } from 'vitest';
import { AuthReadGuard } from './authReadGuard';

describe('AuthReadGuard', () => {
  it('rejects an auth read superseded by a channel or sign-out event', () => {
    const guard = new AuthReadGuard();
    const stale = guard.begin();
    guard.invalidate();
    expect(guard.isCurrent(stale)).toBe(false);
  });

  it('accepts the latest auth read', () => {
    const guard = new AuthReadGuard();
    const latest = guard.begin();
    expect(guard.isCurrent(latest)).toBe(true);
  });

  it('tracks separate reads in start order', () => {
    const guard = new AuthReadGuard();
    const old = guard.begin();
    const current = guard.begin();
    expect(guard.isCurrent(old)).toBe(false);
    expect(guard.isCurrent(current)).toBe(true);
  });
});
