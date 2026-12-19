import SwiftUI
import Foundation

enum Paint {
    static let violet = Color(uiColor: UIColor { style in
        style.userInterfaceStyle == .dark
            ? UIColor(red: 0.73, green: 0.67, blue: 1, alpha: 1)
            : UIColor(red: 0.36, green: 0.26, blue: 0.75, alpha: 1)
    })
    static let green = Color(uiColor: UIColor { style in
        style.userInterfaceStyle == .dark
            ? UIColor(red: 0.29, green: 0.84, blue: 0.74, alpha: 1)
            : UIColor(red: 0, green: 0.44, blue: 0.36, alpha: 1)
    })
    static let paper = Color(uiColor: .systemBackground)
    static let soft = Color(uiColor: .secondarySystemBackground)
    static let loss = Color(uiColor: UIColor { t in
        t.userInterfaceStyle == .dark
        ? UIColor(red: 1, green: 0.52, blue: 0.58, alpha: 1)
        : UIColor(red: 0.73, green: 0.16, blue: 0.26, alpha: 1)
    })
    static let amber = Color(uiColor: UIColor { t in
        t.userInterfaceStyle == .dark ? .systemYellow : UIColor(red: 0.65, green: 0.36, blue: 0.04, alpha: 1)
    })
    static let hairline = Color(uiColor: .separator).opacity(0.46)
    static func direction(_ n: Double?) -> Color {
        guard let n, n != 0 else { return .secondary }
        return n > 0 ? green : loss
    }
}

func validTicker(_ symbol: String) -> Bool {
    symbol.range(of: #"^(?:[A-Z][A-Z0-9]{0,13}(?:[.-][A-Z0-9]+)?|[A-Z0-9]{2,12}/USD)$"#,
                 options: .regularExpression) != nil && symbol.count <= 16
}

func symbolPath(_ symbol: String) -> String {
    symbol.replacingOccurrences(of: "/", with: "-")
}

func number(_ value: Double, digits: Int = 2) -> String {
    value.formatted(.number.precision(.fractionLength(0...digits)))
}

func money(_ value: Double, _ currency: String = "USD", detail: Bool = false) -> String {
    let precision = detail ? 2...8 : 2...2
    return value.formatted(.currency(code: currency).precision(.fractionLength(precision)))
}

func pct(_ value: Double?) -> String {
    guard let value, value.isFinite else { return "—" }
    return (value > 0 ? "+" : "") + number(value) + "%"
}

func parseStamp(_ stamp: String?) -> Date? {
    guard let stamp else { return nil }
    let value = stamp.count == 10 ? stamp + "T12:00:00Z" : stamp
    let full = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
    return (try? full.parse(value)) ?? (try? Date.ISO8601FormatStyle().parse(value))
}

func stampText(_ stamp: String?) -> String {
    guard let stamp else { return "Date unavailable" }
    if stamp.count == 10, let day = parseStamp(stamp) {
        var style = Date.FormatStyle().month(.abbreviated).day().year()
        style.timeZone = TimeZone(secondsFromGMT: 0) ?? .current
        return day.formatted(style)
    }
    return parseStamp(stamp)?.formatted(date: .abbreviated, time: .shortened) ?? stamp
}

func siteURL(_ path: String) -> URL {
    URL(string: Configuration.site + path) ?? URL(string: Configuration.site)!
}

struct Company: Decodable {
    let symbol: String
    let name: String?
    let exchange: String?
    let sector: String?
    let description: String?
}

struct Quote: Decodable {
    let price: Double?
    let changePct: Double?
    let currency: String?
    let asOf: String?
    let session: String?
    let source: String?
    let stale: Bool?
    var previousClose: Double?
}

struct QuoteRow: Decodable {
    let company: Company?
    let quote: Quote?
    var date: Date? { parseStamp(quote?.asOf) }
    var price: Double? {
        guard quote?.currency == "USD", let value = quote?.price, value.isFinite, value > 0,
              let date, date <= Date().addingTimeInterval(60) else { return nil }
        return value
    }
    var priceText: String { price.map { money($0, detail: $0 < 1) } ?? "—" }
    var change: Double? { price == nil ? nil : quote?.changePct }
}

struct Brand: View {
    var large = false
    var body: some View {
        HStack(spacing: 9) {
            Image("Mark").resizable().scaledToFit().frame(width: large ? 35 : 29, height: large ? 35 : 29)
                .accessibilityHidden(true)
            Text("AURYN").font(large ? .headline : .subheadline.bold()).tracking(2.5)
                .fixedSize().foregroundStyle(.primary)
        }
    }
}

struct SectionTitle: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text).font(.headline).frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 12).accessibilityAddTraits(.isHeader)
    }
}

struct Caption: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(verbatim: ResearchCopy.prose(text)).font(.footnote).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
    }
}

struct SolidAction: ButtonStyle {
    func makeBody(configuration: ButtonStyleConfiguration) -> some View {
        configuration.label.font(.body.weight(.semibold))
            .foregroundStyle(.white).multilineTextAlignment(.center)
            .padding(.horizontal, 12).padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 48)
            .background(Color(red: 0.36, green: 0.26, blue: 0.75), in: RoundedRectangle(cornerRadius: 13))
            .opacity(configuration.isPressed ? 0.75 : 1)
    }
}

struct SearchField: View {
    @Binding var term: String
    var prompt = "Search symbols"
    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(.secondary).accessibilityHidden(true)
            TextField(prompt, text: $term)
                .autocorrectionDisabled().textInputAutocapitalization(.never).submitLabel(.search)
            if !term.isEmpty {
                Button { term = "" } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary).frame(width: 36, height: 44)
                }.accessibilityLabel("Clear search")
            }
        }.padding(.leading, 12).padding(.trailing, 6).frame(minHeight: 44)
            .background(Paint.soft, in: RoundedRectangle(cornerRadius: 12))
    }
}

struct ContentPage<Content: View>: View {
    @ViewBuilder let content: () -> Content
    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 12) { content() }
                .frame(maxWidth: 900).padding(.horizontal, 18).padding(.top, 10).padding(.bottom, 38)
                .frame(maxWidth: .infinity)
        }.scrollDismissesKeyboard(.interactively)
            .toolbarBackground(Paint.paper, for: .navigationBar, .tabBar)
            .toolbarBackground(.visible, for: .navigationBar, .tabBar)
    }
}

struct ValueLine: View {
    let title: String
    let value: String
    init(_ title: String, _ value: String) {
        self.title = title
        self.value = value
    }
    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 12) {
                Text(title).foregroundStyle(.secondary).fixedSize()
                Spacer(minLength: 0)
                Text(value).fontWeight(.medium).fixedSize()
            }
            VStack(alignment: .leading, spacing: 3) {
                Text(title).foregroundStyle(.secondary)
                Text(value).fontWeight(.medium)
            }
        }.font(.subheadline).monospacedDigit().frame(minHeight: 28).accessibilityElement(children: .combine)
    }
}

struct TitleBar: View {
    let name: String
    var count: String? = nil
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Text(name).font(.title2.bold()).accessibilityAddTraits(.isHeader)
            if let count { Caption(count) }
        }
    }
}

struct Ticker: Identifiable, Hashable {
    let symbol: String
    var view: Lens? = nil
    var id: String { symbol }
}

struct TickerButton<Content: View>: View {
    let symbol: String
    @ViewBuilder let content: () -> Content
    var body: some View {
        NavigationLink(value: Ticker(symbol: symbol)) {
            content().frame(maxWidth: .infinity, minHeight: 46, alignment: .leading).contentShape(Rectangle())
        }.buttonStyle(.plain).disabled(!validTicker(symbol))
            .accessibilityHint("Open company research")
    }
}

struct Change: View {
    let value: Double?
    var body: some View {
        Text(pct(value)).foregroundStyle(Paint.direction(value)).monospacedDigit()
    }
}

struct CompanyLine: View {
    let symbol: String
    var subtitle: String? = nil
    var row: QuoteRow? = nil
    var body: some View {
        TickerButton(symbol: symbol) {
            HStack(spacing: 10) {
                CompanyMark(symbol: symbol)
                VStack(alignment: .leading, spacing: 3) {
                    Text(symbol).font(.subheadline.bold())
                    if let label = subtitle ?? row?.company?.name {
                        Text(label).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                    }
                }
                Spacer(minLength: 0)
                if let row, row.price != nil {
                    VStack(alignment: .trailing, spacing: 2) {
                        Text(row.priceText).fontWeight(.medium).monospacedDigit()
                        HStack(spacing: 4) {
                            if row.quote?.stale == true { Text("Older").foregroundStyle(.secondary) }
                            Change(value: row.change)
                        }.font(.caption)
                    }.font(.subheadline).layoutPriority(1)
                }
                Image(systemName: "chevron.right").font(.caption2.bold()).foregroundStyle(.tertiary)
            }.padding(.vertical, 5)
        }
    }
}

struct RetryLine: View {
    let message: String
    let action: () -> Void
    var body: some View {
        HStack {
            Caption(message)
            Spacer(minLength: 8)
            Button("Retry", action: action).font(.subheadline.bold()).frame(minHeight: 44)
        }
    }
}

struct CloseButton: ToolbarContent {
    @Environment(\.dismiss) private var dismiss
    var body: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) { Button("Done") { dismiss() } }
    }
}

// Financial values always sit on a high-contrast surface. Material is for controls.
struct Surface<Content: View>: View {
    var inset: CGFloat = 14
    var gap: CGFloat = 10
    @ViewBuilder let content: () -> Content
    var body: some View {
        VStack(alignment: .leading, spacing: gap) { content() }
            .frame(maxWidth: .infinity, alignment: .leading).padding(inset)
            .background(Paint.paper, in: RoundedRectangle(cornerRadius: 19, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 19, style: .continuous).strokeBorder(Paint.hairline, lineWidth: 0.75))
    }
}

struct CompanyMark: View {
    @EnvironmentObject private var store: Store
    let symbol: String
    var size: CGFloat = 34
    private var name: String { String(symbol.split(separator: "/").first ?? "").uppercased() }
    private var hue: Color {
        let colors = [Paint.green, Paint.violet, Paint.amber, Color.blue, Color.indigo]
        return colors[name.utf8.reduce(0) { ($0 + Int($1)) % colors.count }]
    }
    var body: some View {
        let tile = RoundedRectangle(cornerRadius: size * 0.30, style: .continuous)
        Group {
            if let mark = UIImage(named: "Company" + name) ?? store.marks[symbol] {
                Image(uiImage: mark).resizable().scaledToFit().padding(size * 0.075).background(Color.white)
            } else {
                Text(String(name.prefix(3))).font(.system(size: size * 0.32, weight: .bold, design: .rounded))
                    .foregroundStyle(hue).frame(maxWidth: .infinity, maxHeight: .infinity).background(hue.opacity(0.11))
            }
        }.frame(width: size, height: size).clipShape(tile)
            .overlay(tile.strokeBorder(Paint.hairline, lineWidth: 0.6)).accessibilityHidden(true)
    }
}

struct DeltaChip: View {
    let value: Double?
    var body: some View {
        Change(value: value).font(.footnote.bold()).fixedSize()
            .padding(.vertical, 5).padding(.horizontal, 8)
            .background(Paint.direction(value).opacity(0.105), in: RoundedRectangle(cornerRadius: 8))
    }
}

struct Glyph: View {
    let name: String
    var color: Color = Paint.violet
    var body: some View {
        Image(systemName: name).font(.system(size: 16, weight: .semibold)).foregroundStyle(color)
            .frame(width: 34, height: 34).background(color.opacity(0.1), in: RoundedRectangle(cornerRadius: 11))
            .accessibilityHidden(true)
    }
}

struct Kicker: View {
    let title: String
    var color: Color = .secondary
    var body: some View {
        Text(title.uppercased()).tracking(1.1).font(.caption2.bold()).foregroundStyle(color)
    }
}

extension View {
    @ViewBuilder func aurynGlass() -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            self.glassEffect(.regular, in: Capsule())
        } else {
            self.background(.thinMaterial, in: Capsule()).overlay(Capsule().strokeBorder(Paint.hairline))
        }
        #else
        self.background(.thinMaterial, in: Capsule()).overlay(Capsule().strokeBorder(Paint.hairline))
        #endif
    }
}
