import Foundation

// The user chooses a folder for creation or a particular existing file for joining.
// Bookmarks are device-local; backups never contain access to another person's folder.
enum SharedFiles {
    static func choose(_ url: URL, message: JSONObject) throws -> Any {
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        let bookmark = try url.bookmarkData(options: .minimalBookmark, includingResourceValuesForKeys: nil, relativeTo: nil)
        let handle = UUID().uuidString
        var record: JSONObject = ["bookmark": bookmark]
        let result: Any
        if message["op"] as? String == "createShared" {
            guard let key = message["key"] as? String,
                  key.range(of: "^shared-[a-z0-9-]+$", options: .regularExpression) != nil,
                  let text = message["text"] as? String else { throw CestaError.invalid }
            let filename = "Cesta-\(key).json"
            record["filename"] = filename
            try coordinated(url.appendingPathComponent(filename), write: true) { target in
                try Data(text.utf8).write(to: target, options: .withoutOverwriting)
                return ""
            }
            result = handle
        } else {
            let text = try coordinated(url, write: false, action: read)
            result = ["text": text, "handle": handle]
        }
        UserDefaults.standard.set(record, forKey: "shared-" + handle)
        return result
    }

    static func access(_ message: JSONObject) throws -> String {
        guard let handle = message["handle"] as? String, UUID(uuidString: handle) != nil else { throw CestaError.invalid }
        let key = "shared-" + handle
        if message["op"] as? String == "unlink" {
            UserDefaults.standard.removeObject(forKey: key)
            return ""
        }
        guard let record = UserDefaults.standard.dictionary(forKey: key),
              let bookmark = record["bookmark"] as? Data else { throw CestaError.unavailable }
        var stale = false
        let root = try URL(resolvingBookmarkData: bookmark, options: [], relativeTo: nil, bookmarkDataIsStale: &stale)
        let access = root.startAccessingSecurityScopedResource()
        defer { if access { root.stopAccessingSecurityScopedResource() } }
        let url = (record["filename"] as? String).map { root.appendingPathComponent($0) } ?? root
        let write = message["op"] as? String == "writeShared"
        return try coordinated(url, write: write) { file in
            let original = try read(file)
            if !write { return original }
            guard let expected = message["expected"] as? String, expected == original,
                  let text = message["text"] as? String else { throw CestaError.conflict }
            try Data(text.utf8).write(to: file, options: .atomic)
            return ""
        }
    }

    private static func read(_ url: URL) throws -> String {
        guard (try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0) < 10_000_000,
              NSFileVersion.unresolvedConflictVersionsOfItem(at: url)?.isEmpty != false else { throw CestaError.conflict }
        return try String(contentsOf: url, encoding: .utf8)
    }

    @discardableResult
    private static func coordinated(_ url: URL, write: Bool, action: @escaping (URL) throws -> String) throws -> String {
        let coordinator = NSFileCoordinator()
        var failure: NSError?
        var result: Result<String, Error> = .failure(CestaError.unavailable)
        let block: (URL) -> Void = { target in result = Result { try action(target) } }
        if write {
            coordinator.coordinate(writingItemAt: url, options: [], error: &failure, byAccessor: block)
        } else {
            coordinator.coordinate(readingItemAt: url, options: [], error: &failure, byAccessor: block)
        }
        if let failure = failure { throw failure }
        return try result.get()
    }
}
