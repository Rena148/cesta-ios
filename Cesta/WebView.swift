import SwiftUI
import UniformTypeIdentifiers
import WebKit

struct CestaWebView: UIViewRepresentable {
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        let coordinator = context.coordinator
        #if DEBUG
        config.userContentController.addUserScript(WKUserScript(source: """
        window.cestaErrors = [];
        addEventListener("error", e => window.cestaErrors.push(e.message || e.target?.src || "resource"), true);
        addEventListener("unhandledrejection", e => window.cestaErrors.push(String(e.reason)));
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        #endif
        config.userContentController.addScriptMessageHandler(coordinator, contentWorld: .page, name: "cesta")
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = coordinator
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.showsHorizontalScrollIndicator = false
        web.scrollView.keyboardDismissMode = .interactive
        web.allowsLinkPreview = false
        coordinator.web = web
        if let url = Coordinator.page {
            web.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        }
        return web
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "cesta", contentWorld: .page)
        UIApplication.shared.isIdleTimerDisabled = false
        coordinator.dictation.finish(cancel: true)
    }

    final class Coordinator: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate, UIDocumentPickerDelegate {
        static let page = Bundle.main.url(forResource: "index", withExtension: "html")
        private static func isLocalPage(_ url: URL?) -> Bool {
            guard let url = url, url.isFileURL, let page = page else { return false }
            return url.resolvingSymlinksInPath().standardizedFileURL.path == page.resolvingSymlinksInPath().standardizedFileURL.path
        }
        weak var web: WKWebView?
        private let queue = DispatchQueue(label: "com.personal.cesta.io", qos: .userInitiated)
        private let photoQueue = DispatchQueue(label: "com.personal.cesta.cutouts", qos: .userInitiated)
        private let store = CestaStore()
        let dictation = Dictation()
        private var pickerRequest: (JSONObject, BridgeReply)?
        private var awake = false

        override init() {
            super.init()
            let center = NotificationCenter.default
            center.addObserver(self, selector: #selector(flush), name: UIApplication.willResignActiveNotification, object: nil)
            center.addObserver(self, selector: #selector(suspend), name: UIApplication.didEnterBackgroundNotification, object: nil)
            center.addObserver(self, selector: #selector(resume), name: UIApplication.didBecomeActiveNotification, object: nil)
            center.addObserver(self, selector: #selector(shortcut), name: .cestaShortcut, object: nil)
        }

        @objc private func flush() {
            web?.evaluateJavaScript("if (typeof persistNow === 'function') { void persistNow() }")
        }
        @objc private func suspend() {
            UIApplication.shared.isIdleTimerDisabled = false
            dictation.finish(cancel: true)
        }
        @objc private func resume() {
            UIApplication.shared.isIdleTimerDisabled = awake
            shortcut()
        }
        @objc private func shortcut() {
            web?.evaluateJavaScript("if (typeof processShortcut === 'function') { void processShortcut() }")
        }

        private var presenter: UIViewController? {
            var vc = web?.window?.rootViewController
            while let next = vc?.presentedViewController { vc = next }
            return vc
        }

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                                   replyHandler reply: @escaping (Any?, String?) -> Void) {
            guard message.frameInfo.isMainFrame, message.webView === web,
                  Self.isLocalPage(message.frameInfo.request.url),
                  let args = message.body as? JSONObject, let op = args["op"] as? String else {
                reply(nil, "Origen no permitido")
                return
            }
            switch op {
            case "appearance":
                let theme = args["theme"] as? String
                let style: UIUserInterfaceStyle = theme == "auto" ? .unspecified : (theme == "light" ? .light : .dark)
                web?.window?.overrideUserInterfaceStyle = style
                web?.backgroundColor = theme == "oled" ? .black : .systemBackground
                reply(true, nil)
            case "awake":
                awake = args["value"] as? Bool == true
                UIApplication.shared.isIdleTimerDisabled = awake
                reply(true, nil)
            case "haptic":
                UIImpactFeedbackGenerator(style: (args["ms"] as? Int ?? 0) >= 10 ? .medium : .light).impactOccurred()
                reply(true, nil)
            case "icon":
                let app = UIApplication.shared
                guard app.supportsAlternateIcons else { reply(nil, "Icono no disponible"); return }
                let next: String? = app.alternateIconName == nil ? "Menta" : (app.alternateIconName == "Menta" ? "Violeta" : nil)
                app.setAlternateIconName(next, completionHandler: { error in
                    DispatchQueue.main.async { if let error = error { reply(nil, error.localizedDescription) } else { reply(true, nil) } }
                })
            case "shortcut":
                reply(ShortcutQueue.take(), nil)
            case "liveScan":
                guard #available(iOS 16.0, *), let vc = presenter else {
                    reply(nil, "Usa una foto o escribe el código")
                    return
                }
                ProductScanner.present(from: vc, reply: reply)
            case "product":
                ProductLookup.lookup(args, reply: reply)
            case "productPhoto":
                ProductLookup.photo(args, reply: reply)
            case "foreground":
                photoQueue.async {
                    let result = autoreleasepool { try? Capture.foreground(args) }
                    DispatchQueue.main.async { reply(result, nil) }
                }
            case "dictate":
                guard let vc = presenter else { reply(nil, "Sin ventana"); return }
                dictation.start(from: vc, reply: reply)
            case "createShared", "openShared":
                guard pickerRequest == nil, let vc = presenter else { reply(nil, "Selector ocupado"); return }
                let type: UTType = op == "createShared" ? .folder : .json
                let picker = UIDocumentPickerViewController(forOpeningContentTypes: [type], asCopy: false)
                pickerRequest = (args, reply)
                picker.delegate = self
                vc.present(picker, animated: true)
            default:
                work(reply) {
                    switch op {
                    case "load": return try self.store.load(previous: args["previous"] as? Bool == true)
                    case "save": try self.store.save(args); return true
                    case "photo": return try self.store.photo(args["key"] as? String ?? "")
                    case "presetPhoto":
                        guard let key = args["key"] as? String, !key.isEmpty,
                              key.utf8.allSatisfy({ (97...122).contains($0) }),
                              let file = Bundle.main.url(forResource: key, withExtension: "jpg", subdirectory: "images")
                        else { throw CestaError.invalid }
                        return "data:image/jpeg;base64," + (try Data(contentsOf: file)).base64EncodedString()
                    case "scan", "receipt", "shelf": return try Capture.recognize(args)
                    case "readShared", "writeShared", "unlink": return try SharedFiles.access(args)
                    case "export":
                        guard let name = args["filename"] as? String, let content = args["content"] as? String,
                              name.hasSuffix(".json"), name == (name as NSString).lastPathComponent else { throw CestaError.invalid }
                        let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
                        try FileManager.default.createDirectory(at: file, withIntermediateDirectories: true)
                        let url = file.appendingPathComponent(name)
                        try Data(content.utf8).write(to: url, options: .atomic)
                        DispatchQueue.main.async { self.share(url) }
                        return true
                    default: throw CestaError.invalid
                    }
                }
            }
        }

        private func work(_ reply: @escaping BridgeReply, run: @escaping () throws -> Any?) {
            let app = UIApplication.shared
            let token = app.beginBackgroundTask(withName: "Cesta")
            queue.async {
                let result = Result { try run() }
                DispatchQueue.main.async {
                    defer { if token != .invalid { app.endBackgroundTask(token) } }
                    switch result {
                    case .success(let value): reply(value ?? NSNull(), nil)
                    case .failure(let error): reply(nil, error.localizedDescription)
                    }
                }
            }
        }

        func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
            pickerRequest?.1(nil, "Cancelado")
            pickerRequest = nil
        }

        func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
            guard let (args, reply) = pickerRequest else { return }
            pickerRequest = nil
            guard let url = urls.first else { reply(nil, "Falta archivo"); return }
            work(reply) { try SharedFiles.choose(url, message: args) }
        }

        private func share(_ url: URL) {
            guard let vc = presenter else { return }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = vc.view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.midY, width: 1, height: 1)
            sheet.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: url) }
            vc.present(sheet, animated: true)
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            awake = false
            UIApplication.shared.isIdleTimerDisabled = false
            if let url = Self.page { webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent()) }
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            if Self.isLocalPage(action.request.url) {
                decisionHandler(.allow)
                return
            }
            if let url = action.request.url, url.scheme == "https", action.navigationType == .linkActivated {
                UIApplication.shared.open(url)
            }
            decisionHandler(.cancel)
        }
    }
}
