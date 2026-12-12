# Breezze iOS host

Thin SwiftUI lifecycle host of the original Convx `iosMusicController()` in the shared Kotlin module. It does not reimplement music UI or playback.

Build from an Apple Silicon Mac with JDK 21, Android SDK 36 for KMP configuration, Xcode, and XcodeGen.

## Simulator Debug build

```sh
# From repository root
./gradlew -PbreezzeCompileSdk=36 -p clients/kmp :shared:linkDebugFrameworkIosSimulatorArm64
cd clients/kmp/iosHost
xcodegen generate
xcodebuild -project Breezze.xcodeproj -scheme Breezze -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' ARCHS=arm64 CODE_SIGNING_ALLOWED=NO build
```

## Physical-device Release archive

Generate the `iosArm64` Release framework, then archive with the release team's signing identity and provisioning for `com.breezze.app`.

```sh
# From repository root
./gradlew -PbreezzeCompileSdk=36 -p clients/kmp :shared:linkReleaseFrameworkIosArm64
cd clients/kmp/iosHost
xcodegen generate
xcodebuild -project Breezze.xcodeproj -scheme Breezze -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$PWD/build/Breezze.xcarchive" \
  DEVELOPMENT_TEAM="$BREEZZE_APPLE_TEAM_ID" archive
```

For an unsigned device compile check, use the same Release framework with `-sdk iphoneos CODE_SIGNING_ALLOWED=NO build`. Signed archive export and physical-device acceptance require the release account and a provisioned device.

The `Breezze iOS device build acceptance` workflow compiles the unsigned arm64 Release host against the physical-device framework and verifies its Mach-O platform, bundled launch storyboard, Breezze logo and DM Sans assets. Signing, installation, and playback have separate release checks.

## Local video acceptance

The shared iOS client imports local MP4, M4V, and MOV files through Files and uses AVPlayer for supported codecs. It renders video from the same AVPlayer used by Breezze's playback controls.

After building the simulator host, import a generated H.264/AAC MP4 through **Offline media**. Turn off network access and verify visible moving frames, audible sound, and pause, resume, and seek from the Breezze player. Switch to a previously imported audio file and confirm that its playback continues with the video surface removed. Repeat the media playback check on a physical device before release.

Simulator CI uses generated fixtures with the production offline store, resolver, AVPlayer controller and AVPlayerLayer surface. It checks surface readiness, changing video frames, the native video clock, pause, seek, resume, completion and audio switching. Verify audible output, the normal Files picker, full-screen layout, authorized provider playback, and physical-device behavior separately.
