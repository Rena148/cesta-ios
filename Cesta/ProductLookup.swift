import Foundation
import ImageIO
import UIKit

// Construct all requests from validated identifiers. Never follow a scanned URL.
final class ProductLookup: NSObject, URLSessionTaskDelegate {
    private static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.urlCache = nil
        config.timeoutIntervalForResource = 7
        return URLSession(configuration: config, delegate: ProductLookup(), delegateQueue: nil)
    }()

    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }

    static func endpoint(_ provider: String, code: String) -> URL? {
        if provider == "walmart" {
            guard code.range(of: #"\A[A-Za-z0-9_-]{6,40}\z"#, options: .regularExpression) != nil else { return nil }
            return URL(string: "https://w-mt.co/q/\(code)")
        }
        guard [8, 12, 13, 14].contains(code.utf8.count),
              code.utf8.allSatisfy({ (48...57).contains($0) }) else { return nil }
        switch provider {
        case "upc":
            return URL(string: "https://api.upcitemdb.com/prod/trial/lookup?upc=\(code)")
        case "food":
            return URL(string: "https://world.openfoodfacts.org/api/v2/product/\(code).json?fields=code,product_name,product_name_en,brands,quantity,generic_name,generic_name_en,image_front_url,image_front_small_url")
        default: return nil
        }
    }

    // The shelf QR resolves to a product redirect. Discard tracking parameters
    // and accept only a US item number, never the redirect destination itself.
    static func walmartID(_ location: String?) -> String? {
        guard let location = location, location.utf8.count <= 2048,
              let path = location.range(of: #"\Ahttps://(?:www\.|m\.)?walmart\.com/ip/(?:[A-Za-z0-9_-]+/)?[0-9]{4,16}/?(?=[?#]|\z)"#,
                                        options: .regularExpression) else { return nil }
        return location[path].split(separator: "/").last.map(String.init)
    }

    static func lookup(_ args: JSONObject, reply: @escaping BridgeReply) {
        guard let code = args["code"] as? String, let provider = args["provider"] as? String,
              let url = endpoint(provider, code: code) else { reply(nil, "Código no válido"); return }
        var request = URLRequest(url: url)
        if provider != "walmart" { request.setValue("application/json", forHTTPHeaderField: "Accept") }
        request.setValue("Cesta/2.5.0 (https://github.com/Rena148/cesta-ios)", forHTTPHeaderField: "User-Agent")
        session.dataTask(with: request) { data, response, error in
            let status = (response as? HTTPURLResponse)?.statusCode
            var result: JSONObject?
            if provider == "walmart" {
                if error == nil, let http = response as? HTTPURLResponse,
                   [301, 302, 303, 307, 308].contains(http.statusCode),
                   let id = walmartID(http.value(forHTTPHeaderField: "Location")) {
                    result = ["itemID": id]
                }
            } else if error == nil, status == 200, let data = data, data.count <= 1_000_000 {
                result = (try? JSONSerialization.jsonObject(with: data)) as? JSONObject
            } else if status == 404 && provider == "food" {
                result = ["status": 0]
            }
            let payload = result
            DispatchQueue.main.async {
                if let payload = payload { reply(payload, nil) }
                else if status == 429 { reply(["limited": true], nil) }
                else { reply(nil, "Consulta no disponible") }
            }
        }.resume()
    }

    // Allow only product image hosts, never arbitrary QR destinations or redirects.
    static func photoURL(_ raw: String) -> URL? {
        let hosts: Set<String> = [
            "images.openfoodfacts.org", "images.openfoodfacts.net",
            "i5.walmartimages.com", "i5.walmartimages.ca", "images.costco-static.com",
            "mobileimages.lowes.com", "images.thdstatic.com", "target.scene7.com",
            "m.media-amazon.com", "images-na.ssl-images-amazon.com", "images.amazon.com",
            "pisces.bbystatic.com", "c1.neweggimages.com", "images.woot.com",
            "cdn.shopify.com", "images.albertsons-media.com", "assets.kroger.com",
            "www.kroger.com", "images.heb.com", "images.ctfassets.net"
        ]
        guard raw.utf8.count <= 2048, let url = URL(string: raw), url.scheme == "https",
              let host = url.host?.lowercased(), hosts.contains(host),
              url.port == nil, url.user == nil, url.password == nil else { return nil }
        return url
    }

    static func thumbnail(_ file: URL) -> String? {
        guard let size = try? file.resourceValues(forKeys: [.fileSizeKey]).fileSize,
              size <= 5_000_000, let source = CGImageSourceCreateWithURL(file as CFURL, nil) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 720
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
              min(image.width, image.height) >= 48 else { return nil }
        // Keep the true border for segmentation and retain transparent packaging photos.
        let photo = UIImage(cgImage: image)
        switch image.alphaInfo {
        case .none, .noneSkipFirst, .noneSkipLast:
            return photo.jpegData(compressionQuality: 0.92).map { "data:image/jpeg;base64," + $0.base64EncodedString() }
        default:
            return photo.pngData().map { "data:image/png;base64," + $0.base64EncodedString() }
        }
    }

    static func photo(_ args: JSONObject, reply: @escaping BridgeReply) {
        guard let raw = args["url"] as? String, let url = photoURL(raw) else { reply(nil, nil); return }
        var request = URLRequest(url: url, timeoutInterval: 4)
        request.setValue("image/jpeg,image/png,image/webp", forHTTPHeaderField: "Accept")
        session.downloadTask(with: request) { file, response, error in
            let ok = error == nil && (response as? HTTPURLResponse)?.statusCode == 200 &&
                ["image/jpeg", "image/png", "image/webp"].contains(response?.mimeType ?? "")
            let result = ok ? file.flatMap { thumbnail($0) } : nil
            DispatchQueue.main.async { reply(result, nil) }
        }.resume()
    }
}
