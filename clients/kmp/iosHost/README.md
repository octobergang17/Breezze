# Breezze iOS host

Thin SwiftUI lifecycle host of the original Convx `iosMusicController()` in the shared Kotlin module. It does not reimplement music UI or playback.

On an Apple Silicon macOS machine with JDK 21, compatible Android SDK (required by KMP configuration), Xcode and XcodeGen:
```sh
# From repository root
./gradlew -p clients/kmp :shared:linkDebugFrameworkIosSimulatorArm64
cd clients/kmp/iosHost
xcodegen generate
xcodebuild -project Breezze.xcodeproj -scheme Breezze -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' ARCHS=arm64 CODE_SIGNING_ALLOWED=NO build
```
For a physical-device build use the matching iosArm64 framework, signing configuration and framework search path. Native-device acceptance, background audio, provider video playback, and settings parity are pending. Do not distribute the simulator build.

## Local video acceptance

The shared iOS client imports local MP4, M4V, and MOV files through Files and uses AVPlayer for supported codecs. It renders video from the same AVPlayer used by Breezze's playback controls.

The native interop build and playback check require macOS with Xcode. After building the simulator host, import a generated H.264/AAC MP4 through **Offline media**. Turn off network access and verify visible moving frames, audible sound, and pause, resume, and seek from the Breezze player. Switch to a previously imported audio file and confirm that its playback continues with the video surface removed. Repeat the media playback check on a physical device before release.

Simulator CI additionally launches an isolated local-media probe through the production offline store, resolver, AVPlayer controller and AVPlayerLayer surface. It requires surface readiness, an advancing native video clock, pause, seek, resume and audio switching. Generated fixtures are not commercial media. This does not replace manual checks of audible output, visually distinct moving frames, the normal Files picker, full-screen layout, real provider playback or physical-device acceptance.
