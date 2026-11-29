# Breezze — canonical brand and platform-neutral UI icons

## Brand authority
On 2026-11-29 the user provided **`breezze-brand-assets.zip`** (9 archive entries) and explicitly designated that package as the sole official brand identity. The five canonical vector files in the repository are byte-identical to those SVGs:

| Official asset | Purpose |
|---|---|
| `public/brand/breezze-app-icon.svg` | Dark rounded app icon, favicon, PWA icon |
| `public/brand/breezze-logo-white.svg` | Transparent white pixel-B + Breezze wordmark |
| `public/brand/breezze-logo-black.svg` | Transparent black pixel-B + Breezze wordmark |
| `public/brand/breezze-symbol-white.svg` | Transparent white standalone symbol, fallback artwork |
| `public/brand/breezze-symbol-black.svg` | Transparent black standalone symbol |

**Removed as noncanonical**: `b-note-mark.svg`, `breezze-mark-monochrome-bnote.svg`, `breezze-icon-app-glossy.svg`, and cropped `breezze-lockup-ui.svg`. The brand ZIP contains none of these. Do not recreate them as alternate Breezze logos without explicit approval.

The PNG app icon, logo exports and preview remain present in the user-supplied ZIP; native raster icon packaging will separately import/build approved PNG sizes after packaging QA. Do not describe native launch screens as complete.

## Navigation icon set

`breezze-brand-assets.zip` does not contain navigation or player icons. The application therefore has **73 newly authored, non-brand UI SVGs** in `public/icons/` to provide a consistent iPhone/Apple Music-inspired 24×24 rounded monochrome style without copying proprietary Apple SF Symbols. The SVGs are **generic controls**, never secondary logos. See [cross-platform icon contract](CROSS_PLATFORM_ICON_SYSTEM.md).

The React UI renders SVGs as ordinary external `<img>` assets (not masks, SwiftUI, SF Symbols or platform-specific vector systems), so Android/iOS Capacitor, web/PWA and Windows/macOS/Linux Tauri share the exact same visuals. Active/inactive states use CSS opacity; icon buttons retain semantic labels. `src/ui/icons.ts` defines valid names.

## Boundaries

- Brand geometry is identical to the approved brand ZIP and locked by checksum tests.
- App icon is distinct from transparent logo or symbol.
- The frontend stays React/TypeScript, Capacitor mobile, Tauri desktop and web.
- The only music-data source is sigma67/ytmusicapi.
- Asset consistency tests and build success do **not** certify audio/video playback or every operating system.
