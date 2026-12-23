import AppIntents
import Foundation

extension Notification.Name {
    static let cestaShortcut = Notification.Name("CestaAddProduct")
}

enum ShortcutQueue {
    private static let key = "cesta.pendingItems"
    static func take() -> String {
        let names = UserDefaults.standard.stringArray(forKey: key) ?? []
        UserDefaults.standard.removeObject(forKey: key)
        return names.joined(separator: "\n")
    }

    static func append(_ text: String) {
        let names = UserDefaults.standard.stringArray(forKey: key) ?? []
        UserDefaults.standard.set(names + [text], forKey: key)
        NotificationCenter.default.post(name: .cestaShortcut, object: nil)
    }
}

@available(iOS 16.0, *)
struct AddToCesta: AppIntent {
    static var title: LocalizedStringResource = "Añadir a la lista de compras"
    static var openAppWhenRun: Bool = true

    @Parameter(title: "Producto y cantidad") var product: String

    @MainActor
    func perform() async throws -> some IntentResult {
        ShortcutQueue.append(product)
        return .result()
    }
}

@available(iOS 16.0, *)
struct CestaShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: AddToCesta(), phrases: [
            "Añadir un producto a \(.applicationName)",
            "Agregar a \(.applicationName)"
        ], shortTitle: "Añadir producto", systemImageName: "cart.badge.plus")
    }
}
