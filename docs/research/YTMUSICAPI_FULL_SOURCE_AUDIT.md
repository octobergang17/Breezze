# Breezze V8 — sigma67/ytmusicapi actual capability audit (29 November 2026)

## Sole source and official-credential rule

- **Only upstream music source:** https://github.com/sigma67/ytmusicapi
- `YTMusic()` is initialized with no official Google/YouTube Data API key.
- No Spotify, Deezer, Audius, Jamendo or extra music provider is included.
- Optional account authentication inside ytmusicapi is based on the library's
  supported browser/OAuth mechanisms; it is not the official YouTube Data API.
  Account-specific library actions may require authentication. Do not ask users
  to paste cookies, API keys or account secrets into GitHub/issues or logs.
- No music catalog/database, file storage, media proxy, DRM bypass or
  downloaded audio/video is implemented.

## Confirmed APIs from actual upstream Python source

| API method | Confirmed return capability | Breezze mapping |
|---|---|---|
| `get_home(limit)` | Recommended content shelves and mixed cards | `/v1/home`, Home |
| `search(q, filter)` | Songs, videos, artists, albums, playlists | `/v1/search`, Search |
| `get_search_suggestions(q)` | Search suggestions | `/v1/suggestions` |
| `get_artist(channelId)` | Artist info, top songs, videos, albums, singles, related artists | `/v1/artist/:id`, Artist page |
| `get_album(browseId)` | Album, tracks and metadata | `/v1/album/:id` |
| `get_explore()` | Explore and new releases | `/v1/explore` |
| `get_charts(country)` | Worldwide and regional charts | `/v1/charts?country=ZZ`, Home/Explore |
| `get_mood_categories()` | Mood/genre categories | `/v1/moods` |
| `get_watch_playlist(videoId, ...)` | Up Next queue, `counterpart` audio/video IDs, `lyrics` and `related` IDs | `/v1/queue/:id`, mode switching |
| `get_lyrics(browseId, timestamps=True)` | Plain/timed lyric lines, may be absent | `/v1/lyrics/:id`, lyrics panel |
| `get_song_related(browseId)` | Related songs/playlists/artists | `/v1/related/:id`, recommendation rails |
| `get_song_credits(browseId)` | Performers, writers, producers, metadata providers | `/v1/credits/:id` |
| `get_song(videoId)` | `playabilityStatus`, possible `streamingData.adaptiveFormats` and `formats` | `/v1/playback/:id`, direct/native player |
| `get_signatureTimestamp()` | Current signatureTimestamp for `get_song` request | Available in upstream; not automatically a playable URL and not a DRM bypass |

**"Charts" is supported; the API does not expose a documented live
chat/comments method.** Do not conflate these features or claim comment
posting is implemented.

## Playback engineering and real observations

- Only inspect explicitly supplied plain HTTPS media URLs in the
  `get_song` response; reject arbitrary domains, protected
  `signatureCipher`, DRM and unusable formats. No deciphering.
- Audio formats come from `adaptiveFormats`. Use directly returned muxed
  video+audio formats from `formats` for an ordinary native HTML video
  element; video-only adaptive streams are not falsely labeled as full
  audiovisual playback.
- The local gateway returns `ytmusicapi_direct` with short-lived audio/video
  descriptors where available. Otherwise it reports unavailability or offers
  provider-restricted embedded playback for the same YouTube video ID.
- The React client checks media MIME support and reports actual PLAYING,
  READY, BUFFERING and ERROR. It does not claim that a descriptor guarantees
  playback. HTML webview playback can fail due to network/CORS/codec/provider
  restrictions.
- A *separate*, credential-free live smoke on GitHub Actions using
  `ytmusicapi 1.12.4` returned **20 genuine search entries** and a valid
  video ID, but the selected `get_song` call reported
  `playabilityStatus=LOGIN_REQUIRED`. No sound/media bytes were verified.
- Official iframe fallback requires no **YouTube Data API key**, but is a
  rendering option; it still obeys the player/provider's own restrictions.
- Provider-authorized direct audio/video does not automatically imply
  downloads, background play, audio losslessness, video quality, or ad-free
  provider content. These require separate implementation and verification.

## Source references

- https://github.com/sigma67/ytmusicapi/blob/main/ytmusicapi/mixins/browsing.py
- https://github.com/sigma67/ytmusicapi/blob/main/ytmusicapi/mixins/watch.py
- https://github.com/sigma67/ytmusicapi/blob/main/ytmusicapi/mixins/charts.py
- https://github.com/sigma67/ytmusicapi/blob/main/ytmusicapi/mixins/explore.py
- https://ytmusicapi.readthedocs.io/en/stable/reference/browsing.html
- https://ytmusicapi.readthedocs.io/en/stable/reference/watch.html
- https://ytmusicapi.readthedocs.io/en/stable/setup/index.html

**Project status:** Development/CI source coverage, not deployed or
real-device-certified. Release freeze remains active.
