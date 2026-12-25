import Foundation
import ImageIO
import UIKit

// Never use a scanned URL as a network destination. Only send the GTIN.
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

    static func lookup(_ args: JSONObject, reply: @escaping BridgeReply) {
        guard let code = args["code"] as? String, let provider = args["provider"] as? String,
              let url = endpoint(provider, code: code) else { reply(nil, "Código no válido"); return }
        var request = URLRequest(url: url)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("Cesta/2.1.0 (https://github.com/Rena148/cesta-ios)", forHTTPHeaderField: "User-Agent")
        session.dataTask(with: request) { data, response, error in
            let status = (response as? HTTPURLResponse)?.statusCode
            var result: JSONObject?
            if error == nil, status == 200, let data = data, data.count <= 1_000_000 {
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
        // Re-encode locally, without metadata. Keep the complete package in view.
        let side = CGFloat(max(image.width, image.height))
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let bounds = CGRect(x: 0, y: 0, width: side, height: side)
        let jpeg = UIGraphicsImageRenderer(size: bounds.size, format: format).jpegData(withCompressionQuality: 0.85) { ctx in
            UIColor.white.setFill()
            ctx.fill(bounds)
            let photo = UIImage(cgImage: image)
            photo.draw(at: CGPoint(x: (side - photo.size.width) / 2, y: (side - photo.size.height) / 2))
        }
        return "data:image/jpeg;base64," + jpeg.base64EncodedString()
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
