# Breezze V8

**Status:** development foundation; release freeze remains active.

## Architecture

Flutter is no longer the active application framework. Breezze shares one **React + TypeScript + Vite** interface across:
- Web/PWA — modern browsers
- Android/iOS — Capacitor native shells
- Windows/macOS/Linux — Tauri 2 desktop shells

**Only music source:** [sigma67/ytmusicapi](https://github.com/sigma67/ytmusicapi). The Python gateway under `services/ytmusicapi_gateway` provides search, artist, album, home, queue, lyrics and player responses. It is stateless and stores no media. No Spotify, Deezer, Audius, Jamendo, Radio Browser or music catalog database is part of the new web client.

**Playback:** Provider-permitted YouTube embedded playback is the initial integration. `ytmusicapi.get_song()` can expose adaptive audio information, but no playback URL is assumed universally playable or authorized. Breezze cannot promise removal of ads from a third-party embed or universal offline downloads.

## Development

```sh
npm install
npm run dev
# separate terminal:
python -m pip install -r services/ytmusicapi_gateway/requirements.txt
python -m services.ytmusicapi_gateway.server
```

Vite proxies `/api` to the local gateway at `127.0.0.1:8765` in development. For deployed web/mobile/desktop clients, set `VITE_BREEZZE_API_URL` to an explicitly approved stateless HTTPS gateway; 127.0.0.1 on a phone is not the developer computer.

```sh
npm run check
npm run build
npm run test:gateway
```

Native shell projects and packaging still require SDK setup and real device tests. No production build is verified. See [architecture decision](docs/architecture/ADR-001-web-core.md) and [platform matrix](docs/architecture/PLATFORM_MATRIX.md). The historical ZIP is preserved until its original code and brand assets can be inspected.