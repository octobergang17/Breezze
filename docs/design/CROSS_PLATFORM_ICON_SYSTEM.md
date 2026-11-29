# Breezze platform-neutral navigation icon system

This set contains **73 original Breezze controls** using a consistent 24×24 pixel viewBox, 1.8px rounded outline strokes, and an OLED/silent-white scheme. The visual vocabulary is **iPhone / Apple Music inspired**, but no Apple SF Symbols assets or Apple SVG paths are copied.

These are **application UI icons**, NOT official Breezze logo variants. The official brand identity is exactly the five SVGs supplied in `breezze-brand-assets.zip`: app icon, white and black wordmarks, white and black standalone symbols.

The same public SVG files load in browsers and supported Android/iOS (Capacitor) and Windows/macOS/Linux (Tauri webviews); unlike iOS SF Symbols they do not require Apple frameworks, iOS system fonts, SwiftUI, Metal or proprietary icon packages. On-platform accessibility requires semantic labels on controls; decorative icons use `alt="" aria-hidden="true"`. Touch targets are at least 44 CSS pixels where possible, with keyboard focus, system font scaling and reduced-motion behavior.

Icon coverage includes: primary navigation, music catalog, library, account, playback, lyrics, audio/video switching, queue, search/filter, controls, casting, activity and accessibility. Inactive icons are dimmed with CSS opacity while active ones are solid white.

File contract: `public/icons/<name>.svg`. TypeScript names are in `src/ui/icons.ts`. Tests enforce file existence, 24×24 viewBox, no unsafe SVG scripting, no unavailable branded icon references and platform neutral rendering.

**Important platform limits:** common SVG rendering does not prove full music playback, codec availability, media keys, packaging, Apple/iOS background audio, or support for every Linux distribution. Verify WebKitGTK and codecs per Linux distro. No release before cross-OS testing.
