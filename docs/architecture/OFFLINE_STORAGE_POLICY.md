# Breezze offline storage policy

Saved offline media grows on demand. No fixed application quota on saved media, individual media size, or library track count. Actual device storage, filesystem constraints, and provider permissions still apply. Temporary streaming and artwork caches are separate from intentional offline saves and may retain user-configurable cache budgets.

- Desktop: explicit local file imports use filesystem free space and transactional publication of complete copies. Deleting a copy leaves the original file untouched.
- Android: Media3 download storage already uses NoOpCacheEvictor, separate from the bounded streaming cache. The storage screen reports downloaded cache bytes and available device space. Exported public Music-folder copies are separate files and are not included in the download-cache counter.
- iOS: managed local audio imports, deletion and offline resolver are implemented in the native host; simulator build and physical-device acceptance remain required.
- Web fallback: the BitChord web shell includes a browser-managed IndexedDB library for explicit audio imports, deletion and local audio playback. No fixed saved-media quota. Browser quota and eviction policies still apply. A generated service worker precaches versioned static application assets for subsequent offline launches at /offline after a successful online installation. Chromium acceptance checks reopening while disconnected. Unified player integration remains a separate target.

This policy does not authorize downloading content against provider terms or imply that every catalog track supports offline playback.
