import SwiftUI

@main
struct CestaApp: App {
    var body: some Scene {
        WindowGroup {
            ZStack {
                Color(red: 9.0 / 255.0, green: 10.0 / 255.0, blue: 13.0 / 255.0)
                    .ignoresSafeArea()
                CestaWebView()
                    .ignoresSafeArea()
            }
            .preferredColorScheme(.dark)
        }
    }
}
