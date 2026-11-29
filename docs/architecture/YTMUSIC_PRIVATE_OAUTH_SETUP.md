# Private ytmusicapi OAuth configuration for Breezze

> **Not yet connected to any Google Cloud project.** The source code is ready
> to consume a user-approved OAuth session, but it cannot create Google's
> OAuth client or grant user consent without access to the Google account.

Breezze uses only `sigma67/ytmusicapi` for catalog discovery and audio/video
metadata. A **Google OAuth TV-device client** is supported by the library,
but it does not guarantee the disappearance of `LOGIN_REQUIRED` or produce
authorized media bytes for every track.

## Configuration — private development instance only

1. In the Google Cloud Console for the existing Breezze project, configure the
   OAuth consent screen and enable YouTube Data API v3 if requested by the
   ytmusicapi OAuth setup. Create an OAuth client of type
   **TVs and Limited Input devices** named Breezze YTMusic development.
   Do not publish the consent app before review and testing.
2. Set the OAuth client ID and secret in your PRIVATE terminal as
   `BREEZZE_YTMUSIC_OAUTH_CLIENT_ID` and
   `BREEZZE_YTMUSIC_OAUTH_CLIENT_SECRET`.
   **Do not send the values to ChatGPT or commit them to GitHub.**
3. On the developer's private machine, run:
   `python -m services.ytmusicapi_gateway.auth_setup`.
   Google account consent must be approved by the account owner through
   Google's own device-code flow, optionally using Safari on an iPhone.
4. The session is saved outside the repository by default at
   `~/.config/breezze/ytmusic-oauth.json` with private file permissions.
5. Set `BREEZZE_YTMUSIC_OAUTH_FILE` to this file path in the same
   **private terminal** and run
   `python -m services.ytmusicapi_gateway.auth_probe --search "Adele Hello"`.
   The probe constructs
   `YTMusic(path, oauth_credentials=OAuthCredentials(...))` to test that
   individual session without printing credentials or streaming URLs.

**The public HTTP gateway intentionally does not load personal OAuth or
browser sessions, even if those environment variables are set.** Its default
song playback response is an unverified guest video embed, not an authenticated
`get_song` response. A user-specific, independently authenticated session
service is a separate production feature and is not implemented.

These settings are consumed **only by the private diagnostic CLI**. No
OAuth token, cookie, refresh token, client ID or client secret belongs in
React/Vite, public Railway variables, the GitHub repository, or app logs.
Running one person's account on a public, shared music gateway is unsafe and
is NOT implemented here.

### Verification

The actual authenticated `get_song` request must be tested from the private
authenticated process, comparing its `playabilityStatus` and whether the
result returns supported usable formats. Authentication does **not** override
provider playback permissions, bot checks, region restrictions, or enable
offline downloads. Never print full response bodies (they may contain signed
media URLs) to the terminal.

### Scope

The Google Cloud OAuth client itself and real Google consent **have not been
created or approved through ChatGPT**. Browser automation could not access
the account. These are account-level gates, not coding mistakes.
