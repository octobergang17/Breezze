/**
 * End-to-end protocol smoke test against a deployed Worker.
 *
 *   node test-protocol.mjs http://127.0.0.1:8787
 *
 * Drives the real create -> join -> approve -> playback path with two sockets,
 * which is the part that cannot be checked with curl.
 */

const base = process.argv[2];
if (!base) {
  console.error('usage: node test-protocol.mjs <http-or-https-base-url>');
  process.exit(1);
}
const wsBase = base.replace(/^http/, 'ws');
const checkLocalQuota = process.argv.includes('--check-local-quota');
if (checkLocalQuota && new URL(base).hostname !== '127.0.0.1') {
  throw new Error('Quota acceptance requires a fresh loopback Worker.');
}

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failures++;
};

function open(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.inbox = [];
    ws.addEventListener('message', (e) => ws.inbox.push(JSON.parse(e.data)));
    ws.addEventListener('open', () => resolve(ws));
    ws.addEventListener('error', reject);
  });
}

const send = (ws, type, payload) => ws.send(JSON.stringify(payload === undefined ? { type } : { type, payload }));

async function waitFor(ws, type, ms = 6000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const hit = ws.inbox.find((m) => m.type === type);
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 60));
  }
  return null;
}

const testClient = await fetch(`${base}/test`);
check(testClient.status === 404, 'production router excludes the test client');
const room = await (await fetch(`${base}/api/rooms`, { method: 'POST' })).json();
check(!!room.room_code, `allocate room (${room.room_code})`);

const host = await open(`${wsBase}/room/${room.room_code}`);
send(host, 'create_room', { username: 'host-user' });
const created = await waitFor(host, 'room_created');
check(!!created?.payload?.session_token, 'room_created returns session token');
check(created?.payload?.room_code === room.room_code, 'room code matches allocation');

send(host, 'ping');
const pong = await waitFor(host, 'pong');
check(!!pong, 'ping -> pong');
check(Math.abs((pong?.payload?.server_time ?? 0) - Date.now()) < 60_000, 'pong carries server_time');

const guest = await open(`${wsBase}/room/${room.room_code}`);
send(guest, 'join_room', { username: 'guest-user' });
const req = await waitFor(host, 'join_request');
check(req?.payload?.username === 'guest-user', 'host receives join_request');

send(guest, 'join_room', { username: 'guest-user' });
const duplicate = await waitFor(guest, 'error');
check(duplicate?.payload?.code === 'membership_active', 'duplicate join leaves the original pending request in place');

send(host, 'approve_join', { user_id: req?.payload?.user_id });
const approved = await waitFor(guest, 'join_approved');
check(!!approved?.payload?.state, 'guest receives join_approved with state');
check(approved?.payload?.state?.control_mode === 'owner', 'control_mode defaults to owner');
check(typeof approved?.payload?.state?.expires_at === 'number', 'expires_at present');
check(!!(await waitFor(host, 'user_joined')), 'host sees user_joined');

// Guest must NOT be able to control while mode is owner-only.
guest.inbox.length = 0;
send(guest, 'playback_action', { action: 'pause' });
const denied = await waitFor(guest, 'error', 2500);
check(denied?.payload?.code === 'forbidden', 'guest playback blocked in owner mode');

// Flip to everyone and retry.
send(host, 'set_control_mode', { control_mode: 'everyone' });
check(!!(await waitFor(guest, 'control_mode_changed')), 'control_mode_changed broadcast');
guest.inbox.length = 0;
host.inbox.length = 0;
send(guest, 'playback_action', { action: 'pause' });
const synced = await waitFor(host, 'sync_playback');
check(!!synced, 'guest playback allowed in everyone mode');
check(typeof synced?.payload?.server_time === 'number', 'server stamps server_time');

// Host-only verbs stay host-only regardless of control mode.
guest.inbox.length = 0;
send(guest, 'set_control_mode', { control_mode: 'owner' });
const stillForbidden = await waitFor(guest, 'error', 2500);
check(stillForbidden?.payload?.code === 'forbidden', 'guest cannot change control mode');

// Bits the Android fix depends on.
// The host must be able to tell a member's action from its own echo. Without a
// correct from_user_id the client either ignores real commands or feeds back
// on itself, which is exactly the "controls do nothing" symptom.
const guestId = approved?.payload?.user_id;
const hostId = created?.payload?.user_id;
check(!!guestId && !!hostId && guestId !== hostId, 'host and member have distinct ids');

host.inbox.length = 0;
send(guest, 'playback_action', { action: 'pause', position: 12345, server_time: Date.now() });
const onHost = await waitFor(host, 'sync_playback');
check(onHost?.payload?.from_user_id === guestId, 'host sees from_user_id = member (not itself)');
check(onHost?.payload?.action === 'pause', 'action survives the relay');
check(onHost?.payload?.position === 12345, 'position survives the relay');

// And the reverse: a host action must reach the member stamped as the host.
guest.inbox.length = 0;
send(host, 'playback_action', { action: 'play', position: 999, server_time: Date.now() });
const onGuest = await waitFor(guest, 'sync_playback');
check(onGuest?.payload?.from_user_id === hostId, 'member sees from_user_id = host');

// Track changes carry the metadata the player needs to actually load a song.
guest.inbox.length = 0;
send(host, 'playback_action', {
  action: 'change_track',
  track_id: 'yt-abc123',
  position: 0,
  server_time: Date.now(),
  track_info: { id: 'yt-abc123', title: 'Test Song', artist: 'Test Artist', duration: 180000 },
});
const track = await waitFor(guest, 'sync_playback');
check(track?.payload?.track_info?.id === 'yt-abc123', 'change_track relays track_info');
check(track?.payload?.track_info?.title === 'Test Song', 'track title survives');

// The server must also hold it in room state, or a late joiner gets silence.
guest.inbox.length = 0;
send(guest, 'request_sync');
const state = await waitFor(guest, 'sync_state');
check(state?.payload?.current_track?.id === 'yt-abc123', 'current_track persisted in room state');
check(state?.payload?.is_playing === true, 'is_playing persisted in room state');

const reconnectedGuest = await open(`${wsBase}/room/${room.room_code}`);
send(reconnectedGuest, 'reconnect', { session_token: approved?.payload?.session_token });
const reconnect = await waitFor(reconnectedGuest, 'reconnected');
check(reconnect?.payload?.user_id === guestId &&
  reconnect?.payload?.state?.current_track?.id === 'yt-abc123',
  'reconnect restores the same member and current track');
check(reconnect?.payload?.state?.users?.find(user => user.user_id === guestId)?.is_connected === true,
  'replacement socket keeps the member connected');

if (checkLocalQuota) {
  // Local acceptance uses MAX_MEMBERS=3. Host and reconnecting guest occupy two seats.
  const pendingSockets = [];
  const pendingIds = [];
  for (let index = 0; index < 3; index++) {
    const socket = await open(`${wsBase}/room/${room.room_code}`);
    pendingSockets.push(socket);
    host.inbox.length = 0;
    send(socket, 'join_room', { username: `pending-guest-${index}` });
    const request = await waitFor(host, 'join_request');
    pendingIds.push(request?.payload?.user_id);
  }
  check(pendingIds.every(Boolean), 'separate guest sockets can request approval');

  const nextGuest = await open(`${wsBase}/room/${room.room_code}`);
  send(nextGuest, 'join_room', { username: 'next-guest' });
  const pendingFull = await waitFor(nextGuest, 'join_rejected');
  check(pendingFull?.payload?.reason === 'Too many pending requests', 'pending requests have a per-room cap');

  const disconnected = new Promise(resolve => pendingSockets[0].addEventListener('close', resolve, { once: true }));
  pendingSockets[0].close();
  await Promise.race([disconnected, new Promise(resolve => setTimeout(resolve, 1000))]);
  host.inbox.length = 0;
  nextGuest.inbox.length = 0;
  send(nextGuest, 'join_room', { username: 'next-guest' });
  const replacement = await waitFor(host, 'join_request');
  check(replacement?.payload?.username === 'next-guest', 'disconnecting a pending guest frees a request slot');

  send(host, 'approve_join', { user_id: pendingIds[0] });
  send(host, 'approve_join', { user_id: pendingIds[1] });
  const thirdMember = await waitFor(pendingSockets[1], 'join_approved');
  check(thirdMember?.payload?.state?.users?.length === 3, 'a departed pending guest cannot occupy a member slot');
  check(thirdMember?.payload?.state?.users?.find(user => user.user_id === guestId)?.is_connected === true,
    'late close from the replaced socket preserves the current member');

  send(host, 'approve_join', { user_id: pendingIds[2] });
  const overCapacity = await waitFor(pendingSockets[2], 'join_rejected');
  check(overCapacity?.payload?.reason === 'Room is full', 'approvals respect the member limit');

  for (const socket of pendingSockets.slice(1)) socket.close();
  nextGuest.close();
}

send(host, 'kick_user', { user_id: guestId });
check(!!(await waitFor(reconnectedGuest, 'kicked')), 'host can remove a reconnected guest');
const removedGuest = await open(`${wsBase}/room/${room.room_code}`);
send(removedGuest, 'reconnect', { session_token: approved?.payload?.session_token });
const removedDenied = await waitFor(removedGuest, 'join_rejected');
check(removedDenied?.payload?.reason === 'Session expired', 'removed guest cannot reuse the session token');

host.close();
guest.close();
reconnectedGuest.close();
removedGuest.close();

if (checkLocalQuota) {
  const results = await Promise.all(Array.from({ length: 12 }, () =>
    fetch(`${base}/api/rooms`, { method: 'POST' })));
  const accepted = results.filter(response => response.status === 200);
  const denied = results.filter(response => response.status === 429);
  check(accepted.length === 9 && denied.length === 3, 'ten room allocations include the smoke room');
  check(denied.every(response => Number(response.headers.get('Retry-After')) > 0), 'denials include a retry window');
  await Promise.all(results.map(response => response.body.cancel()));
}

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
