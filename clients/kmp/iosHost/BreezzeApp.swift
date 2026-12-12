import SwiftUI
import UIKit
import ConvxShared

// A platform host only: UI, account, catalog and playback remain the
// original Convx Kotlin implementation in IosMusicController.kt.
struct BreezzeController: UIViewControllerRepresentable {
    let onContentReady: () -> Void

    func makeCoordinator() -> Coordinator { Coordinator(onContentReady) }

    func makeUIViewController(context: Context) -> UIViewController {
        #if targetEnvironment(simulator)
        let arguments = ProcessInfo.processInfo.arguments
        if let index = arguments.firstIndex(of: "--breezze-local-media-probe"),
           index + 2 < arguments.count {
            return IosLocalMediaProbeKt.iosLocalMediaProbeController(
                videoPath: arguments[index + 1],
                audioPath: arguments[index + 2],
                contentReadyListener: context.coordinator
            )
        }
        #endif
        return IosMusicControllerKt.iosMusicControllerWithContentReady(listener: context.coordinator)
    }

    func updateUIViewController(_ controller: UIViewController, context: Context) {
        context.coordinator.ready = onContentReady
    }

    final class Coordinator: NSObject, IosContentReadyListener {
        var ready: () -> Void

        init(_ ready: @escaping () -> Void) { self.ready = ready }

        func onContentReady() { ready() }
    }
}

@main
struct BreezzeApp: App {
    var body: some Scene {
        WindowGroup {
            BreezzeLaunchRoot()
                .preferredColorScheme(.dark)
        }
    }
}

private struct BreezzeLaunchRoot: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var isLaunching = true

    var body: some View {
        ZStack {
            BreezzeController(onContentReady: finishLaunch)
                .overlay {
                    #if targetEnvironment(simulator)
                    if ProcessInfo.processInfo.arguments.contains("--breezze-check-safe-area") {
                        SafeAreaProbe()
                            .allowsHitTesting(false)
                            .accessibilityHidden(true)
                    }
                    #endif
                }

            if isLaunching {
                GeometryReader { geometry in
                    Color.black.overlay {
                        Image("BreezzeLaunchMark")
                            .renderingMode(.template)
                            .resizable()
                            .scaledToFit()
                            .foregroundStyle(.white)
                            .frame(width: launchMarkWidth(in: geometry.size))
                    }
                }
                .ignoresSafeArea()
                .accessibilityHidden(true)
                .transition(.opacity)
                .onDisappear(perform: reportLaunchHandoff)
            }
        }
        .background { Color.black.ignoresSafeArea() }
    }

    private func launchMarkWidth(in size: CGSize) -> CGFloat {
        // Match LaunchScreen.storyboard for the same window dimensions.
        let shortSide = min(size.width, size.height)
        return min(80, max(64, 64 + (shortSide - 375) * (8.0 / 27.0)))
    }

    private func finishLaunch() {
        guard isLaunching else { return }
        if reduceMotion {
            isLaunching = false
        } else {
            withAnimation(.easeOut(duration: 0.18)) { isLaunching = false }
        }
    }

    private func reportLaunchHandoff() {
        #if targetEnvironment(simulator)
        if ProcessInfo.processInfo.arguments.contains("--breezze-check-safe-area") {
            FileHandle.standardOutput.write(Data("BREEZZE_LAUNCH_HANDOFF PASS\n".utf8))
        }
        #endif
    }
}

#if targetEnvironment(simulator)
// SwiftUI proposes the same frame to this overlay and the Compose controller.
private struct SafeAreaProbe: UIViewRepresentable {
    func makeUIView(context: Context) -> ProbeView { ProbeView() }
    func updateUIView(_ view: ProbeView, context: Context) {}

    final class ProbeView: UIView {
        private let checkLandscape = ProcessInfo.processInfo.arguments.contains("--breezze-check-landscape")

        override func didMoveToWindow() {
            super.didMoveToWindow()
            guard window != nil else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in
                self?.checkFrame()
            }
        }

        private func checkFrame() {
            guard let window, let scene = window.windowScene else { return }
            if checkLandscape {
                window.rootViewController?.setNeedsUpdateOfSupportedInterfaceOrientations()
                scene.requestGeometryUpdate(.iOS(interfaceOrientations: .landscapeLeft)) { error in
                    let code = (error as NSError).code
                    Self.report("FAIL orientation=landscape rotationError=\(code)")
                }
            }
            reportFrame(attemptsRemaining: 40)
        }

        private func reportFrame(attemptsRemaining: Int) {
            guard let window, let scene = window.windowScene else { return }
            let content = convert(bounds, to: window)
            let insets = window.safeAreaInsets
            let safe = window.bounds.inset(by: insets)
            let orientation = scene.interfaceOrientation
            let expectedOrientation = checkLandscape ? "landscape" : "portrait"
            let orientationMatches = checkLandscape
                ? orientation.isLandscape && window.bounds.width > window.bounds.height
                : orientation.isPortrait && window.bounds.height > window.bounds.width
            let hasInsets = checkLandscape
                ? insets.left > 0 && insets.right > 0
                : insets.top > 0 && insets.bottom > 0
            let fits = orientationMatches && hasInsets && !content.isEmpty &&
                safe.insetBy(dx: -1, dy: -1).contains(content)
            if !fits && attemptsRemaining > 0 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
                    self?.reportFrame(attemptsRemaining: attemptsRemaining - 1)
                }
                return
            }
            let result = fits ? "PASS" : "FAIL"
            Self.report("\(result) orientation=\(expectedOrientation) actualOrientation=\(orientation.rawValue) " +
                "content=\(content) safe=\(safe) insets=\(insets)")
        }

        private static func report(_ result: String) {
            FileHandle.standardOutput.write(Data("BREEZZE_SAFE_AREA \(result)\n".utf8))
        }
    }
}
#endif
