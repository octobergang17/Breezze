# Breezze desktop host

Run `./gradlew -p clients/kmp :desktopHost:run` from the repository root with JDK 21. The host uses the Convx shared catalog, playback, and database modules, with JavaFX for audio and local MP4 video.

Run `./gradlew -p clients/kmp :desktopHost:packageDistributionForCurrentOS` for a macOS DMG, Windows MSI, or Linux DEB. The desktop packaging workflow builds separate Apple Silicon and Intel DMGs and checks each packaged launcher architecture. It also archives the bundled Linux app as a portable tarball for x64 and ARM64. Each output targets its build platform. Official distribution requires platform signing and macOS notarization.

The desktop client runs in guest mode. Desktop account sign-in, provider video, and full native settings parity are pending.
