# Breezze desktop host

Run `./gradlew -p clients/kmp :desktopHost:run` from the repository root with JDK 21. The host uses the Convx shared catalog, playback, and database modules, with JavaFX for audio and local MP4 video.

Run `./gradlew -p clients/kmp :desktopHost:packageDistributionForCurrentOS` for a macOS DMG, Windows MSI, or Linux DEB. The desktop packaging workflow also archives the bundled Linux app as a portable tarball. Each output targets the operating system and architecture that built it.

The desktop client runs in guest mode. Desktop account sign-in, provider video, and full native settings parity are pending.
