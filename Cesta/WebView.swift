import SwiftUI
import UIKit
import WebKit

struct CestaWebView: UIViewRepresentable {
    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []

        let contentController = WKUserContentController()
        // Inject saved native JSON data from Documents/ before page JS runs (base64 avoids escaping issues)
        let initScriptSource = context.coordinator.buildInitUserScript()
        contentController.addUserScript(
            WKUserScript(source: initScriptSource, injectionTime: .atDocumentStart, forMainFrameOnly: true)
        )
        contentController.add(context.coordinator, name: "cestaSaveState")
        contentController.add(context.coordinator, name: "cestaSavePhotos")
        contentController.add(context.coordinator, name: "cestaHaptic")
        contentController.add(context.coordinator, name: "cestaExport")
        config.userContentController = contentController

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.isOpaque = false
        let bg = UIColor(red: 9.0 / 255.0, green: 10.0 / 255.0, blue: 13.0 / 255.0, alpha: 1.0)
        webView.backgroundColor = bg
        webView.scrollView.backgroundColor = bg
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.showsHorizontalScrollIndicator = false
        webView.scrollView.indicatorStyle = .white
        webView.scrollView.keyboardDismissMode = .interactive
        webView.allowsLinkPreview = false
        webView.allowsBackForwardNavigationGestures = false

        context.coordinator.webView = webView

        if let indexURL = Bundle.main.url(forResource: "index", withExtension: "html") {
            webView.loadFileURL(indexURL, allowingReadAccessTo: indexURL.deletingLastPathComponent())
        }

        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
        weak var webView: WKWebView?
        private let ioQueue = DispatchQueue(label: "com.personal.cesta.io", qos: .utility)

        private var documentsURL: URL {
            FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        }

        private var stateFileURL: URL {
            documentsURL.appendingPathComponent("cesta_state.json")
        }

        private var photosFileURL: URL {
            documentsURL.appendingPathComponent("cesta_photos.json")
        }

        func buildInitUserScript() -> String {
            var lines: [String] = ["window.__CESTA_NATIVE__ = true;"]
            if let stateData = try? Data(contentsOf: stateFileURL), !stateData.isEmpty {
                lines.append("window.__CESTA_INIT_STATE_B64__ = '\(stateData.base64EncodedString())';")
            }
            if let photosData = try? Data(contentsOf: photosFileURL), !photosData.isEmpty {
                lines.append("window.__CESTA_INIT_PHOTOS_B64__ = '\(photosData.base64EncodedString())';")
            }
            return lines.joined(separator: "\n")
        }

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            switch message.name {
            case "cestaSaveState":
                if let jsonStr = message.body as? String, let data = jsonStr.data(using: .utf8) {
                    let url = stateFileURL
                    ioQueue.async {
                        try? data.write(to: url, options: .atomic)
                    }
                }
            case "cestaSavePhotos":
                if let jsonStr = message.body as? String, let data = jsonStr.data(using: .utf8) {
                    let url = photosFileURL
                    ioQueue.async {
                        try? data.write(to: url, options: .atomic)
                    }
                }
            case "cestaHaptic":
                let style: UIImpactFeedbackGenerator.FeedbackStyle
                if let ms = message.body as? NSNumber, ms.intValue >= 10 {
                    style = .medium
                } else {
                    style = .light
                }
                DispatchQueue.main.async {
                    let gen = UIImpactFeedbackGenerator(style: style)
                    gen.prepare()
                    gen.impactOccurred()
                }
            case "cestaExport":
                guard let dict = message.body as? [String: Any],
                      let rawName = dict["filename"] as? String,
                      let content = dict["content"] as? String,
                      let data = content.data(using: .utf8) else { return }
                let safeName = (rawName as NSString).lastPathComponent
                let outName = safeName.isEmpty ? "cesta-respaldo.json" : safeName
                let tempURL = FileManager.default.temporaryDirectory.appendingPathComponent(outName)
                do {
                    try data.write(to: tempURL, options: .atomic)
                    DispatchQueue.main.async {
                        self.presentShareSheet(fileURL: tempURL)
                    }
                } catch {
                    return
                }
            default:
                break
            }
        }

        private func presentShareSheet(fileURL: URL) {
            guard let topVC = findTopViewController() else { return }
            let activity = UIActivityViewController(activityItems: [fileURL], applicationActivities: nil)
            if let popover = activity.popoverPresentationController {
                popover.sourceView = topVC.view
                popover.sourceRect = CGRect(x: topVC.view.bounds.midX, y: topVC.view.bounds.midY, width: 0, height: 0)
                popover.permittedArrowDirections = []
            }
            topVC.present(activity, animated: true)
        }

        private func findTopViewController() -> UIViewController? {
            let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            let root = scenes
                .first { $0.activationState == .foregroundActive }?
                .windows.first { $0.isKeyWindow }?.rootViewController
                ?? scenes.first?.windows.first?.rootViewController
            var current = root
            while let presented = current?.presentedViewController {
                current = presented
            }
            return current
        }

        // Open external http/https links (e.g. "Buscar foto") in Safari instead of trapping inside WKWebView
        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            if let url = navigationAction.request.url,
               let scheme = url.scheme?.lowercased(),
               scheme == "http" || scheme == "https" {
                UIApplication.shared.open(url)
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }

        // Handle target="_blank" links
        func webView(
            _ webView: WKWebView,
            createWebViewWith configuration: WKWebViewConfiguration,
            for navigationAction: WKNavigationAction,
            windowFeatures: WKWindowFeatures
        ) -> WKWebView? {
            if let url = navigationAction.request.url,
               let scheme = url.scheme?.lowercased(),
               scheme == "http" || scheme == "https" {
                UIApplication.shared.open(url)
            }
            return nil
        }
    }
}
