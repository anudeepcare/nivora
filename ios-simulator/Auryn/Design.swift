import SwiftUI
import Foundation

enum Paint {
    static func adaptive(_ light: UInt32, _ dark: UInt32, highContrast: (UInt32, UInt32)? = nil) -> Color {
        Color(uiColor: UIColor { traits in
            let night = traits.userInterfaceStyle == .dark
            let hex: UInt32
            if traits.accessibilityContrast == .high, let highContrast {
                hex = night ? highContrast.1 : highContrast.0
            } else {
                hex = night ? dark : light
            }
            return UIColor(red: CGFloat((hex >> 16) & 255) / 255,
                           green: CGFloat((hex >> 8) & 255) / 255,
                           blue: CGFloat(hex & 255) / 255, alpha: 1)
        })
    }
    static let ink = adaptive(0x171B30, 0xE8EEF9, highContrast: (0x080D18, 0xFFFFFF))
    static let muted = adaptive(0x404960, 0xC5D1E5, highContrast: (0x323A50, 0xE2EBF9))
    static let violet = adaptive(0x5536C7, 0xBEAEFF, highContrast: (0x402298, 0xE0D8FF))
    static let green = adaptive(0x006D60, 0x5AE5C2)
    static let loss = adaptive(0xAE2E49, 0xFFB3BF)
    static let amber = adaptive(0x8C4D08, 0xFFCC86)
    static let blue = adaptive(0x2352AB, 0x94C7FF)
    static let coral = adaptive(0xAB401D, 0xFFAE8D)
    static let button = adaptive(0x5431C8, 0x5F41CF)
    static let paper = adaptive(0xFFFFFF, 0x111B2D)
    static let canvas = adaptive(0xF4F6FA, 0x070D19)
    static let soft = adaptive(0xE9EDF5, 0x19253B)
    static let hairline = adaptive(0xBCC6D7, 0x475B76, highContrast: (0x89869E, 0x8292AC))
    static let mint = Color(red: 0.33, green: 0.99, blue: 0.82)
    static let rose = Color(red: 1, green: 0.65, blue: 0.70)
    static let gold = Color(red: 1, green: 0.81, blue: 0.41)
    static let lilac = Color(red: 0.79, green: 0.75, blue: 1)
    static let onInk = Color(red: 0.84, green: 0.89, blue: 1)
    static let action = LinearGradient(colors: [Color(red: 0.385, green: 0.245, blue: 0.895), Color(red: 0.30, green: 0.21, blue: 0.76)], startPoint: .topLeading, endPoint: .bottomTrailing)
    static let shade = adaptive(0x292349, 0x010407).opacity(0.06)
    static func direction(_ n: Double?) -> Color {
        guard let n, n != 0 else { return muted }
        return n > 0 ? green : loss
    }
}

func validTicker(_ symbol: String) -> Bool {
    symbol.range(of: #"^(?:[A-Z][A-Z0-9]{0,13}(?:[.-][A-Z0-9]+)?|[A-Z0-9]{2,12}/USD)$"#,
                 options: .regularExpression) != nil && symbol.count <= 16
}

// Keep user-entered holdings intact. A company report uses the narrower
// unqualified listing rules of providerSymbol on the website.
func researchTicker(_ symbol: String) -> Bool {
    guard validTicker(symbol) else { return false }
    if symbol.hasSuffix("/USD") { return true }
    guard symbol.count <= 15 else { return false }
    guard let dot = symbol.firstIndex(of: ".") else { return true }
    let suffix = symbol[symbol.index(after: dot)...]
    return suffix.count == 1 && !["L", "F", "V", "T"].contains(String(suffix))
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
    if value == 0 { return "0%" }
    if abs(value) < 0.0001 { return value > 0 ? "↑ <0.0001%" : "↓ <0.0001%" }
    let digits = abs(value) < 0.01 ? 4 : 2
    return (value > 0 ? "+" : "") + number(value, digits: digits) + "%"
}

func parseStamp(_ stamp: String?) -> Date? {
    guard let stamp else { return nil }
    // Report rows, charts and quote headers repeatedly read identical stamps.
    // Cache the parsed instant only. User-facing text follows the current locale.
    enum Instants {
        // NSCache synchronizes its reads and writes. The shared reference never changes.
        nonisolated(unsafe) static let cache: NSCache<NSString, NSDate> = {
            let cache = NSCache<NSString, NSDate>()
            cache.countLimit = 1024
            return cache
        }()
    }
    let key = stamp as NSString
    if let cached = Instants.cache.object(forKey: key) { return cached as Date }
    let value = stamp.count == 10 ? stamp + "T12:00:00Z" : stamp
    let fractional = value.contains(".") || value.contains(",")
    let style = Date.ISO8601FormatStyle(includingFractionalSeconds: fractional)
    let date = (try? style.parse(value)) ?? (try? Date.ISO8601FormatStyle(includingFractionalSeconds: !fractional).parse(value))
    if let date, key.length <= 48 { Instants.cache.setObject(date as NSDate, forKey: key) }
    return date
}

func stampText(_ stamp: String?) -> String {
    guard let stamp else { return "Date unavailable" }
    guard let instant = parseStamp(stamp) else { return stamp }
    if stamp.count == 10 {
        var style = Date.FormatStyle().month(.abbreviated).day().year()
        style.timeZone = TimeZone(secondsFromGMT: 0) ?? .current
        return instant.formatted(style)
    }
    return instant.formatted(date: .abbreviated, time: .shortened)
}

func siteURL(_ path: String) -> URL {
    URL(string: Configuration.site + path) ?? URL(string: Configuration.site)!
}

struct Company: Decodable, Equatable {
    let symbol: String
    let name: String?
    let exchange: String?
    let sector: String?
    let description: String?
}

struct Quote: Decodable, Equatable {
    let price: Double?
    let changePct: Double?
    let currency: String?
    let asOf: String?
    let session: String?
    let source: String?
    let stale: Bool?
    var previousClose: Double?
    // Regular close from the same US session, separate from yesterday's base.
    var sessionClose: Double? = nil
}

struct QuoteRow: Decodable, Equatable {
    let company: Company?
    let quote: Quote?
    let date: Date?

    // Parse an incoming timestamp once. The future-date check still uses the
    // current clock whenever a price is requested.
    init(company: Company?, quote: Quote?) {
        self.company = company
        self.quote = quote
        date = parseStamp(quote?.asOf)
    }

    private enum CodingKeys: String, CodingKey { case company, quote }
    init(from decoder: Decoder) throws {
        let fields = try decoder.container(keyedBy: CodingKeys.self)
        self.init(company: try fields.decodeIfPresent(Company.self, forKey: .company),
                  quote: try fields.decodeIfPresent(Quote.self, forKey: .quote))
    }
    var price: Double? {
        guard quote?.currency == "USD", let value = quote?.price, value.isFinite, value > 0,
              let date, date <= Date().addingTimeInterval(60) else { return nil }
        return value
    }
    var priceText: String { price.map { money($0, detail: $0 < 1) } ?? "—" }
    var change: Double? { dayMove(symbol: company?.symbol ?? "") }

    // The quote provider also marks the prior close stale before Monday's
    // open. Identify that session without changing freshness for any alert.
    private static let exchangeCalendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "America/New_York") ?? .gmt
        return c
    }()
    // A serialized stock session can arrive as a day or midnight UTC.
    // The actual instant stays unchanged for freshness and ordering. Crypto
    // trades through midnight, so its timestamps remain real observations.
    func sessionMarker(for symbol: String? = nil) -> String? {
        guard let stamp = quote?.asOf, let date else { return nil }
        if stamp.count == 10 { return stamp }
        guard !stream, declaredExtended == nil, let code = company?.symbol ?? symbol, !code.isEmpty, !code.contains("/"),
              quote?.currency == "USD", stamp.dropFirst(10).hasPrefix("T00:00:00"),
              date.timeIntervalSince1970.truncatingRemainder(dividingBy: 86_400) == 0 else { return nil }
        return String(stamp.prefix(10))
    }

    // NYSE scheduled US equity sessions, 2026–28. The display clock can
    // identify a missing price, but never proves a trade occurred.
    // https://www.nyse.com/trade/hours-calendars
    private struct TradingTime {
        static let closed: Set<Int> = [
            20260101,20260119,20260216,20260403,20260525,20260619,20260703,20260907,20261126,20261225,
            20270101,20270118,20270215,20270326,20270531,20270618,20270705,20270906,20271125,20271224,
            20280117,20280221,20280414,20280529,20280619,20280704,20280904,20281123,20281225
        ]
        static let early: Set<Int> = [20261127,20261224,20271126,20280703,20281124]
        let key: Int
        let minute: Int
        let second: Int
        let workingDay: Bool
        var knownYear: Bool { (2026...2028).contains(key / 10000) }
        var close: Int { Self.early.contains(key) ? 780 : 960 }
        var end: Int { close == 780 ? 1020 : 1200 }
        init(_ date: Date) {
            let c = QuoteRow.exchangeCalendar.dateComponents([.year,.month,.day,.weekday,.hour,.minute,.second], from: date)
            let day = (c.year ?? 0) * 10000 + (c.month ?? 0) * 100 + (c.day ?? 0)
            key = day
            workingDay = (2...6).contains(c.weekday ?? 0) && !Self.closed.contains(day)
            minute = (c.hour ?? 0) * 60 + (c.minute ?? 0)
            second = c.second ?? 0
        }
        var window: String? {
            guard workingDay else { return nil }
            if (240..<570).contains(minute) { return "Premarket" }
            if minute >= close && minute < end { return "After-hours" }
            return nil
        }
        static func previousDay(_ date: Date) -> Int? {
            let calendar = QuoteRow.exchangeCalendar
            for n in 1...7 {
                guard let day = calendar.date(byAdding: .day, value: -n, to: date) else { break }
                let trading = TradingTime(day)
                if trading.workingDay { return trading.key }
            }
            return nil
        }
    }

    static func scheduledTrading(at date: Date) -> Bool {
        let at = TradingTime(date)
        return at.workingDay && (240..<at.end).contains(at.minute)
    }

    private var stream: Bool {
        quote?.source?.localizedCaseInsensitiveContains("stream") == true ||
        quote?.session?.lowercased().hasPrefix("live") == true
    }
    private var declaredExtended: String? {
        let raw = quote?.session?.lowercased().filter { $0.isLetter } ?? ""
        if raw.contains("premarket") { return "Premarket" }
        if raw.contains("afterhours") || raw.contains("postmarket") { return "After-hours" }
        return nil
    }

    // Keep the session of the observation, even if the user opens the app
    // in a different time zone or after the market has moved on.
    var extendedSession: String? {
        guard let label = declaredExtended, let date, quote?.currency == "USD",
              let symbol = company?.symbol, !symbol.isEmpty, !symbol.contains("/"),
              sessionMarker() == nil else { return nil }
        return TradingTime(date).window == label ? label : nil
    }

    // V1 can timestamp a snapshot after a genuine trade. Only prefer the
    // verified trade over that snapshot in the very same market window.
    func supersedesSnapshot(_ snapshot: QuoteRow) -> Bool {
        guard snapshot.quote?.source == "EODHD · delayed / indicative",
              snapshot.quote?.session == "Last available quote",
              snapshot.sessionMarker() == nil, let instant = snapshot.date,
              let phase = extendedSession, let date else { return false }
        let time = TradingTime(instant)
        return time.key == TradingTime(date).key && time.window == phase
    }

    private func sessionClose(at instant: Date, marker: String?, symbol: String?) -> String? {
        guard let code = company?.symbol ?? symbol, !code.isEmpty, !code.contains("/"),
              quote?.currency == "USD", declaredExtended == nil else { return nil }
        let time = TradingTime(instant)
        guard time.workingDay else { return nil }
        if let marker { return marker }
        // An isolated streaming trade at 4:00 is not an official closing bar.
        guard !stream, time.minute == time.close, time.second == 0 else { return nil }
        return String(instant.ISO8601Format().prefix(10))
    }
    // Daily candles use exchange days. A postmarket trade at midnight UTC
    // can still belong to the preceding US business day.
    func chartDay(for symbol: String) -> String? {
        if let marker = sessionMarker(for: symbol) { return marker }
        guard let date else { return nil }
        if symbol.contains("/") { return String(date.ISO8601Format().prefix(10)) }
        let day = TradingTime(date).key
        return String(format: "%04d-%02d-%02d", day / 10_000, day / 100 % 100, day % 100)
    }

    var closeStamp: String? {
        guard let date else { return nil }
        let marker = sessionMarker()
        let instant = marker.flatMap { parseStamp($0) } ?? date
        return sessionClose(at: instant, marker: marker, symbol: nil)
    }

    // A new session should never inherit the prior day's *previous* close.
    func priorClose(for trade: Date) -> Double? {
        guard let date, sessionMarker() == nil, date < trade,
              TradingTime(trade).workingDay, TradingTime(trade).knownYear,
              TradingTime(date).key == TradingTime.previousDay(trade) else { return nil }
        return confirmedClose
    }

    var confirmedClose: Double? {
        if closeStamp != nil, sessionMarker() == nil { return price }
        guard extendedSession == "After-hours", let close = quote?.sessionClose,
              close.isFinite, close > 0 else { return nil }
        return close
    }

    var afterHoursMove: Double? {
        guard extendedSession == "After-hours", let price, let base = confirmedClose else { return nil }
        let delta = (price / base - 1) * 100
        return delta.isFinite ? delta : nil
    }

    var quoteCaption: String { caption(at: Date()) }

    func missingExtended(at now: Date) -> String? {
        guard let date, price != nil, let code = company?.symbol,
              !code.contains("/"), !code.isEmpty else { return nil }
        let current = TradingTime(now)
        guard current.knownYear, let label = current.window else { return nil }
        if extendedSession == label && TradingTime(date).key == current.key { return nil }
        return label == "Premarket" ? "No premarket price" : "No after-hours price"
    }

    // Session labels and financial dates follow the exchange. Only a real
    // observation can be converted to the viewer’s time zone. Never convert
    // a date-only record into a clock time, even for an extended session.
    private func dateLabel(_ date: Date, relativeTo now: Date, zone: TimeZone, locale: Locale) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        var style = Date.FormatStyle(locale: locale, timeZone: zone).month(.abbreviated).day()
        if !calendar.isDate(date, equalTo: now, toGranularity: .year) { style = style.year() }
        return date.formatted(style)
    }

    // A New York session can straddle midnight for the customer. Show
    // their local date as well when a time alone could mean today.
    private func localStamp(_ date: Date, relativeTo now: Date, zone: TimeZone, locale: Locale,
                            compact: Bool) -> String {
        var local = Calendar(identifier: .gregorian)
        local.timeZone = zone
        let sameDay = local.isDate(date, inSameDayAs: now)
        if !sameDay && (compact || now.timeIntervalSince(date) >= 86_400) {
            return dateLabel(date, relativeTo: now, zone: zone, locale: locale)
        }
        let clock = date.formatted(Date.FormatStyle(time: .shortened, locale: locale, timeZone: zone))
        if sameDay { return clock }
        return dateLabel(date, relativeTo: now, zone: zone, locale: locale) + " · " + clock
    }

    // The wide portfolio table has space for a clock or a date under value.
    func compactStamp(at now: Date, symbol: String? = nil, timeZone: TimeZone = .autoupdatingCurrent,
                      locale: Locale = .autoupdatingCurrent) -> String {
        guard let date, date <= now.addingTimeInterval(60) else { return "" }
        let marker = sessionMarker(for: symbol)
        let observed = marker.flatMap { parseStamp($0) } ?? date
        if marker != nil || sessionClose(at: observed, marker: marker, symbol: symbol) != nil {
            return dateLabel(observed, relativeTo: now, zone: Self.exchangeCalendar.timeZone, locale: locale)
        }
        return localStamp(date, relativeTo: now, zone: timeZone, locale: locale, compact: true)
    }

    func caption(at now: Date, symbol: String? = nil, timeZone: TimeZone = .autoupdatingCurrent,
                 locale: Locale = .autoupdatingCurrent) -> String {
        guard let raw = date, let quote, raw <= now.addingTimeInterval(60) else { return "Time unavailable" }
        let marker = sessionMarker(for: symbol)
        let date = marker.flatMap { parseStamp($0) } ?? raw
        if quote.source == "Synthetic preview", quote.session == "Illustrative close" {
            return "Sample · " + dateLabel(date, relativeTo: now, zone: Self.exchangeCalendar.timeZone, locale: locale)
        }
        let current = TradingTime(now)
        let observation = TradingTime(date)
        let same = observation.key == current.key
        if sessionClose(at: date, marker: marker, symbol: symbol) != nil {
            let day = dateLabel(date, relativeTo: now, zone: Self.exchangeCalendar.timeZone, locale: locale)
            let prior = !same && observation.key == TradingTime.previousDay(now)
            if same || (prior && (!current.workingDay || current.minute < 570)) {
                return marker == nil ? "At close · " + day : "As of " + day
            }
            if prior && marker == nil && current.minute < current.close {
                return "Prior close · " + day
            }
            return "Stale · " + day
        }
        let age = now.timeIntervalSince(raw)
        let delayed = quote.source?.localizedCaseInsensitiveContains("delay") == true ||
                      quote.session?.localizedCaseInsensitiveContains("delay") == true
        let old = quote.stale == true || age > (stream ? 120 : (delayed ? 2700 : 180))
        if marker != nil {
            let day = dateLabel(date, relativeTo: now, zone: .gmt, locale: locale)
            return (old ? "Stale · " : "As of ") + day
        }
        let when = localStamp(date, relativeTo: now, zone: timeZone, locale: locale, compact: false)
        if let phase = extendedSession {
            if !same {
                let recent = observation.key == TradingTime.previousDay(now) &&
                    (!current.workingDay || current.minute < 570)
                return (recent ? "" : "Stale · ") + phase + " · " + when
            }
            if old { return phase + " · Stale · " + when }
            if delayed { return phase + " · Delayed · " + when }
            return phase + " · " + when
        }
        // A late regular observation can be the latest available price all
        // weekend. Its time is useful, but it isn't a verified closing bar.
        if let code = company?.symbol ?? symbol, !code.contains("/"), quote.currency == "USD",
           observation.workingDay, (observation.close - 15..<observation.close).contains(observation.minute),
           (same && current.minute >= current.close) ||
                (!same && (!current.workingDay || current.minute < 570) && observation.key == TradingTime.previousDay(now)) {
            return "Last price · " + when
        }
        if old { return "Stale · " + when }
        if stream { return "Last trade · " + when }
        if delayed { return "Delayed · " + when }
        return "As of " + when
    }

    // A quote may supply the previous close but no movement, or a zero
    // placeholder. Compare only prices from the same equity quote.
    func dayMove(symbol: String) -> Double? {
        guard let price, let quote, price.isFinite, price > 0,
              company?.symbol == nil || company?.symbol == symbol else { return nil }
        let reported: Double? = quote.changePct.flatMap { $0.isFinite ? $0 : nil }
        // Several delayed feeds send a zero when the daily comparison is
        // unavailable. Do not count an unverified old placeholder as a flat day.
        let fallback = reported == 0 && (quote.stale == true || extendedSession != nil) ? nil : reported
        guard !symbol.contains("/"), let previous = quote.previousClose else {
            return fallback.flatMap { $0 > -50 && $0 < 100 ? $0 : nil }
        }
        guard previous.isFinite, previous > 0, price > previous / 2, price < previous * 2 else { return nil }
        let calculated = (price - previous) / previous * 100
        return calculated.isFinite ? calculated : fallback
    }
}

struct Brand: View {
    var large = false
    var body: some View {
        HStack(spacing: 7) {
            Image("Mark").resizable().scaledToFit().frame(width: large ? 35 : 25, height: large ? 35 : 25)
                .accessibilityHidden(true)
            Text("AURYN").font(large ? .headline.weight(.medium) : .subheadline.weight(.medium)).tracking(1.8)
                .fixedSize().foregroundStyle(Paint.ink)
        }
    }
}

struct SectionTitle: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text).font(.system(.headline, design: .rounded, weight: .medium)).foregroundStyle(Paint.ink).frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 6).accessibilityAddTraits(.isHeader)
    }
}

struct Caption: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(verbatim: ResearchCopy.prose(text)).font(.footnote).foregroundStyle(Paint.muted).fixedSize(horizontal: false, vertical: true)
    }
}

struct SolidAction: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityReduceTransparency) private var opaque
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.isEnabled) private var enabled

    func makeBody(configuration: ButtonStyleConfiguration) -> some View {
        let pressed = configuration.isPressed
        return face(configuration.label)
            .opacity(enabled ? (pressed ? 0.91 : 1) : 0.54)
            .scaleEffect(pressed && !reduceMotion ? 0.99 : 1)
            .animation(reduceMotion ? nil : .easeOut(duration: pressed ? 0.07 : 0.14), value: pressed)
    }

    @ViewBuilder private func face(_ label: ButtonStyleConfiguration.Label) -> some View {
        let shape = RoundedRectangle(cornerRadius: 20, style: .continuous)
        let content = label.font(.subheadline.weight(.medium))
            .foregroundStyle(.white).multilineTextAlignment(.center)
            .padding(.horizontal, 14).padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 48)
            .contentShape(shape)
        #if compiler(>=6.2)
        if #available(iOS 26.0, *), !opaque, contrast == .standard {
            content.glassEffect(.regular.tint(Paint.button).interactive(!reduceMotion), in: shape)
        } else {
            content.background(Paint.action, in: shape)
        }
        #else
        content.background(Paint.action, in: shape)
        #endif
    }
}

struct SearchField: View {
    @Binding var term: String
    var prompt = "Search symbols"
    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(Paint.muted).accessibilityHidden(true)
            TextField(prompt, text: $term, prompt: Text(prompt).foregroundColor(Paint.muted)).font(.subheadline)
                .autocorrectionDisabled().textInputAutocapitalization(.never).submitLabel(.search)
            if !term.isEmpty {
                Button { term = "" } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(Paint.muted).frame(width: 44, height: 44)
                }.accessibilityLabel("Clear search")
            }
        }.padding(.leading, 12).padding(.trailing, 6).frame(minHeight: 44)
            .background(Paint.paper, in: RoundedRectangle(cornerRadius: 15, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 15, style: .continuous)
                .strokeBorder(Paint.hairline.opacity(0.8)).allowsHitTesting(false))
    }
}

// Only a deliberate page switch resets the scroll position. Keep the view's
// identity during refreshes, searches, disclosure changes and navigation back.
struct PageScroll<Content: View>: View {
    let page: String?
    @ViewBuilder let content: () -> Content

    var body: some View {
        // A scrollTo issued during deceleration or before a new lazy stack
        // lays out can leave a short page with the previous page's offset.
        // The owning screen holds its selection, filters and loaded models.
        if let page {
            ScrollView { content() }.id(page)
        } else {
            ScrollView { content() }
        }
    }
}

struct ContentPage<Content: View>: View {
    var page: String? = nil
    @ViewBuilder let content: () -> Content
    var body: some View {
        PageScroll(page: page) {
            LazyVStack(alignment: .leading, spacing: 12) { content() }
                .frame(maxWidth: 900).padding(.horizontal, 16).padding(.top, 4).padding(.bottom, 80)
                .frame(maxWidth: .infinity)
        }.scrollBounceBehavior(.basedOnSize).scrollDismissesKeyboard(.interactively)
            .background { AurynBackdrop() }
            .disclosureGroupStyle(AurynDisclosure())
    }
}

// Numeric strings retain their digits as a unit, including exact prices.
// Textual values such as names, attributions and dates still wrap normally.
struct ReadingValue: View {
    let value: String
    private var numeric: Bool {
        var letters = 0
        var hasDigit = false
        for ch in value {
            if ch.isNumber { hasDigit = true }
            if ch.isLetter {
                letters += 1
                if letters > 5 { return false }
            }
        }
        return hasDigit
    }
    var body: some View {
        if numeric {
            ViewThatFits(in: .horizontal) {
                Text(verbatim: value).fixedSize()
                Text(verbatim: value).font(.footnote.monospacedDigit()).fixedSize()
                ScrollView(.horizontal) {
                    Text(verbatim: value).fixedSize()
                }.scrollIndicators(.visible)
            }
            .accessibilityElement(children: .ignore).accessibilityLabel(Text(verbatim: value))
        } else {
            Text(verbatim: value).fixedSize(horizontal: false, vertical: true)
        }
    }
}

// Keep one label and one value in the hierarchy. Wrap a long caption in
// place when there is room for it, otherwise put the value on its own line.
private struct MeasureFit {
    let vertical: Bool
    let labelWidth: CGFloat

    init(width: CGFloat, label: CGFloat, value: CGFloat, large: Bool) {
        let available = max(0, width)
        let room = max(0, available - value - 12)
        vertical = large || room < min(label, max(100, available * 0.43)) || label > room * 1.8
        labelWidth = vertical ? available : room
    }
}

private struct MeasureLayout: Layout {
    let large: Bool
    struct Cache {
        let ideal: [CGSize]
        var width: CGFloat?
        var large = false
        var rects: [CGRect] = []
    }
    func makeCache(subviews: Subviews) -> Cache {
        Cache(ideal: subviews.map { $0.sizeThatFits(.unspecified) })
    }
    func updateCache(_ cache: inout Cache, subviews: Subviews) {
        cache = makeCache(subviews: subviews)
    }
    private func measure(_ width: CGFloat, _ views: Subviews, _ cache: inout Cache) {
        guard cache.width != width || cache.large != large else { return }
        guard views.count == 2, cache.ideal.count == 2 else { cache.rects = []; return }
        let value = cache.ideal[1]
        let fit = MeasureFit(width: width, label: cache.ideal[0].width, value: value.width, large: large)
        let left = views[0].sizeThatFits(ProposedViewSize(width: fit.labelWidth, height: nil))
        let below = fit.vertical || left.width > fit.labelWidth + 0.5
        let labelHeight = !fit.vertical && below
            ? views[0].sizeThatFits(ProposedViewSize(width: width, height: nil)).height : left.height
        let label = CGRect(x: 0, y: 0, width: below ? width : fit.labelWidth, height: labelHeight)
        let amount: CGRect
        if below {
            let full = views[1].sizeThatFits(ProposedViewSize(width: width, height: nil))
            amount = CGRect(x: 0, y: labelHeight + 3, width: width, height: full.height)
        } else {
            amount = CGRect(x: width - value.width, y: 0, width: value.width, height: value.height)
        }
        cache.width = width
        cache.large = large
        cache.rects = [label, amount]
    }
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) -> CGSize {
        let natural = cache.ideal.reduce(CGFloat(12)) { $0 + $1.width }
        let width = proposal.width.flatMap { $0.isFinite ? max(0, $0) : nil } ?? natural
        measure(width, subviews, &cache)
        return CGSize(width: width, height: cache.rects.reduce(CGFloat.zero) { max($0, $1.maxY) })
    }
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) {
        measure(bounds.width, subviews, &cache)
        for (index, rect) in cache.rects.enumerated() {
            subviews[index].place(at: CGPoint(x: bounds.minX + rect.minX, y: bounds.minY + rect.minY),
                                  anchor: .topLeading, proposal: ProposedViewSize(rect.size))
        }
    }
}

struct ValueLine: View {
    let title: String
    let value: String
    @Environment(\.dynamicTypeSize) private var type
    init(_ title: String, _ value: String) {
        self.title = title
        self.value = value
    }
    var body: some View {
        MeasureLayout(large: type.isAccessibilitySize) {
            Text(verbatim: title).foregroundStyle(Paint.muted)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            ReadingValue(value: value)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .font(.subheadline.monospacedDigit())
        .frame(maxWidth: .infinity, minHeight: 29, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

struct TitleBar: View {
    let name: String
    var count: String? = nil
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Text(name).font(.system(.title2, design: .default, weight: .bold)).tracking(-0.55).foregroundStyle(Paint.ink).accessibilityAddTraits(.isHeader)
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

struct TickerIdentity: View {
    @EnvironmentObject private var store: Store
    let symbol: String
    @AppStorage("auryn.hideTotals") private var masked = false

    var body: some View {
        HStack(spacing: 5) {
            Text(symbol).font(.subheadline.weight(.semibold)).foregroundStyle(Paint.ink)
                .lineLimit(2).minimumScaleFactor(0.85)
            if let workspace = store.snapshot?.workspace {
                if !masked && workspace.positions.contains(where: { $0.symbol == symbol && $0.assetType != "cash" && $0.quantity > 0 }) {
                    Image(systemName: "briefcase.fill").font(.caption2).foregroundStyle(Paint.green)
                        .accessibilityLabel("In portfolio")
                } else if workspace.watchlist.contains(where: { $0.symbol == symbol }) {
                    Image(systemName: "bookmark.fill").font(.caption2).foregroundStyle(Paint.violet)
                        .accessibilityLabel("On watchlist")
                }
            }
        }.accessibilityElement(children: .combine)
    }
}

struct CompanyLine: View {
    @Environment(\.timeZone) private var quoteZone
    let symbol: String
    var subtitle: String? = nil
    var row: QuoteRow? = nil
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let stacked = size > .xLarge || symbol.count > 10
        let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 5))
                             : AnyLayout(HStackLayout(spacing: 8))
        TickerButton(symbol: symbol) {
            HStack(spacing: 10) {
                CompanyMark(symbol: symbol)
                layout {
                    VStack(alignment: .leading, spacing: 3) {
                        TickerIdentity(symbol: symbol)
                        if let label = subtitle ?? row?.company?.name,
                           !label.isEmpty, label.caseInsensitiveCompare(symbol) != .orderedSame {
                            Text(label).font(.caption).foregroundStyle(Paint.muted)
                                .lineLimit(stacked ? nil : 2)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }.frame(maxWidth: .infinity, alignment: .leading)
                    if let row, let amount = row.price {
                        quote(row, amount: amount, stacked: stacked)
                    }
                }
                Image(systemName: "chevron.right").font(.caption2.weight(.medium))
                    .foregroundStyle(Paint.muted).accessibilityHidden(true)
            }.padding(.vertical, 5)
        }
    }

    private func quote(_ row: QuoteRow, amount: Double, stacked: Bool) -> some View {
        let move = row.dayMove(symbol: symbol)
        let older = row.quote?.stale == true
        return VStack(alignment: stacked ? .leading : .trailing, spacing: 2) {
            ReadingValue(value: money(amount, detail: amount < 1)).monospacedDigit()
            if let move { DeltaChip(value: move) }
            if older || row.extendedSession != nil {
                Text(row.caption(at: Date(), symbol: symbol, timeZone: quoteZone)).font(.caption2).foregroundStyle(Paint.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }.font(.subheadline).layoutPriority(1)
    }
}

struct RetryLine: View {
    let message: String
    let action: () -> Void
    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 12) {
                Caption(message).frame(minWidth: 140, maxWidth: .infinity, alignment: .leading)
                retry
            }
            VStack(alignment: .leading, spacing: 0) {
                Caption(message)
                retry
            }
        }
    }

    private var retry: some View {
        Button(action: action) {
            Text("Retry").font(.subheadline.weight(.medium))
                .frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
        }.fixedSize()
    }
}

struct CloseButton: ToolbarContent {
    @Environment(\.dismiss) private var dismiss
    var body: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) { Button("Done") { dismiss() } }
    }
}

// Keep the color field fixed behind the scroll view. No per-row blur or moving gradients.
struct AurynBackdrop: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceTransparency) private var opaque
    @Environment(\.colorSchemeContrast) private var contrast

    var body: some View {
        let dark = scheme == .dark
        ZStack {
            Paint.canvas
            if !opaque && contrast == .standard {
                let light = dark ? Color(red: 0.10, green: 0.18, blue: 0.29) : Color(red: 0.90, green: 0.90, blue: 1)
                RadialGradient(colors: [light.opacity(dark ? 0.50 : 0.66), .clear],
                               center: .topTrailing, startRadius: 0, endRadius: 460)
                RadialGradient(colors: [Color.teal.opacity(dark ? 0.13 : 0.075), .clear],
                               center: .topLeading, startRadius: 0, endRadius: 330)
                if dark {
                    RadialGradient(colors: [Color(red: 0.24, green: 0.16, blue: 0.45).opacity(0.16), .clear],
                                   center: .bottomLeading, startRadius: 0, endRadius: 390)
                }
            }
        }.ignoresSafeArea().allowsHitTesting(false).accessibilityHidden(true)
    }
}

// Lightweight surfaces keep small text and moving price columns legible.
private struct ReadingSurface: ViewModifier {
    let radius: CGFloat
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceTransparency) private var opaque
    @Environment(\.colorSchemeContrast) private var contrast

    func body(content: Content) -> some View {
        let dark = scheme == .dark
        let solid = opaque || contrast == .increased
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        let top = solid ? Paint.hairline : Color.white.opacity(dark ? 0.13 : 0.98)
        let bottom = solid ? Paint.hairline : Paint.hairline.opacity(dark ? 0.72 : 0.64)
        let edge = LinearGradient(colors: [top, bottom], startPoint: .topLeading, endPoint: .bottomTrailing)
        return content.background {
            shape.fill(Paint.paper)
        }.overlay(shape.strokeBorder(edge, lineWidth: solid ? 1 : 0.7).allowsHitTesting(false))
    }
}

struct Surface<Content: View>: View {
    var inset: CGFloat = 14
    var gap: CGFloat = 10
    @ViewBuilder let content: () -> Content
    var body: some View {
        VStack(alignment: .leading, spacing: gap) { content() }
            .frame(maxWidth: .infinity, alignment: .leading).padding(inset)
            .aurynSurface(cornerRadius: 19)
    }
}

struct CompanyMark: View {
    @EnvironmentObject private var store: Store
    let symbol: String
    var size: CGFloat = 34
    private var ticker: String { symbol.trimmingCharacters(in: .whitespacesAndNewlines).uppercased() }
    private var name: String { String(ticker.split(separator: "/").first ?? "") }
    var body: some View {
        let tile = RoundedRectangle(cornerRadius: size * 0.23, style: .continuous)
        let key = ticker
        let side = size * 0.84
        ZStack {
            if key == "BTC/USD" {
                tile.fill(Color(red: 0.97, green: 0.54, blue: 0.07))
                Image(systemName: "bitcoinsign").font(.system(size: size * 0.59, weight: .bold))
                    .rotationEffect(.degrees(13)).foregroundStyle(.white)
            } else if key == "ETH/USD" {
                tile.fill(Color(red: 0.26, green: 0.36, blue: 0.72))
                Text(verbatim: "Ξ").font(.system(size: size * 0.63, weight: .semibold))
                    .foregroundStyle(.white)
            } else if let mark = store.logos.image(for: key) {
                // Round the backing only. The entire original, including its corners,
                // stays inside the safe area at every size used by the app.
                tile.fill(mark.backing)
                Image(uiImage: mark.image).renderingMode(.original)
                    .resizable().scaledToFit().frame(width: side, height: side)
            } else {
                tile.fill(Color(red: 0.11, green: 0.19, blue: 0.31))
                Text(verbatim: String(name.prefix(4)))
                    .font(.system(size: size * 0.36, weight: .bold, design: .rounded))
                    .foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.65)
                    .frame(width: side)
                    .task(id: key) { await store.loadVisibleMark(key) }
            }
        }.frame(width: size, height: size)
            .overlay(tile.strokeBorder(Paint.hairline.opacity(0.55), lineWidth: 0.5))
            .allowsHitTesting(false).accessibilityHidden(true)
    }
}

struct DeltaChip: View {
    let value: Double?
    var body: some View {
        Change(value: value).font(.caption.weight(.semibold)).fixedSize()
            .padding(.vertical, 3).padding(.horizontal, 8)
            .background(Paint.direction(value).opacity(0.085), in: Capsule())
    }
}

struct Glyph: View {
    let name: String
    var color: Color = Paint.violet
    var body: some View {
        Image(systemName: name).font(.system(size: 17, weight: .medium))
            .foregroundStyle(color)
            .frame(width: 34, height: 34)
            .background(color.opacity(0.105), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            .accessibilityHidden(true)
    }
}

struct Kicker: View {
    let title: String
    var color: Color = Paint.muted
    var body: some View {
        Text(title).tracking(0.18).font(.caption.weight(.medium)).foregroundStyle(color)
    }
}

private struct GlassControl: ViewModifier {
    let cornerRadius: CGFloat
    let interactive: Bool
    @Environment(\.accessibilityReduceTransparency) private var opaque
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.colorSchemeContrast) private var contrast

    @ViewBuilder func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
        if opaque || contrast == .increased {
            content.background(Paint.paper, in: shape)
                .overlay(shape.strokeBorder(Paint.hairline).allowsHitTesting(false))
        } else {
            #if compiler(>=6.2)
            if #available(iOS 26.0, *) {
                content.glassEffect(.regular.interactive(interactive && !reduced), in: shape)
            } else {
                fallback(content, shape: shape)
            }
            #else
            fallback(content, shape: shape)
            #endif
        }
    }

    private func fallback(_ content: Content, shape: RoundedRectangle) -> some View {
        let edge = LinearGradient(colors: [.white.opacity(0.32), Paint.hairline.opacity(0.72)],
                                  startPoint: .topLeading, endPoint: .bottomTrailing)
        return content.background(.regularMaterial, in: shape)
            .overlay(shape.strokeBorder(edge, lineWidth: 0.8).allowsHitTesting(false))
    }
}

extension View {
    func aurynGlass(cornerRadius: CGFloat = 24, interactive: Bool = false) -> some View {
        modifier(GlassControl(cornerRadius: cornerRadius, interactive: interactive))
    }

    func aurynSurface(cornerRadius: CGFloat = 20) -> some View {
        modifier(ReadingSurface(radius: cornerRadius))
    }
}

// Resolve segment widths once for the actual font. Reuse the same buttons
// for one row and for wrapped choices, including their accessibility focus.
private struct ChoiceWidths {
    let cells: [CGFloat]
    let columns: Int
    let gap: CGFloat = 3

    init(ideal: [CGFloat], available: CGFloat?, readingLarge: Bool) {
        let widths = ideal.map { max(44, $0.rounded(.up)) }
        let count = widths.count
        guard count > 0 else { columns = 1; cells = []; return }
        let gaps = CGFloat(count - 1) * gap
        let total = widths.reduce(0, +)
        let space = max(0, available?.isFinite == true ? (available ?? 0) : total + gaps)
        let even = (space - gaps) / CGFloat(count)
        if total + gaps <= space {
            columns = count
            if (widths.max() ?? 0) <= even {
                cells = Array(repeating: even, count: count)
            } else {
                let extra = (space - total - gaps) / CGFloat(count)
                cells = widths.map { $0 + extra }
            }
        } else {
            let minCell: CGFloat = readingLarge ? 200 : 108
            let fit = min(count, max(1, Int((space + gap) / (minCell + gap))))
            let rows = (count + fit - 1) / fit
            let cols = (count + rows - 1) / rows
            columns = cols
            let cell = (space - CGFloat(cols - 1) * gap) / CGFloat(cols)
            cells = Array(repeating: cell, count: count)
        }
    }
}

private struct ChoiceLayout: Layout {
    let readingLarge: Bool

    // SwiftUI commonly measures the same choice strip again when placing it.
    // Keep only the last proposal. Changing labels or type invalidates it.
    struct Cache {
        var ideal: [CGFloat]
        var width: CGFloat?
        var large = false
        var rects: [CGRect] = []
        var size: CGSize = .zero
    }

    func makeCache(subviews: Subviews) -> Cache {
        Cache(ideal: subviews.map { $0.sizeThatFits(.unspecified).width })
    }

    func updateCache(_ cache: inout Cache, subviews: Subviews) {
        cache = makeCache(subviews: subviews)
    }

    private func measure(_ width: CGFloat?, _ subviews: Subviews, _ cache: inout Cache) {
        if cache.ideal.count != subviews.count { cache = makeCache(subviews: subviews) }
        if cache.width == width && cache.large == readingLarge && cache.rects.count == subviews.count { return }
        let rects = frames(width, subviews, cache.ideal)
        cache.width = width
        cache.large = readingLarge
        cache.rects = rects
        cache.size = CGSize(width: rects.reduce(CGFloat.zero) { max($0, $1.maxX) },
                            height: rects.last?.maxY ?? 0)
    }

    private func frames(_ width: CGFloat?, _ subviews: Subviews, _ ideal: [CGFloat]) -> [CGRect] {
        let plan = ChoiceWidths(ideal: ideal, available: width, readingLarge: readingLarge)
        var items: [CGRect] = []
        var y: CGFloat = 0
        for start in stride(from: 0, to: subviews.count, by: plan.columns) {
            let end = min(start + plan.columns, subviews.count)
            var height: CGFloat = 44
            for index in start..<end {
                let size = ProposedViewSize(width: plan.cells[index], height: nil)
                height = max(height, subviews[index].sizeThatFits(size).height)
            }
            var x: CGFloat = 0
            for index in start..<end {
                let cell = plan.cells[index]
                items.append(CGRect(x: x, y: y, width: cell, height: height))
                x += cell + plan.gap
            }
            y += height + plan.gap
        }
        return items
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) -> CGSize {
        measure(proposal.width, subviews, &cache)
        return cache.size
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) {
        measure(bounds.width, subviews, &cache)
        for (i, box) in cache.rects.enumerated() {
            let point = CGPoint(x: bounds.minX + box.minX, y: bounds.minY + box.midY)
            subviews[i].place(at: point, anchor: .leading, proposal: ProposedViewSize(box.size))
        }
    }
}

struct AurynTabs: View {
    let items: [String]
    @Binding var selection: String
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.accessibilityDifferentiateWithoutColor) private var differentiate
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.accessibilityReduceTransparency) private var solidSelection
    @Namespace private var indicator

    var body: some View {
        ChoiceLayout(readingLarge: textSize.isAccessibilitySize) { buttons }
            .padding(.horizontal, 3)
            .aurynGlass(cornerRadius: textSize > .xLarge ? 16 : 22)
        .buttonStyle(.plain)
        .sensoryFeedback(.selection, trigger: selection)
        .onChange(of: items, initial: true) { _, _ in validateSelection() }
        .onChange(of: selection) { _, _ in validateSelection() }
    }

    private var active: String? { items.contains(selection) ? selection : items.first }

    private func validateSelection() {
        if let active, active != selection { selection = active }
    }

    private var buttons: some View {
        ForEach(items, id: \.self) { item in
            let chosen = active == item
            Button {
                if !chosen { selection = item }
            } label: {
                Text(item).font(.footnote.weight(chosen ? .semibold : .regular))
                    .fixedSize(horizontal: false, vertical: true)
                    .multilineTextAlignment(.center).foregroundStyle(chosen ? Paint.ink : Paint.muted)
                    .padding(.horizontal, 6).padding(.vertical, 6)
                    .frame(minWidth: 44, maxWidth: .infinity, minHeight: 44)
                    .background {
                        if chosen {
                            let shape = RoundedRectangle(cornerRadius: 17, style: .continuous)
                            let outlined = differentiate || contrast == .increased
                            let tint = solidSelection || outlined ? 0.0 : 0.12
                            let wash = LinearGradient(colors: [Color.teal.opacity(tint), Color.indigo.opacity(tint)],
                                                      startPoint: .topLeading, endPoint: .bottomTrailing)
                            shape.fill(Paint.paper)
                                .overlay(shape.fill(wash))
                                .overlay(shape.strokeBorder(outlined ? Paint.ink : Paint.hairline.opacity(0.55),
                                                           lineWidth: outlined ? 1.5 : 0.6))
                                .shadow(color: .black.opacity(0.08), radius: 2, y: 1)
                                .matchedGeometryEffect(id: "current", in: indicator)
                                .padding(.vertical, 3)
                                .allowsHitTesting(false)
                        }
                    }
                    .contentShape(Rectangle())
            }.accessibilityAddTraits(chosen ? .isSelected : [])
        }
        .animation(reduced ? nil : .easeOut(duration: 0.15), value: selection)
    }
}

// Keep short segmented choices when they fit. A compact column, split view
// or larger system font gets the same selection as a full-size menu.
private struct AdaptiveChoice: ViewModifier {
    let minimum: CGFloat
    @Environment(\.dynamicTypeSize) private var type
    @ScaledMetric(relativeTo: .subheadline) private var scale: CGFloat = 1
    func body(content: Content) -> some View {
        if type >= .xxLarge { menu(content) }
        else {
            ViewThatFits(in: .horizontal) {
                content.pickerStyle(.segmented).frame(minWidth: minimum * scale, minHeight: 44)
                menu(content)
            }
        }
    }
    private func menu(_ content: Content) -> some View {
        content.pickerStyle(.menu).tint(Paint.violet)
            .padding(.horizontal, 6).frame(maxWidth: .infinity, minHeight: 44)
            .background(Paint.soft, in: RoundedRectangle(cornerRadius: 15, style: .continuous))
    }
}

extension View {
    func aurynChoice(minimum: CGFloat = 242) -> some View {
        modifier(AdaptiveChoice(minimum: minimum))
    }
}

struct AurynDisclosure: DisclosureGroupStyle {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    func makeBody(configuration: DisclosureGroupStyleConfiguration) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Button {
                // Never interpolate the height of a full report or its nested
                // tables. Animate the indicator independently of the data.
                withTransaction(Transaction(animation: nil)) { configuration.isExpanded.toggle() }
            } label: {
                HStack(spacing: 8) {
                    configuration.label.font(.subheadline)
                        .foregroundStyle(Paint.ink).multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.down").font(.caption.weight(.semibold))
                        .foregroundStyle(configuration.isExpanded ? Paint.violet : Paint.muted)
                        .frame(width: 24, height: 24)
                        .rotationEffect(.degrees(configuration.isExpanded ? 180 : 0))
                        .animation(reduceMotion ? nil : .easeOut(duration: 0.15), value: configuration.isExpanded)
                        .accessibilityHidden(true)
                }.frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
            }.buttonStyle(.plain)
                .accessibilityValue(configuration.isExpanded ? "Expanded" : "Collapsed")
            if configuration.isExpanded {
                VStack(alignment: .leading, spacing: 8) { configuration.content }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 4).padding(.bottom, 10)
                    .transition(.opacity)
            }
        }
    }
}

// The same three inks carry through the account, portfolio and research
// summaries. Paint only the background so the digits never fade with it.
struct PrismField: View {
    let radius: CGFloat
    var joined = false
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.accessibilityReduceTransparency) private var opaque

    private static let tint = LinearGradient(colors: [
        Paint.adaptive(0xECE7FF, 0x302B60),
        Paint.adaptive(0xE1EDFF, 0x192942),
        Paint.adaptive(0xCEF4F0, 0x123C46)
    ], startPoint: .leading, endPoint: .trailing)

    // Let the base of a header meet the parent surface at its exact paper
    // color. Static shape fills avoid masks, blur and a second card outline.
    private static let fade = LinearGradient(
        colors: [Paint.paper.opacity(0), Paint.paper],
        startPoint: UnitPoint(x: 0.5, y: 0.22), endPoint: .bottom)

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        ZStack {
            if opaque || contrast == .increased {
                shape.fill(Paint.paper)
                if !joined { shape.strokeBorder(Paint.hairline, lineWidth: 1) }
            } else {
                shape.fill(Self.tint)
                if joined { shape.fill(Self.fade) }
            }
        }.allowsHitTesting(false).accessibilityHidden(true)
    }
}

struct PrismPanel<Content: View>: View {
    var inset: CGFloat = 16
    var gap: CGFloat = 10
    var joinedRadius: CGFloat? = nil
    @ViewBuilder let content: () -> Content
    var body: some View {
        VStack(alignment: .leading, spacing: gap) { content() }
            .frame(maxWidth: .infinity, alignment: .leading).padding(inset)
            .foregroundStyle(Paint.ink)
            .background { PrismField(radius: joinedRadius ?? 22, joined: joinedRadius != nil) }
    }
}

// One lead reading sits above the evidence, with a single outer silhouette.
// Keeping the tint out of the detail area preserves the contrast of the data.
struct ResearchPanel<Lead: View, Details: View>: View {
    var inset: CGFloat = 14
    var gap: CGFloat = 9
    @ViewBuilder let lead: () -> Lead
    @ViewBuilder let details: () -> Details

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            AurynLead { lead() }
            VStack(alignment: .leading, spacing: gap) { details() }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(inset)
        }
        .aurynSurface(cornerRadius: 21)
    }
}

// Keep both text and symbol in their final layout while a short request
// resolves. There is one delay per indication, including in a recycled row.
private struct ActivityDelay<Content: View>: View {
    let immediate: Bool
    @ViewBuilder let content: (Bool) -> Content
    @State private var visible = false
    @Environment(\.accessibilityReduceMotion) private var reduced

    var body: some View {
        content(immediate || visible)
            .opacity(immediate || visible ? 1 : 0)
            .accessibilityHidden(!immediate && !visible)
            .task(id: immediate) {
                guard !immediate else { return }
                do { try await Task.sleep(for: .milliseconds(160)) } catch { return }
                guard !Task.isCancelled else { return }
                withAnimation(reduced ? nil : .easeOut(duration: 0.10)) { visible = true }
            }
            .onDisappear { visible = false }
    }
}

// The three facets stay within a fixed square. Animate only this small
// subtree so a long request doesn't restart layout or shift the button text.
private struct ActivityFacets: View {
    let white: Bool
    let visible: Bool
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.scenePhase) private var phase
    @State private var pulse = false

    private func facet(_ color: Color, delay: Double) -> some View {
        let tone = white ? Color.white : color
        let low = contrast == .increased ? 0.82 : 0.56
        return RoundedRectangle(cornerRadius: 2.2, style: .continuous)
            .fill(tone).frame(width: 8, height: 8)
            .rotationEffect(.degrees(45))
            .scaleEffect(pulse ? 0.81 : 1)
            .opacity(pulse ? low : 1)
            .animation(pulse ? .easeInOut(duration: 0.58).repeatForever(autoreverses: true).delay(delay) : nil, value: pulse)
    }

    var body: some View {
        let running = visible && !reduced && phase == .active
        ZStack {
            facet(Paint.violet, delay: 0).offset(x: -5)
            facet(Paint.green, delay: 0.13).offset(x: 4, y: -5)
            facet(Paint.amber, delay: 0.26).offset(x: 4, y: 5)
        }
        .frame(width: 22, height: 22)
        .onChange(of: running, initial: true) { _, active in pulse = active }
        .onDisappear { pulse = false }
        .allowsHitTesting(false)
    }
}

struct ActivityMark: View {
    var white = false
    var immediate = false

    var body: some View {
        ActivityDelay(immediate: immediate) { visible in
            ActivityFacets(white: white, visible: visible)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Loading")
        }
    }
}

struct WaitingLine: View {
    private let message: String
    private let white: Bool
    private let immediate: Bool
    @Environment(\.dynamicTypeSize) private var size

    init(_ message: String, white: Bool = false, immediate: Bool = false) {
        self.message = message
        self.white = white
        self.immediate = immediate
    }

    var body: some View {
        let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout(spacing: 10))
        return ActivityDelay(immediate: immediate) { visible in
            layout {
                ActivityFacets(white: white, visible: visible)
                Text(verbatim: message)
                    .font(white ? .body.weight(.medium) : .subheadline)
                    .foregroundStyle(white ? Color.white : Paint.muted)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, minHeight: white ? 24 : 44, alignment: .center)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: message))
        }
    }
}

// Pair each screen with its own daylight and evening palette.
enum LeadTone {
    case today, portfolio, research, welcome
    var colors: [Color] {
        switch self {
        case .today:
            return [Paint.adaptive(0xFFFFFF, 0x121A2A), Paint.adaptive(0xF3FAFC, 0x142632), Paint.adaptive(0xD2F5EF, 0x123A40)]
        case .welcome:
            return [Paint.adaptive(0xFFFBF5, 0x231D29), Paint.adaptive(0xFFF1E5, 0x382132), Paint.adaptive(0xFFDBCB, 0x562F3B)]
        case .portfolio:
            return [Paint.adaptive(0xFFFFFF, 0x151C30), Paint.adaptive(0xF4F6FF, 0x202943), Paint.adaptive(0xDFE6FF, 0x2C375D)]
        case .research:
            return [Paint.adaptive(0xFDFCFF, 0x211F34), Paint.adaptive(0xF0ECFF, 0x2C2846), Paint.adaptive(0xE0DAFF, 0x403467)]
        }
    }
    var accent: Color {
        switch self {
        case .today: return Paint.adaptive(0x235BB7, 0x82C6FF)
        case .welcome: return Paint.coral
        case .portfolio: return Paint.violet
        case .research: return Paint.violet
        }
    }
}

private struct LeadArtwork: View {
    let tone: LeadTone
    var body: some View {
        Canvas { context, size in
            let w = size.width, h = size.height
            let radius = min(w * 0.16, h * 0.36)
            if tone == .today || tone == .portfolio {
                // Geometric brand facets stay at the trailing edge, away from the amount.
                for index in 0..<3 {
                    let side = radius * (0.86 + CGFloat(index) * 0.46)
                    let x = w - radius * 0.42, y = radius * 0.4
                    var facet = Path()
                    facet.move(to: CGPoint(x:x-side,y:y))
                    facet.addLine(to: CGPoint(x:x,y:y+side))
                    facet.addLine(to: CGPoint(x:x+side,y:y))
                    facet.addLine(to: CGPoint(x:x,y:y-side))
                    facet.closeSubpath()
                    context.stroke(facet, with:.color(tone.accent.opacity(0.10)), lineWidth:1.5)
                }
                return
            }
            if tone == .welcome {
                let sun = CGRect(x: w - 2.1 * radius, y: -0.38 * radius, width: radius * 2, height: radius * 2)
                context.fill(Path(ellipseIn: sun), with: .color(tone.accent.opacity(0.08)))
            }
            for index in 0..<12 {
                let offset = CGFloat(index) * 6
                var path = Path()
                switch tone {
                case .today, .welcome:
                    path.move(to: CGPoint(x: w * 0.54, y: h * 0.58 + offset))
                    path.addCurve(to: CGPoint(x: w, y: h * 0.20 + offset), control1: CGPoint(x: w * 0.74, y: -h * 0.25 + offset), control2: CGPoint(x: w * 0.82, y: h * 0.7 + offset))
                case .portfolio:
                    path.move(to: CGPoint(x: w * 0.47, y: h + offset))
                    path.addCurve(to: CGPoint(x: w + 8, y: -h * 0.33 + offset), control1: CGPoint(x: w * 0.54, y: h * 0.38 + offset), control2: CGPoint(x: w * 0.94, y: h * 0.87 + offset))
                case .research:
                    let d = radius + offset * 2
                    path.addRoundedRect(in: CGRect(x: w - d * 0.77, y: -d * 0.38, width: d, height: d), cornerSize: CGSize(width: 12, height: 12))
                }
                context.stroke(path, with: .color(tone.accent.opacity(0.11)), lineWidth: 0.8)
            }
        }
        .mask(LinearGradient(colors: [.clear, .white], startPoint: .center, endPoint: .trailing))
        .allowsHitTesting(false).accessibilityHidden(true)
    }
}

struct AurynLead<Content: View>: View {
    var tone: LeadTone = .research
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.accessibilityReduceTransparency) private var solid
    @ViewBuilder let content: () -> Content

    var body: some View {
        VStack(alignment: .leading, spacing: 10) { content() }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(18)
            .foregroundStyle(Paint.ink)
            .background {
                if !solid && contrast == .standard {
                    LinearGradient(colors: tone.colors, startPoint: .leading, endPoint: .topTrailing)
                    LeadArtwork(tone: tone)
                } else { Paint.paper }
            }
            .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 22, style: .continuous)
                    .strokeBorder(tone.accent.opacity(0.16), lineWidth: 1).allowsHitTesting(false)
            }
    }
}

