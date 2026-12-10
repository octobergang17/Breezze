# Breezze offline storage policy

Saved offline media grows on demand. No fixed application quota on saved media, individual media size, or library track count. Actual device storage, filesystem constraints, and provider permissions still apply. Temporary streaming and artwork caches are separate from intentional offline saves and may retain user-configurable cache budgets.

- Desktop: explicit local file imports use filesystem free space and transactional publication of complete copies. Deleting a copy leaves the original file untouched.
- Android: Media3 download storage already uses NoOpCacheEvictor, separate from the bounded streaming cache. The storage screen reports downloaded cache bytes and available device space. Exported public Music-folder copies are separate files and are not included in the download-cache counter.
- iOS and web: equivalent managed offline libraries remain acceptance targets; no fixed quota should be introduced in those implementations. Browser/OS storage constraints remain applicable.

This policy does not authorize downloading content against provider terms or imply that every catalog track supports offline playback.
