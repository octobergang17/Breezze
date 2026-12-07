# Contributing to Breezze

Breezze V8 is an unfinished, cross-platform open-source client. Contributions
are welcome via reviewable branches and pull requests. This repository does
**not** publish a stable app or guarantee video/audio access.

## Licensing and upstream reuse

New contributions to the combined application are accepted under GPL-3.0-only. Preserve the original license, copyright and modification notices for any incorporated upstream code. Record its exact revision and path in NOTICE. Previously MIT-covered code retains its permissions and original notice in LICENSES/MIT.txt. Do not incorporate incompatible dependencies or proprietary assets. GPL licensing of source code does not grant music streaming, downloading or redistribution rights.

## Source and design contracts

Read [product requirements](docs/product/BREEZZE_V8_PRODUCT_CONTRACT.md),
[architecture](docs/architecture/ADR-001-web-core.md),
[platform design](docs/design/PLATFORM_DESIGN_CONTRACT.md)
and [media restrictions](docs/architecture/MEDIA_AND_CAPABILITY_GATES.md).

The current stack is React/TypeScript/Vite, Capacitor for mobile, Tauri 2 for
desktop, and **sigma67/ytmusicapi only** for music data through a stateless
Python gateway. Other commercial service designs are references, not backends.

Do not copy BitChord or Liner source, Spotify/YouTube/Apple logos or
proprietary design assets. The official Breezze mark is not in the historical
archive and must be provided/recovered before it can be installed as an asset.

## Development and checks

```sh
npm install
python3 -m pip install -r services/ytmusicapi_gateway/requirements.txt
./run.sh                    # Linux/macOS/WSL – starts gateway + Vite
npm run check
npm run test:domain
npm run test:gateway
npm run build
npm run check:source
```

For Windows without WSL, run the Python module and `npm run dev` in two
shells. Do not add API keys, tokens, recording files, or signed media URLs.

## Pull request checklist

- Unit tests include failure, loading, invalid IDs and stale responses.
- Show actual source/provider capability; do not fake playback success.
- Verify each affected platform on hardware or explicitly mark untested.
- Every new UI action does something real or is visibly disabled and explained.
- Consider screen readers, reduced motion and responsive layouts.
- No release/published installer until all platform acceptance checks pass.

Source changes can merge to `main` as unfinished development work without
publishing a Release. **Merge must never be described as production readiness**.
