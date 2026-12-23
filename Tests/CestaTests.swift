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
    func testOfflineBundleAndBridge() async throws {
        let page = try XCTUnwrap(CestaWebView.Coordinator.page)
        let config = WKWebViewConfiguration()
        let coordinator = CestaWebView.Coordinator()
        config.userContentController.addScriptMessageHandler(coordinator, contentWorld: .page, name: "cesta")
        let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 844), configuration: config)
        coordinator.web = web
        web.navigationDelegate = coordinator
        web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
        for _ in 0..<100 {
            try await Task.sleep(nanoseconds: 150_000_000)
            let result = try? await web.evaluateJavaScript("typeof ready !== 'undefined' && ready && !dirty && !saving && !!native && document.querySelectorAll('[data-list]').length > 0")
            if result as? Bool == true { return }
        }
        XCTFail("No se abrió la lista con los recursos incluidos y el puente SQLite")
    }
}
