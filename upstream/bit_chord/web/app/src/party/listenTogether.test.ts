import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { joinParty, leaveParty, resumeSession, useParty } from './listenTogether';

vi.mock('@/extension/useYtAuth', () => ({
  ytAuthSnapshot: () => ({ signedIn: true, active: { authUser: '0', id: 'listener', name: 'Listener' } }),
}));

class Socket {
  static OPEN = 1;
  static sockets: Socket[] = [];
  readyState = 0;
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (event: { data: string }) => void;
  constructor() { Socket.sockets.push(this); }
  close() { this.readyState = 3; this.onclose?.(); }
  open() { this.readyState = Socket.OPEN; this.onopen?.(); }
  send() {}
}

const server = 'https://rooms.example';
function deferredResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((done) => { resolve = done; });
  return { promise, resolve };
}

let statusRequest: ReturnType<typeof deferredResponse>;
let joinRequest: ReturnType<typeof deferredResponse>;
const fetchMock = vi.fn(async (url: string) => {
  if (url.endsWith('/join')) return joinRequest.promise;
  if (url.endsWith('/leave')) return new Response(null, { status: 204 });
  return statusRequest.promise;
});

beforeEach(() => {
  Socket.sockets = [];
  statusRequest = deferredResponse();
  joinRequest = deferredResponse();
  fetchMock.mockClear();
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal('fetch', fetchMock);
  const saved = JSON.stringify({ code: 'AB12CD', token: 'test-token', server });
  vi.stubGlobal('sessionStorage', {
    getItem: vi.fn(() => saved),
    setItem: vi.fn(),
    removeItem: vi.fn(),
  });
  vi.stubGlobal('localStorage', {
    getItem: vi.fn((key: string) => key === 'bitchord:deviceId' ? 'install-id' : null),
    setItem: vi.fn(),
  });
});

afterEach(async () => {
  await leaveParty();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Listen Together reconnect lifecycle', () => {
  it('ignores a delayed terminal status after the replacement socket becomes live', async () => {
    resumeSession();
    for (let count = 0; count < 3; count++) {
      Socket.sockets.at(-1)!.close();
      await vi.advanceTimersByTimeAsync(10_000);
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const recovered = Socket.sockets.at(-1)!;
    recovered.open();
    statusRequest.resolve(Response.json({ error: 'no_such_party' }, { status: 404 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(useParty.getState()).toMatchObject({ code: 'AB12CD', connection: 'live', error: null });
    expect(recovered.readyState).toBe(Socket.OPEN);
  });

  it('lets a join finish after the previous party ends', async () => {
    resumeSession();
    const oldSocket = Socket.sockets.at(-1)!;
    oldSocket.open();

    const joining = joinParty('EF34GH', server);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      'https://rooms.example/api/parties/EF34GH/join', expect.anything(),
    ));
    oldSocket.onmessage?.({ data: JSON.stringify({ type: 'bye', reason: 'ended' }) });
    joinRequest.resolve(Response.json({ code: 'EF34GH', token: 'new-token', you: {}, party: {} }));
    await expect(joining).resolves.toBe('EF34GH');
    expect(useParty.getState().code).toBe('EF34GH');
    expect(Socket.sockets.at(-1)).not.toBe(oldSocket);
  });
});
