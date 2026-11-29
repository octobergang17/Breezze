# Approved Breezze identity asset provenance

**Source:** user-uploaded `Breezze-main.zip` (2026-11-29), root
`Breezze-main/apps/mobile/assets/icons/`. Imported only existing project-owned
visual assets that are compatible with React, Capacitor, Tauri and PWA.

## Selected original assets

| New file | Original source | Role |
|---|---|---|
| `public/brand/breezze-logo-white.svg` | `breezze-logo-white.svg` | Preserved original transparent pixel-B + Breezze wordmark |
| `public/brand/breezze-lockup-ui.svg` | Same approved SVG with **whitespace-only viewBox crop** | Responsive sidebar, mobile header and launch placeholder |
| `public/brand/breezze-symbol-white.svg` | `breezze-symbol-white.svg` | Transparent standalone pixel-B mark, no app-icon background |
| `public/brand/breezze-app-icon.svg` | `breezze-app-icon.svg` | App icon/favicons/manifest, intentionally with background |
| `public/brand/breezze-icon-app-glossy.svg` | `breezze-icon-app-glossy.svg` | Glossy app icon reference |
| `public/brand/breezze-mark-monochrome-bnote.svg` | `breezze-mark-monochrome-bnote.svg` | Branded placeholder art, transparent mark |
| `public/brand/b-note-mark.svg` | `b-note-mark.svg` | Original music-note B alternate |
| `public/icons/{home,new,library,search,play,pause,skip-next,profile}.svg` | Same-named original SVGs | Accessible, silent-white navigation/transport masks |

SVGs are rendered as static image assets. UI color is applied with CSS masks
where the supplied vector uses `currentColor`, preserving the paths rather
than redrawing the official logo.

## Deliberately excluded

- Old Flutter/Dart application architecture and plugins.
- Old backend/services, unverified media source integrations, secret/config files.
- Generated/cached build outputs, simulator files, binaries and vendor modules.
- Historical brand boards are reference images only; they are **not** used as
  UI artwork or copied as layout implementations.
- Android/iOS/macOS/Windows raster icons were **not** included in this change.
  Native icon generation/configuration remains pending separate packaging work.

## Rules

Maintain true OLED black, original Breezze wordmark and silent white
interactions. Use a transparent **logo/mark** for inline branding, not the
rounded app icon. Native app icons use the actual app icon variant. Do not
substitute copyrighted competitor branding or reintroduce the old application
architecture. The only active music source remains sigma67/ytmusicapi.
