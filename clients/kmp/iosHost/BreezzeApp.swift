import SwiftUI
import UIKit
import ConvxShared

// A platform host only: UI, account, catalog and playback remain the
// original Convx Kotlin implementation in IosMusicController.kt.
struct BreezzeController: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> UIViewController {
        #if targetEnvironment(simulator)
        let arguments = ProcessInfo.processInfo.arguments
        if let index = arguments.firstIndex(of: "--breezze-local-media-probe"),
           index + 2 < arguments.count {
            return IosLocalMediaProbeKt.iosLocalMediaProbeController(
                videoPath: arguments[index + 1], audioPath: arguments[index + 2])
        }
        #endif
        return IosMusicControllerKt.iosMusicController()
    }
    func updateUIViewController(_ controller: UIViewController, context: Context) {}
}

@main
struct BreezzeApp: App {
    var body: some Scene {
        WindowGroup {
            BreezzeController()
                .ignoresSafeArea(.container, edges: .all)
                .preferredColorScheme(.dark)
        }
    }
}
