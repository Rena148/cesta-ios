import SwiftUI
import WidgetKit

struct ShoppingEntry: TimelineEntry {
    let date = Date()
    let title: String
    let items: [String]
}

struct CestaProvider: TimelineProvider {
    func placeholder(in context: Context) -> ShoppingEntry {
        ShoppingEntry(title: "Cesta", items: ["Leche", "Pan", "Café"])
    }

    func getSnapshot(in context: Context, completion: @escaping (ShoppingEntry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : read())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<ShoppingEntry>) -> Void) {
        completion(Timeline(entries: [read()], policy: .after(Date().addingTimeInterval(1800))))
    }

    private func read() -> ShoppingEntry {
        let group = Bundle.main.object(forInfoDictionaryKey: "CestaGroup") as? String
        let prefs = group.flatMap { UserDefaults(suiteName: $0) }
        return ShoppingEntry(title: prefs?.string(forKey: "name") ?? "Cesta", items: prefs?.stringArray(forKey: "items") ?? [])
    }
}

struct ListPreview: View {
    let entry: ShoppingEntry
    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            Label(entry.title, systemImage: "basket.fill").foregroundColor(.mint).font(.headline)
            Text("\(entry.items.count) pendientes").font(.subheadline.bold())
            ForEach(Array(entry.items.prefix(3).indices), id: \.self) { index in
                Text("· " + entry.items[index]).font(.caption).privacySensitive()
            }
        }.lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
    }
}

@main
struct CestaWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "CestaWidget", provider: CestaProvider()) { entry in
            if #available(iOS 17.0, *) {
                ListPreview(entry: entry).containerBackground(for: .widget) { Color.black }
                    .foregroundColor(.white)
            } else {
                ListPreview(entry: entry).padding()
            }
        }
        .configurationDisplayName("Cesta")
        .description("Pendientes de tu lista activa.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
