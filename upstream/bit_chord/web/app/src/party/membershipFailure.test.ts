import { describe, expect, it, vi } from 'vitest';
import { applyCurrentMembershipFailure } from './membershipFailure';

describe('membership failure reconciliation', () => {
  it.each([401, 404])('applies a terminal %i for the active membership', async (status) => {
    const failure = vi.fn();
    await applyCurrentMembershipFailure(
      async () => new Response(null, { status }), () => true,
      async (response) => response.status, failure,
    );
    expect(failure).toHaveBeenCalledTimes(1);
    expect(failure).toHaveBeenCalledWith(status);
  });

  it('ignores a late response after switching or leaving', async () => {
    let current = true;
    const failure = vi.fn();
    const decode = vi.fn(async (response: Response) => response.status);
    const pending = applyCurrentMembershipFailure(
      async () => { current = false; return new Response(null, { status: 401 }); },
      () => current, decode, failure,
    );
    await pending;
    expect(decode).not.toHaveBeenCalled();
    expect(failure).not.toHaveBeenCalled();
  });

  it('rechecks identity after asynchronous error decoding', async () => {
    let current = true;
    const failure = vi.fn();
    await applyCurrentMembershipFailure(
      async () => new Response(null, { status: 404 }), () => current,
      async (response) => { current = false; return response.status; }, failure,
    );
    expect(failure).not.toHaveBeenCalled();
  });

  it.each([200, 403, 429, 503])('does not treat %i as a terminal membership failure', async (status) => {
    const failure = vi.fn();
    const decode = vi.fn(async (response: Response) => response.status);
    await applyCurrentMembershipFailure(
      async () => new Response(null, { status }), () => true, decode, failure,
    );
    expect(decode).not.toHaveBeenCalled();
    expect(failure).not.toHaveBeenCalled();
  });
});
