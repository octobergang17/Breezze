# Spatial audio vs Dolby Atmos (Breezze)

## Short answer

**Breezze does not ship Dolby Atmos.**

| Capability | Status |
|------------|--------|
| True Dolby Atmos (object-based AC-4 / DD+ JOC) | **Not available** |
| Optional Web Audio spatial enhancement (HRTF) on stereo HTML streams | **Implemented** (opt-in, best-effort) |
| YouTube IFrame embed path | Stereo only (no Web Audio tap) |

## Why Dolby Atmos is not merged as “working”

1. **Provider**: YouTube Music (primary catalog via `ytmusicapi`) does **not** deliver Dolby Atmos streams. Atmos music is offered by services such as Apple Music, Amazon Music, and TIDAL — not YTM.
2. **Licensing**: The Dolby Atmos brand and professional decoder SDKs require a commercial agreement with Dolby. Shipping UI or code labeled “Dolby Atmos” without that license is not allowed.
3. **Architecture**: Breezze is storage-light and does not re-encode or host licensed media. Atmos would have to arrive as a provider-native stream into a licensed client decoder. That path does not exist for the current providers.
4. **Client stack**: The HTML `<audio>` player and YouTube IFrame API cannot decode proprietary Atmos bitstreams.

Claiming “Dolby Atmos” on stereo upmixes would be inaccurate and misleading.

## What *was* added

`src/player/spatialAudio.ts` — optional **spatial enhancement**:

- Modes: `off` | `wide` | `orbit`
- Uses Web Audio `PannerNode` with `panningModel: "HRTF"`
- Attached only to HTML `<audio>` elements (catalog / open / publisher streams)
- **Fails closed**: if `createMediaElementSource` is blocked (CORS, already connected, unsupported), normal stereo playback continues
- Preference stored in `localStorage` key `breezze.spatialMode`
- **Never** labeled as Dolby Atmos in UI or docs

Wired in `YTMusicStreamPlayer` when `kind === "audio"` and `spatialEnabled` is true (default).

## When true Atmos could be considered later

Only if **all** of the following are true:

- A licensed Atmos-capable provider is integrated under a real content agreement
- Dolby (or platform) decoder rights cover the target clients (web / iOS / Android / desktop)
- Marketing and badges use the correct licensed branding
- Stereo remains the fallback for every other path

Until then, keep the enhancement labeled **Spatial** or **Spatial enhancement** only.

## Related

- `docs/quality/PLAYBACK_QOS.md` — playback acceptance
- `src/player/YTMusicStreamPlayer.tsx` — HTML media path
- `src/player/YouTubePlayer.tsx` — IFrame path (no spatial graph)
