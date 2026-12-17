import { describe, expect, it } from 'vitest';
import { MembershipAttemptGate } from './membershipAttempt';

describe('party membership mutation lifecycle', () => {
  it('prevents overlapping create and join operations', () => {
    const gate = new MembershipAttemptGate();
    const first = gate.begin()!;
    expect(gate.busy).toBe(true);
    expect(gate.begin()).toBeNull();
    expect(gate.isCurrent(first)).toBe(true);
    gate.finish(first);
    expect(gate.busy).toBe(false);
    const next = gate.begin()!;
    expect(next).not.toBe(first);
    expect(gate.isCurrent(first)).toBe(false);
    expect(gate.isCurrent(next)).toBe(true);
  });
  it('cancels a late server result without admitting a second operation during cleanup', () => {
    const gate = new MembershipAttemptGate();
    const first = gate.begin()!;
    gate.cancel();
    expect(gate.isCurrent(first)).toBe(false);
    expect(gate.begin()).toBeNull();
    gate.finish(first);
    const next = gate.begin()!;
    gate.finish(first);
    expect(gate.isCurrent(next)).toBe(true);
  });
  it('handles repeated leave and stale cleanup when idle', () => {
    const gate = new MembershipAttemptGate();
    gate.cancel();
    gate.cancel();
    expect(gate.busy).toBe(false);
    const next = gate.begin()!;
    gate.finish(next - 1);
    expect(gate.isCurrent(next)).toBe(true);
    gate.finish(next);
    expect(gate.busy).toBe(false);
  });
});
