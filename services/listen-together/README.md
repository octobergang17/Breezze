# Breezze Listen Together — experimental upstream service

This is a direct import of the Convx Listen Together server at commit 00377fe3b6ff63dfaa8abb385c6035eb137a596f:
https://github.com/cosmictaserdev-creator/Convx/tree/00377fe3b6ff63dfaa8abb385c6035eb137a596f/listen-together-server

The original TypeScript server, protocol, test client, package lock and protocol smoke test are copied verbatim. Copyright belongs to the Convx contributors. This separately runnable service is GPL-3.0 licensed; see LICENSE. Breezze's GPL-3.0 application communicates with the separately runnable service over its JSON room protocol. Distribution of the service must comply with GPL-3.0, including corresponding source obligations.

The Wrangler config is modified to use a Breezze worker name and disable public workers.dev and preview URLs. No deployment, external account or live upstream Convx endpoint is configured. Do not deploy before security, privacy, abuse prevention, authentication, origin checks, and operational review. The upstream test page and anonymous allocation endpoint must be reviewed before public exposure.

## Local verification

```sh
npm ci
npm run typecheck
npx wrangler dev --local --ip 127.0.0.1 --port 8787
# separate terminal, with Node 22+
node test-protocol.mjs http://127.0.0.1:8787
```

The copied smoke test covers room creation, host approval, owner-only controls, shared controls, playback metadata and synchronization. The service shares state and track identifiers, not media bytes. Breezze clients must resolve their own permitted audio sources. This import does not yet wire the React client, enable room discovery, or establish production readiness.

### Breezze hardening changes

The room implementation now rejects oversized or malformed frames, bounds usernames and outstanding join requests, cleans up disconnected pending guests, prevents duplicate socket identities and includes full room identity/membership in sync snapshots. The local protocol smoke test exercises these changes. The modified server remains GPL-3.0. Public exposure is still prohibited pending full security review.

The second hardening pass requires a one-time `creation_token` returned only by allocation; hosts must include it in `create_room`. This intentionally changes the upstream handshake. Limits are 32 room sockets, 60 frames per socket per 10 seconds, 50 queued recordings, and bounded catalog metadata. The test client renders text without HTML injection. The service remains isolated and undeployed.

### Breezze client preview

Start the isolated worker with the commands above, and run `npm run dev` from the Breezze root. On localhost only, open Settings → Listen Together. Create a room, approve each guest and explicitly share a currently playing catalog song. Guests must explicitly choose Follow host playback. The main decoder independently resolves each catalog ID through Breezze's existing authorized gateway. Host state and position are sent on track/phase changes and every three seconds; guests correct drift above 1.5 seconds. This is coarse synchronization, not sample-accurate playback. Private files, URLs, credentials and media bytes are not sent. Saved speed is unchanged; guests temporarily use normal speed. Leaving, profile switching and reload release the socket. The worker is not deployed and the feature is disabled in production builds. No claims of native/device compatibility, reconnect, shared queue or crossfade synchronization. The dedicated CI workflow runs the existing protocol smoke plus a two-context Chromium acceptance test with generated audio.
