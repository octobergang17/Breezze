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
For a physical-device build use the matching iosArm64 framework, signing configuration and framework search path. App icons, native-device acceptance, entitlement/background audio verification, video playback and settings parity remain release gates. Do not distribute the simulator build.
