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
                .background { Color.black.ignoresSafeArea() }
                .preferredColorScheme(.dark)
        }
    }
}
