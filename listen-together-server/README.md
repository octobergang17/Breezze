# Breezze Listen Together server

Cloudflare Worker + Durable Objects. One Durable Object per room code; that
object owns membership, host, playback position and the queue, so there is
never a second server with a different opinion about the same room.

## Local acceptance

```bash
npm ci
npm run typecheck
WRANGLER_SEND_METRICS=false npm run dev -- --local --ip 127.0.0.1 --port 8787 --var MAX_MEMBERS:3
```

Run this against a fresh local instance in a second terminal:

```bash
node test-protocol.mjs http://127.0.0.1:8787 --check-local-quota
```

## Hosted acceptance

Use the approved Cloudflare account, Worker name and Breezze-owned hostname.
Verify the active revision and both Durable Object bindings before changing the
Android endpoint. Renaming an existing Worker creates a separate room namespace
and requires a migration or a deliberate drain of its active rooms.

Check `/health` over HTTPS, then run `node test-protocol.mjs` against the same
approved HTTPS origin for the WSS room test. `/health` measures router
liveness. The protocol test exercises the room storage and socket bindings.

## Config

`wrangler.toml` `[vars]`:

| Var | Default | Meaning |
|---|---|---|
| `ROOM_TTL_HOURS` | 6 | Room lifetime before it closes and deletes itself |
| `MAX_EXTENSIONS` | 2 | Times the owner may extend |
| `MAX_MEMBERS` | 20 | Per-room cap for members and, separately, pending requests |

## Endpoints

- `POST /api/rooms` → `{ "room_code": "ABC123" }` — allocates a room
- `GET /room/<CODE>` with `Upgrade: websocket` → joins that room's DO
- `GET /health` checks router liveness

Room creation and socket upgrades have independent per-client budgets.
Quota-store failures return 503 and room creation respects the guard decision.

The client must call `POST /api/rooms` before opening the socket for a new
room, because the Worker has to know the code to pick a Durable Object and at
upgrade time it would not know it yet.

## Protocol notes

- **JSON only.** The Kotlin client starts in JSON uncompressed and permanently
  flips to protobuf + gzip if the server's first message is protobuf
  (`ListenTogetherClient.kt:783-785`). Never emit protobuf.
- Field names are snake_case to match the `@SerialName` annotations in
  `Protocol.kt`. A renamed field decodes as missing, not as an error.
- v2 adds `control_mode` (`owner` | `everyone`), `expires_at` and
  `extensions_used` to `RoomState`, plus `set_control_mode` / `extend_session`
  inbound and `control_mode_changed` / `room_expiring` / `room_closed` outbound.
  The Kotlin `Json` is configured with `ignoreUnknownKeys`, so older clients
  ignore the new fields instead of failing.

## Design constraints worth not breaking

**Hibernation.** Sockets are accepted with `state.acceptWebSocket()`, which lets
Cloudflare evict the object from memory while listeners are idle and keep the
connections open. That is what makes a quiet room free and removes the cold
start that makes Render/HF free tiers unusable for live sessions. The cost is
that class fields do not survive, so:

- room state lives in `storage`, reloaded in `blockConcurrencyWhile` on wake
- per-socket identity lives in `ws.serializeAttachment()`, not a `Map`
- deadlines use storage alarms, never `setTimeout`

Break any of those and it works in testing, then breaks the first time a room
goes quiet for a minute.

**Single alarm slot.** Room expiry, expiry warning, host grace and buffer
timeout all share one alarm; `rescheduleAlarm()` always arms the earliest.

## Edge cases handled

| Case | Behaviour |
|---|---|
| Host's screen locks | 90s grace before anyone else is promoted |
| Host leaves for good | Longest-connected member promoted, `host_changed` broadcast |
| Transfer host to someone who left | Rejected, room keeps a real host |
| Kicked user reconnects | Session token deleted on kick, so it fails |
| Duplicate socket after reconnect | Older socket closed, no double broadcasts |
| Room code collision | `/claim` returns 409, Worker retries a new code |
| One user never buffers | 10s timeout, room starts without them |
| Out-of-order playback messages | Anything older than `last_update` dropped |
| Clock skew | Server stamps `server_time` on every broadcast |
| Last member leaves | `storage.deleteAll()`, no leak |
| Abandoned room | TTL closes it, warning at T-10min |
| Room full | `join_rejected` with reason |

## Not done yet

- Server-side blocklist. `blockedUsernames` is still client-only, so a blocked
  user currently rejoins fine from the server's point of view.
- Client changes: HTTP-then-socket connect flow, control-mode toggle, expiry
  countdown UI, and reconnect jitter (`ListenTogetherClient.kt:434` has none,
  so a redeploy makes every client retry in lockstep).
