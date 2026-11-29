# Supported targets — acceptance is pending

| Target | Runtime | Mandatory acceptance |
|---|---|---|
| Chrome, Firefox, Safari, Edge | Web/PWA | Real discovery, embed playback, keyboard navigation, captions/labels, responsive display |
| Android | Capacitor Android | Device playback, phone-call pause, Bluetooth/headset, accessibility, account and back button |
| iOS/iPadOS | Capacitor iOS | WKWebView embed, VoiceOver, interruptions, background session, output routing |
| Windows 10/11 | Tauri 2 WebView2 | Playback, media keys, window controls, signing |
| macOS Intel/ARM | Tauri 2 WKWebView | Playback, media keys, VoiceOver, notarization |
| Ubuntu/Debian/Fedora/Arch/openSUSE + compatible derivatives | Tauri 2 WebKitGTK | WebKitGTK 4.1, audio/video codecs, desktop environments, packaging |

These targets are **architectural**, not certifications that binaries have been compiled or tested. Real hardware, browser and OS checks are mandatory. The official Breezze SVG mark/wordmark and app icon have been restored from the user's historical source. PWA manifest is present; service worker, platform-specific raster icons and installation QA remain open. No release before acceptance.