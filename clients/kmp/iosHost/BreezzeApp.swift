import SwiftUI
import UIKit
import ConvxShared

// A platform host only: UI, account, catalog and playback remain the
// original Convx Kotlin implementation in IosMusicController.kt.
struct BreezzeController: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> UIViewController {
        IosMusicControllerKt.iosMusicController()
    }
    func updateUIViewController(_ controller: UIViewController, context: Context) {}
}

@main
struct BreezzeApp: App {
    var body: some Scene {
        WindowGroup {
            BreezzeController()
                .overlay {
                    #if targetEnvironment(simulator)
                    if ProcessInfo.processInfo.arguments.contains("--breezze-check-safe-area") {
                        SafeAreaProbe()
                            .allowsHitTesting(false)
                            .accessibilityHidden(true)
                    }
                    #endif
                }
                .background { Color.black.ignoresSafeArea() }
                .preferredColorScheme(.dark)
        }
    }
}

#if targetEnvironment(simulator)
// SwiftUI proposes the same frame to this overlay and the Compose controller.
private struct SafeAreaProbe: UIViewRepresentable {
    func makeUIView(context: Context) -> ProbeView { ProbeView() }
    func updateUIView(_ view: ProbeView, context: Context) {}

    final class ProbeView: UIView {
        override func didMoveToWindow() {
            super.didMoveToWindow()
            guard window != nil else { return }
            // Sample after the first layout and the window's safe insets have settled.
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in
                self?.reportFrame()
            }
        }

        private func reportFrame() {
            guard let window else { return }
            let content = convert(bounds, to: window)
            let insets = window.safeAreaInsets
            let safe = window.bounds.inset(by: insets)
            let fits = !content.isEmpty && insets.top > 0 && insets.bottom > 0 &&
                safe.insetBy(dx: -1, dy: -1).contains(content)
            let result = fits ? "PASS" : "FAIL"
            let report = "BREEZZE_SAFE_AREA \(result) content=\(content) safe=\(safe) insets=\(insets)\n"
            FileHandle.standardOutput.write(Data(report.utf8))
        }
    }
}
#endif
