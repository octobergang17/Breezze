# Breezze — private ytmusicapi Google device authorization

**Status:** prepared in code, NOT activated and NOT Google-Cloud verified. Do not
claim `LOGIN_REQUIRED` is fixed before a real authenticated `get_song` test.

## Existing project: do not duplicate

Earlier Breezze setup records list Google Cloud project **Breezze**,
ID **`breezze-515712`**, with an **External / Testing** OAuth consent screen.
The existing **Breezze — Supabase Auth** web OAuth client serves a *different*
login flow and must be kept unchanged. These are historical setup records,
not a fresh live Google Cloud inspection.

`sigma67/ytmusicapi` 1.12.x requires an additional OAuth client of type
**TVs and Limited Input devices** for its supported Google device
authorization flow. This is distinct from the existing Supabase web client.

## Google Cloud actions (not yet performed)

1. In the existing project, open
   `https://console.cloud.google.com/apis/library/youtube.googleapis.com?project=breezze-515712`.
   Enable **YouTube Data API v3** if not already enabled. Enabling the API is
   for Google OAuth client setup; Breezze's music discovery remains **ytmusicapi**.
2. Open `https://console.cloud.google.com/auth/overview?project=breezze-515712`.
   Keep the existing Breezze app name, testing audience and Supabase Google
   consent settings. Do not delete existing scopes or callbacks.
3. Open `https://console.cloud.google.com/auth/clients?project=breezze-515712`.
   If there is no `Breezze YTMusic` device client already, create an **OAuth
   client ID** with application type **TVs and Limited Input devices**, name
   **Breezze YTMusic**. It provides a client ID and secret. The secret is
   private, and should not be pasted into chat, GitHub or source code.
4. Complete any required identity/account confirmation directly in the
   official Google UI. Never send Breezze your Google password.

These steps require Google Cloud account permissions and cannot be completed
from GitHub or the current loopback API code alone.

## Developer's private terminal: one-time session

1. Install dependencies:
   `python -m pip install -r services/ytmusicapi_gateway/requirements.txt`
2. Set the following as **private process environment variables** using the
   operator's OS secret/environment manager, never as committed source:
   - `BREEZZE_YTMUSIC_CLIENT_ID` — from the device OAuth client
   - `BREEZZE_YTMUSIC_CLIENT_SECRET` — from that client, sensitive
   - `BREEZZE_YTMUSIC_OAUTH_FILE` — optional absolute local path; default
     is `~/.config/breezze/ytmusic-oauth.json`
3. Run `python -m scripts.setup_ytmusic_oauth` in a **private terminal**.
   The upstream `ytmusicapi.setup_oauth()` prints Google's device URL
   and a short verification code.
4. The human account owner opens `https://www.google.com/device` on their
   iPhone and approves the displayed code in the **official Google UI**.
   Do not share the code, resulting token or session file with anyone.
5. After successful approval, run the gateway locally:
   `python -m services.ytmusicapi_gateway.server`
   with the same private environment variables, including the absolute
   `BREEZZE_YTMUSIC_OAUTH_FILE` path. The gateway loads
   `YTMusic(auth_file, oauth_credentials=OAuthCredentials(...))` instead
   of anonymous `YTMusic()`.
6. Verify a real allowed song with the existing local playback endpoint.
   `streamVerified` remains false until client-side media decoding/player
   events confirm actual playback; a `get_song` response alone does not
   guarantee sound or unrestricted streaming.

## Security rules and deployment boundary

- The gateway is intentionally **loopback-only** (`127.0.0.1`) and must not
  expose this **personal** OAuth session to public users or a multi-tenant
  Railway/Cloudflare deployment. Every public account needs its own secure
  authorization and token isolation if account login is supported.
- Never store the operator's access/refresh token in the database, source,
  public GitHub Actions, logs, frontend bundle or unprotected runtime volume.
- Use owner-only file permissions (`chmod 600` on POSIX). Our gateway
  refuses partial configs, relative/missing token files, insecure permissions
  or token-file symlinks. `.gitignore` excludes common ytmusicapi session files.
- Guest playback still works when all three environment variables are
  absent. A partially configured OAuth session **fails closed**.
- `LOGIN_REQUIRED` can still be caused by upstream checks, regional
  restrictions and provider authentication context. This flow is only a
  controlled diagnostic; it does not guarantee that full audio works.
- No releases or production deployments from this setup.

Reference: https://ytmusicapi.readthedocs.io/en/1.12.4/setup/oauth.html
