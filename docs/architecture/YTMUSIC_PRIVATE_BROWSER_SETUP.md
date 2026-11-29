# Breezze — private ytmusicapi browser authentication

**Status:** source-code support only; not configured with a real account or verified on a device.
This is an OPTIONAL developer diagnostic for `LOGIN_REQUIRED`, not a shared production login.

Unlike the Google Cloud OAuth TV-device method, browser auth reuses the session
from a browser already signed in to **music.youtube.com**. The upstream project
documents this method here:
https://ytmusicapi.readthedocs.io/en/stable/setup/browser.html

## One-time setup on a PRIVATE desktop/laptop

1. Install the gateway's Python requirements and open a terminal on your own computer.
2. Open **https://music.youtube.com** in Firefox or Chrome and sign in there.
   In Developer Tools → Network, find a successful POST `/browse` request.
   The upstream browser-auth guide shows exactly how to copy the **request headers**.
3. In a **private terminal on the same computer**, run:

   ```sh
   python -m services.ytmusicapi_gateway.auth_browser_setup
   ```

   Paste the headers into that terminal when `ytmusicapi` requests them.
   **On Linux/macOS press Enter once after the pasted headers, then Ctrl+D
   to finish input. Pressing Enter twice does NOT finish the input.**
   The Chromium headers must include the `cookie` and `x-goog-authuser`
   entries from a signed-in POST `/browse` request. Do not paste `Response Headers`.
   **Never send browser headers, cookies, credentials or screenshots containing
   them to ChatGPT, an issue, a pull request, a public gateway or app logs.**
   This command writes a private session (default
   `~/.config/breezze/ytmusic-browser.json`), refusing to overwrite an
   existing file, with owner-only permissions on macOS/Linux.
4. On macOS/Linux, configure the **private diagnostic shell**:

   ```sh
   export BREEZZE_YTMUSIC_BROWSER_FILE="$HOME/.config/breezze/ytmusic-browser.json"
   ```

   On Windows PowerShell, set
   `$env:BREEZZE_YTMUSIC_BROWSER_FILE = "$HOME/.config/breezze/ytmusic-browser.json"`
   in the current terminal. Do not commit the file.
5. Test **without showing credentials or media URLs** by running, in the same
   private environment:

   ```sh
   python -m services.ytmusicapi_gateway.auth_probe --video-id YOUR_11_CHARACTER_VIDEO_ID
   ```

   For a stronger test, use a genuine song selected automatically from
   YouTube Music search instead of an unrelated YouTube video:

   ```sh
   python -m services.ytmusicapi_gateway.auth_probe --search "Adele Hello"
   ```

   The check prints the configured auth mode, upstream playability status,
   whether streamingData is present, the number of format entries, how many
   entries have signature-cipher fields, and how many lack both URL and cipher.
   The tool counts direct URL descriptors but **never prints URLs or ciphers**.
   A provider status of `OK` with 16 adaptive formats and zero direct URLs
   still does not prove any media is playable; a device-level audible-playback
   test is still required.

If you previously configured OAuth, remove
`BREEZZE_YTMUSIC_OAUTH_FILE`, `BREEZZE_YTMUSIC_OAUTH_CLIENT_ID`, and
`BREEZZE_YTMUSIC_OAUTH_CLIENT_SECRET` from this terminal before enabling
browser auth. Breezze intentionally fails closed when both mechanisms are set.

The public Breezze gateway remains in guest mode regardless of this private
diagnostic setting. To disable the private probe session, unset
`BREEZZE_YTMUSIC_BROWSER_FILE`. See the [guest iframe fallback](GUEST_PLAYBACK.md).

## Important limitations

- Being signed into YouTube Music **on an iPhone does not automatically sign
  the Python gateway in**. The account session belongs to that phone/app.
  Desktop browser network tools are needed for this browser-header method.
- `LOGIN_REQUIRED` in `get_song()` may still occur with a valid session.
  This may be caused by provider playback restrictions, client restrictions,
  regional availability, or bot checks. Never label the issue fixed before
  an authenticated test demonstrates its status has changed.
- `ytmusicapi` does not grant media playback/download rights. A response
  containing direct formats does not prove they are usable in a browser or app.
- Browser session cookies are as sensitive as passwords; keep the file private
  and do not use one personal account as a shared login for all Breezze users.
- The gateway remains bound to localhost in development. Do not place a
  cookie-authenticated personal account behind a public, unauthenticated API.
- Authentication never belongs in React/Vite, Capacitor assets, client bundles
  or public repositories. No session is created by this source-code change.

**Release freeze remains active.** Real media, CI and OS/device acceptance
must be verified separately.

## Public app behavior versus private diagnostics

`LOGIN_REQUIRED` on an **unauthenticated** `get_song` probe describes the
provider's *direct player endpoint*, not whether a Breezze user signed in
to the YouTube Music iPhone app. The public Breezze HTTP gateway deliberately
does not use any developer's private cookies. It now returns a public
YouTube iframe attempt by default without asking `get_song` for restricted
player data. Some embeds still require sign-in or reject playback, and a
guest iframe is not licensed audio streaming or an offline download.
