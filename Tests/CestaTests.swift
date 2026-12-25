import XCTest
import CoreImage
import UIKit
import WebKit
@testable import Cesta

final class CestaTests: XCTestCase {
    func testCatalogImage() throws {
        XCTAssertNotNil(ProductLookup.photoURL("https://i5.walmartimages.com/photo.jpeg"))
        XCTAssertNotNil(ProductLookup.photoURL("https://images.openfoodfacts.org/images/product.jpg"))
        for address in ["http://i5.walmartimages.com/p", "https://i5.walmartimages.com.example.com/",
                        "https://localhost/", "file:///tmp/test", "https://user@i5.walmartimages.com/p"] {
            XCTAssertNil(ProductLookup.photoURL(address))
        }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: url) }
        try Data("invalid".utf8).write(to: url)
        XCTAssertNil(ProductLookup.thumbnail(url))
        let data = UIGraphicsImageRenderer(size: CGSize(width: 80, height: 140)).pngData { ctx in
            UIColor.systemMint.setFill()
            ctx.fill(CGRect(x: 0, y: 0, width: 80, height: 140))
        }
        try data.write(to: url)
        let preview = try XCTUnwrap(ProductLookup.thumbnail(url))
        XCTAssertTrue(preview.hasPrefix("data:image/jpeg;base64,"))
    }

    func testReadProductQRFromPhoto() throws {
        let link = "https://www.walmart.com/ip/12345678"
        let generator = try XCTUnwrap(CIFilter(name: "CIQRCodeGenerator"))
        generator.setValue(Data(link.utf8), forKey: "inputMessage")
        let matrix = try XCTUnwrap(generator.outputImage)
        let image = matrix.transformed(by: CGAffineTransform(scaleX: 12, y: 12))
        let frame = image.extent.insetBy(dx: -64, dy: -64)
        let padded = image.composited(over: CIImage(color: .white).cropped(to: frame))
        let context = CIContext()
        let cgImage = try XCTUnwrap(context.createCGImage(padded, from: frame))
        let data = try XCTUnwrap(UIImage(cgImage: cgImage).pngData())
        let result = try Capture.recognize(["op": "scan", "image": data.base64EncodedString()])
        let codes = try XCTUnwrap(result as? [JSONObject])
        XCTAssertTrue(codes.contains { $0["value"] as? String == link })
    }

    func testProductEndpoints() throws {
        let upc = try XCTUnwrap(ProductLookup.endpoint("upc", code: "049000042566"))
        XCTAssertEqual(upc.host, "api.upcitemdb.com")
        XCTAssertEqual(upc.query, "upc=049000042566")
        let food = try XCTUnwrap(ProductLookup.endpoint("food", code: "049000042566"))
        XCTAssertEqual(food.host, "world.openfoodfacts.org")
        XCTAssertNil(ProductLookup.endpoint("unknown", code: "049000042566"))
        XCTAssertNil(ProductLookup.endpoint("upc", code: "0490000425&6"))
        XCTAssertNil(ProductLookup.endpoint("food", code: "1234567"))
        XCTAssertNil(ProductLookup.endpoint("upc", code: "https://example.org"))
    }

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
