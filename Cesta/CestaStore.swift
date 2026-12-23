import Foundation
import SQLite3
import UIKit
import WidgetKit

typealias JSONObject = [String: Any]
enum CestaError: Error { case invalid, storage, unavailable, conflict }

// All calls run on the coordinator's serial I/O queue.
final class CestaStore {
    private let fm = FileManager.default
    private let root: URL
    private var db: OpaquePointer?
    private var media: URL { root.appendingPathComponent("Media", isDirectory: true) }
    private var cleaned = false

    init(root: URL? = nil) {
        self.root = root ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Cesta", isDirectory: true)
    }

    deinit { sqlite3_close(db) }

    private func open() throws {
        if db != nil { return }
        try fm.createDirectory(at: media, withIntermediateDirectories: true)
        let path = root.appendingPathComponent("cesta.sqlite").path
        guard sqlite3_open(path, &db) == SQLITE_OK,
              sqlite3_exec(db, "CREATE TABLE IF NOT EXISTS versions(id INTEGER PRIMARY KEY, state BLOB NOT NULL, photos TEXT NOT NULL)", nil, nil, nil) == SQLITE_OK else {
            sqlite3_close(db)
            db = nil
            throw CestaError.storage
        }
    }

    private func file(_ id: String, thumb: Bool = false) throws -> URL {
        guard id.range(of: "^[a-zA-Z0-9][a-zA-Z0-9_-]{0,90}$", options: .regularExpression) != nil else { throw CestaError.invalid }
        return media.appendingPathComponent(id + (thumb ? ".thumb" : ".photo"))
    }

    func photo(_ id: String, thumb: Bool = false) throws -> String {
        let url = try file(id, thumb: thumb)
        let data = try Data(contentsOf: url)
        let type = data.first == 0x89 ? "png" : (data.first == 0x52 ? "webp" : "jpeg")
        return "data:image/\(type);base64," + data.base64EncodedString()
    }

    private func storeImage(_ key: String, _ source: String) throws {
        guard let encoded = source.split(separator: ",").last,
              let bytes = Data(base64Encoded: String(encoded)), let image = UIImage(data: bytes),
              image.size.width > 0, image.size.height > 0 else { throw CestaError.invalid }
        let url = try file(key)
        if fm.fileExists(atPath: url.path) {
            guard try Data(contentsOf: url) == bytes else { throw CestaError.conflict }
        } else {
            try bytes.write(to: url, options: .atomic)
        }
        let ratio = min(1, 280 / max(image.size.width, image.size.height))
        let size = CGSize(width: max(1, image.size.width * ratio), height: max(1, image.size.height * ratio))
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let thumb = UIGraphicsImageRenderer(size: size, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
        guard let data = bytes.first == 0xff ? thumb.jpegData(compressionQuality: 0.78) : thumb.pngData() else { throw CestaError.storage }
        try data.write(to: file(key, thumb: true), options: .atomic)
    }

    func save(_ message: JSONObject) throws {
        try open()
        guard let state = message["state"] as? JSONObject,
              let images = message["customPhotos"] as? [String: String],
              let ids = message["ids"] as? [String] else { throw CestaError.invalid }
        for (key, source) in images { try storeImage(key, source) }
        for key in ids {
            guard fm.fileExists(atPath: try file(key).path),
                  fm.fileExists(atPath: try file(key, thumb: true).path) else { throw CestaError.storage }
        }
        let data = try JSONSerialization.data(withJSONObject: state)
        let manifest = ids.joined(separator: ",")
        guard sqlite3_exec(db, "BEGIN IMMEDIATE", nil, nil, nil) == SQLITE_OK else { throw CestaError.storage }
        var stmt: OpaquePointer?
        defer { sqlite3_finalize(stmt) }
        do {
            let copy = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
            guard sqlite3_prepare_v2(db, "INSERT INTO versions(state,photos) VALUES(?,?)", -1, &stmt, nil) == SQLITE_OK,
                  data.withUnsafeBytes({ sqlite3_bind_blob(stmt, 1, $0.baseAddress, Int32(data.count), copy) }) == SQLITE_OK,
                  sqlite3_bind_text(stmt, 2, manifest, -1, copy) == SQLITE_OK,
                  sqlite3_step(stmt) == SQLITE_DONE,
                  sqlite3_exec(db, "DELETE FROM versions WHERE id NOT IN (SELECT id FROM versions ORDER BY id DESC LIMIT 2); COMMIT", nil, nil, nil) == SQLITE_OK else {
                throw CestaError.storage
            }
        } catch {
            sqlite3_exec(db, "ROLLBACK", nil, nil, nil)
            throw error
        }
        publishWidget(state)
    }

    // Keep both recoverable generations and defer collection until the next launch to allow Undo.
    private func collectUnused() {
        var stmt: OpaquePointer?
        defer { sqlite3_finalize(stmt) }
        guard sqlite3_prepare_v2(db, "SELECT photos FROM versions", -1, &stmt, nil) == SQLITE_OK else { return }
        var keep = Set<String>()
        var step = sqlite3_step(stmt)
        while step == SQLITE_ROW {
            guard let keys = sqlite3_column_text(stmt, 0) else { return }
            keep.formUnion(String(cString: keys).split(separator: ",").map(String.init))
            step = sqlite3_step(stmt)
        }
        guard step == SQLITE_DONE, let urls = try? fm.contentsOfDirectory(at: media, includingPropertiesForKeys: nil) else { return }
        for url in urls where ["thumb", "photo"].contains(url.pathExtension) && !keep.contains(url.deletingPathExtension().lastPathComponent) {
            try? fm.removeItem(at: url)
        }
    }

    func load(previous: Bool) throws -> JSONObject? {
        try open()
        var stmt: OpaquePointer?
        defer { sqlite3_finalize(stmt) }
        let query = "SELECT state,photos FROM versions ORDER BY id DESC LIMIT 1 OFFSET \(previous ? 1 : 0)"
        guard sqlite3_prepare_v2(db, query, -1, &stmt, nil) == SQLITE_OK else { throw CestaError.storage }
        let step = sqlite3_step(stmt)
        if step == SQLITE_DONE { return previous ? nil : try legacy() }
        guard step == SQLITE_ROW, let bytes = sqlite3_column_blob(stmt, 0), let keys = sqlite3_column_text(stmt, 1) else { throw CestaError.storage }
        let data = Data(bytes: bytes, count: Int(sqlite3_column_bytes(stmt, 0)))
        let state = try JSONSerialization.jsonObject(with: data)
        var photos = [String: String]()
        for id in String(cString: keys).split(separator: ",").map(String.init) {
            if !fm.fileExists(atPath: try file(id).path) { throw CestaError.storage }
            photos[id] = try photo(id, thumb: !previous)
        }
        if !cleaned && !previous { collectUnused(); cleaned = true }
        return ["state": state, "customPhotos": photos]
    }

    private func legacy() throws -> JSONObject? {
        let docs = fm.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let old = docs.appendingPathComponent("cesta_state.json")
        let photos = docs.appendingPathComponent("cesta_photos.json")
        guard fm.fileExists(atPath: old.path) else {
            if fm.fileExists(atPath: photos.path) { throw CestaError.storage }
            return nil
        }
        var result: JSONObject = ["state": try JSONSerialization.jsonObject(with: Data(contentsOf: old)), "legacy": true]
        if fm.fileExists(atPath: photos.path) {
            result["customPhotos"] = try JSONSerialization.jsonObject(with: Data(contentsOf: photos))
        }
        return result
    }

    private func publishWidget(_ state: JSONObject) {
        #if CESTA_WIDGET
        guard let id = Bundle.main.object(forInfoDictionaryKey: "CestaGroup") as? String,
              let defaults = UserDefaults(suiteName: id),
              let lists = state["lists"] as? [JSONObject],
              let list = lists.first(where: { ($0["id"] as? String) == (state["current"] as? String) }),
              let items = list["items"] as? [JSONObject] else { return }
        let pending = items.filter { $0["inList"] as? Bool == true && $0["checked"] as? Bool == false }
        let names = pending.compactMap { $0["name"] as? String }
        guard defaults.stringArray(forKey: "items") != names || defaults.string(forKey: "name") != list["name"] as? String else { return }
        defaults.set(list["name"], forKey: "name")
        defaults.set(names, forKey: "items")
        WidgetCenter.shared.reloadTimelines(ofKind: "CestaWidget")
        #endif
    }
}
