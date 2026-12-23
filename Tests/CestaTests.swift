import XCTest
import UIKit
import WebKit
@testable import Cesta

final class CestaTests: XCTestCase {
    func testCommitRecoveryAndMissingPhoto() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        let store = CestaStore(root: folder)
        let image = UIGraphicsImageRenderer(size: CGSize(width: 4, height: 4)).pngData { ctx in
            UIColor.systemMint.setFill()
            ctx.fill(CGRect(x: 0, y: 0, width: 4, height: 4))
        }
        let uri = "data:image/png;base64," + image.base64EncodedString()
        try store.save(["state": ["name": "Antes"], "ids": ["photo-a"], "customPhotos": ["photo-a": uri]])
        try store.save(["state": ["name": "Después"], "ids": [], "customPhotos": [String: String]()])
        XCTAssertThrowsError(try store.save(["state": ["name": "Incompleto"], "ids": ["missing"], "customPhotos": [String: String]()]))
        let latest = try XCTUnwrap(store.load(previous: false))
        let previous = try XCTUnwrap(store.load(previous: true))
        XCTAssertEqual((latest["state"] as? JSONObject)?["name"] as? String, "Después")
        XCTAssertEqual((previous["customPhotos"] as? [String: String])?["photo-a"], uri)
        XCTAssertThrowsError(try store.photo("../unexpected"))
    }

    @MainActor
    private func findWebView(in view: UIView) -> WKWebView? {
        if let web = view as? WKWebView { return web }
        for child in view.subviews {
            if let web = findWebView(in: child) { return web }
        }
        return nil
    }

    @MainActor
    func testOfflineBundleAndBridge() async throws {
        let page = try XCTUnwrap(CestaWebView.Coordinator.page)
        var diagnostic = "No hay una vista web en la ventana"
        // Inspect the actual SwiftUI host instead of starting a second SQLite client.
        for _ in 0..<180 {
            try await Task.sleep(nanoseconds: 250_000_000)
            let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap { $0.windows }
            guard let web = windows.compactMap({ findWebView(in: $0) }).first else { continue }
            diagnostic = "url=\(web.url?.lastPathComponent ?? "nil") loading=\(web.isLoading)"
            if web.url?.lastPathComponent != page.lastPathComponent || web.isLoading { continue }
            do {
                let value = try await web.evaluateJavaScript("""
                (() => {
                  const status = document.querySelector("#eyebrowText")?.textContent;
                  const lists = document.querySelectorAll("[data-list]").length;
                  if (typeof ready !== "undefined" && ready && !dirty && !saving && !!native && lists > 0) return "ready";
                  return JSON.stringify({status, lists, doc:document.readyState, bridge:typeof native, errors:window.cestaErrors});
                })()
                """)
                if value as? String == "ready" { return }
                diagnostic = String(describing: value)
            } catch { diagnostic = String(describing: error) }
        }
        XCTFail("No se abrió la lista con el puente SQLite. \(diagnostic)")
    }
}
