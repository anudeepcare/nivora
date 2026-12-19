import SwiftUI
import Charts

// Transform only report text at display time. Identifiers, model inputs, public
// source links and saved documents retain their original values.
enum ResearchCopy {
    private static let hidden: Set<String> = [
        "commercialdisplay", "commercialdisplaystatus", "entitlement", "entitlements",
        "licensestatus", "licensereview", "licenserequired", "commercialuse", "license",
        "provider", "providername", "marketprovider", "researchprovider", "vendor",
        "requestid", "traceid", "cachekey", "apikey", "debug", "diagnostics", "raw",
        "ispreview", "samplecompany", "dataset", "httpstatus", "access_token", "accesstoken"
    ]
    private static let service = #"(?i)(?:senti[ ._-]*sense|eod[ ._-]*hd)"#
    private static let review = #"(?i)licen[sc]e[ _-]*review[ _-]*(?:required|needed)"#
    static func containsService(_ text: String) -> Bool {
        text.range(of: service, options: .regularExpression) != nil
    }
    static func prose(_ text: String) -> String {
        let key = text.lowercased()
        guard key.contains("senti") || key.contains("eod") || key.contains("licen") else { return text }
        if text.contains("://") && containsService(text) { return "Market data reference" }
        return text.replacingOccurrences(of: service, with: "Market data", options: .regularExpression)
            .replacingOccurrences(of: review, with: "Coverage unavailable", options: .regularExpression)
    }
    static func show(_ key: String, in row: Datum) -> Bool {
        let k = key.lowercased().filter { $0.isLetter || $0.isNumber }
        guard !hidden.contains(k), !row[key].missing else { return false }
        if !row["commercialDisplay"].missing && ["source","status","retrievedat","totalcount"].contains(k) { return false }
        if let s = row[key].string {
            if s.isEmpty || s.range(of: review, options:.regularExpression) != nil { return false }
            if (["source","feed","datasource","poweredby","attribution"].contains(k) || s.contains("://")) && containsService(s) { return false }
        }
        return true
    }
    static func preview(_ row: Datum) -> Bool {
        row["isPreview"].raw as? Bool == true || row["status"].string == "preview"
    }
    static func unavailable(_ row: Datum) -> String? {
        guard !row["commercialDisplay"].missing || !row["dataset"].missing || !row["isPreview"].missing else { return nil }
        switch row["status"].string ?? "" {
        case "available", "preview", "":
            if preview(row) && row["data"].missing { return "No preview records for this company." }
            return nil
        case "restricted", "unauthorized": return "This report isn’t available for this account."
        case "rate-limited": return "Too many requests. Try again shortly."
        case "no-coverage": return "No records for this company and period."
        case "subject-mismatch": return "The records are for another company and have been left out."
        default: return "This report couldn’t be loaded. Try again later."
        }
    }
    static func basis(_ source: String?) -> String? {
        let text = source?.lowercased() ?? ""
        if text.contains("delayed") && text.contains("indicative") { return "Delayed · Indicative" }
        if text.contains("delayed") { return "Delayed" }
        if text.contains("indicative") { return "Indicative" }
        if text.contains("streaming") { return "Streaming · Venue trades" }
        if text.contains("end of day") || text.contains("end-of-day") { return "Closing price" }
        if text.contains("sample") || text.contains("fictional") { return "Sample data" }
        return nil
    }
}

func human(_ name: String) -> String {
    if name.lowercased() == "sentisense" { return "Composite score" }
    let captions = ["ttm":"Trailing 12 months", "roe":"Return on equity", "roi":"Return on investment",
                    "wma200Week":"200-week weighted average", "marketCap":"Market capitalization", "rsi":"RSI",
                    "eps":"Earnings per share", "obv":"On-balance volume", "fcf":"Free cash flow", "cci":"CCI",
                    "mfi":"Money flow index", "adx":"ADX", "atr":"Average true range", "atrPct":"ATR (%)",
                    "macd":"MACD", "pct":"Percent", "sbc":"Stock compensation", "asOf":"As of"]
    if let label = captions[name] { return label }
    let words = name.replacingOccurrences(of: "([a-z])([A-Z0-9])", with: "$1 $2", options: .regularExpression)
        .replacingOccurrences(of: "_", with: " ").replacingOccurrences(of: "-", with: " ")
    return ResearchCopy.prose(words.prefix(1).uppercased() + words.dropFirst())
}

func figure(_ value: Double?, _ unit: String = "", _ currency: String = "USD") -> String {
    guard let n = value, n.isFinite else { return "—" }
    let cash = unit == "money" || unit == "perShare"
    if abs(n) >= 1_000_000 {
        let divisor = abs(n) >= 1e12 ? 1e12 : abs(n) >= 1e9 ? 1e9 : 1e6
        let suffix = divisor == 1e12 ? "T" : (divisor == 1e9 ? "B" : "M")
        return (cash ? money(n/divisor, currency) : number(n/divisor)) + suffix
    }
    if cash { return money(n, currency, detail: abs(n) < 1) }
    let suffix = ["percent", "%"].contains(unit) ? "%" : (["ratio","×"].contains(unit) ? "×" : "")
    return number(n, digits: abs(n) < 0.01 ? 5 : 2) + suffix
}

struct DetailTree: View {
    let value: Datum
    @State private var shown = 15
    @State private var search = ""
    private var entries: [(String, Datum)] {
        if value.raw is [Any] {
            return value.list.enumerated().map { index, row in
                let label = ["label","name","title","symbol","date","time","month","end","period","expiry","metric","heading","event","category","version"]
                    .compactMap { row[$0].string }.first ?? "Item \(index+1)"
                let stamp = ["date","time","month","end","asOf"].compactMap { row[$0].string }.first
                let description = stamp.map { $0 == label ? label : label + " · " + String($0.prefix(10)) } ?? label
                return (ResearchCopy.prose(description), row)
            }
        }
        return value.keys.filter { ResearchCopy.show($0, in:value) }.map { (human($0),value[$0]) }
    }
    var body: some View {
        let all = ResearchCopy.unavailable(value) == nil ? entries : []
        let filtered = search.isEmpty ? all : all.filter { ($0.0 + " " + ($0.1.string ?? "")).localizedCaseInsensitiveContains(search) }
        VStack(alignment: .leading, spacing: 10) {
            if ResearchCopy.preview(value) && ResearchCopy.unavailable(value) == nil { Caption("Preview · Partial coverage") }
            if all.count > 15 { SearchField(term: $search, prompt: "Filter \(all.count) items") }
            if let reason = ResearchCopy.unavailable(value) { Caption(reason) }
            else if !value.isGroup { Text(verbatim: ResearchCopy.prose(value.text)).textSelection(.enabled) }
            else if filtered.isEmpty { Caption(search.isEmpty ? "No records in this response." : "No matching items.") }
            ForEach(0..<min(shown, filtered.count), id: \.self) { index in
                let entry = filtered[index]
                if index > 0 { Divider() }
                if entry.1.isGroup {
                    Branch(title: entry.0, value: entry.1).id(search + String(index) + entry.0)
                } else if let s = entry.1.string, s.count > 38 || s.contains("://") {
                    VStack(alignment: .leading, spacing: 5) {
                        if !(value.raw is [Any]) { Caption(entry.0) }
                        Text(verbatim: ResearchCopy.prose(s)).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
                    }
                } else if value.raw is [Any] { Text(verbatim: ResearchCopy.prose(entry.1.text)).textSelection(.enabled) }
                else {
                    let s = ResearchCopy.prose(entry.1.text)
                    ValueLine(entry.0, s.contains("T") && parseStamp(s) != nil ? stampText(s) : s)
                }
            }
            if shown < filtered.count {
                Button("Show next \(min(25, filtered.count-shown))") { shown += 25 }.frame(minHeight: 44)
            }
        }.font(.subheadline).frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct Branch: View {
    let title: String
    let value: Datum
    @State private var open = false
    var body: some View {
        if !value.missing && !value.isGroup { ValueLine(title,ResearchCopy.prose(value.text)) }
        else if !value.missing {
            DisclosureGroup(isExpanded: $open) {
                if open { AnyView(DetailTree(value: value).padding(.vertical, 9).padding(.leading, 7)) }
            } label: {
                HStack {
                    Text(verbatim: ResearchCopy.prose(title)).font(.subheadline.weight(.medium))
                    Spacer()
                    if let a = value.raw as? [Any] { Caption(String(a.count)) }
                    else if let reading = value["value"].numeric ?? value["close"].numeric ?? value["price"].numeric {
                        Text(figure(reading, value["unit"].string ?? "", value["currency"].string ?? "USD"))
                            .foregroundStyle(.primary).font(.subheadline.monospacedDigit())
                    }
                }.frame(minHeight: 40)
            }
        }
    }
}

struct ResourceView: View {
    @EnvironmentObject private var store: Store
    let path: String
    var query: [String:String] = [:]
    @State private var response: Datum?
    @State private var error: String?
    @State private var attempt = 0
    @State private var displayedKey = ""
    private var requestKey: String {
        path + query.keys.sorted().map { "|" + $0 + "=" + (query[$0] ?? "") }.joined()
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if displayedKey == requestKey, let response { ResourceSummary(path: path,query: query,value: response).id(requestKey) }
            if displayedKey == requestKey, let error { RetryLine(message: error) { attempt += 1 } }
            else if displayedKey != requestKey || response == nil { ProgressView("Retrieving records") }
        }.task(id: requestKey + "#" + String(attempt)) {
            if displayedKey != requestKey { response = nil; error = nil; displayedKey = requestKey }
            guard store.snapshot?.marketEnabled == true || path.hasPrefix("owner/") || path == "billing" else {
                error = "This data source needs a connected account."
                return
            }
            error = nil
            do {
                let result = try await store.readReport(path, query, refresh:attempt > 0)
                try Task.checkCancellation()
                response = result
            } catch { if !Task.isCancelled { self.error = failureText(error) } }
        }
    }
}

struct SourceLane: View {
    let title: String
    let path: String
    var query: [String:String] = [:]
    @State private var open = false
    var body: some View {
        DisclosureGroup(isExpanded: $open) {
            if open { ResourceView(path: path, query: query).padding(.vertical, 8) }
        } label: {
            HStack(spacing: 10) {
                Glyph(name: icon, color: query["kind"] == "latest" ? Paint.amber : path == "us-macro" ? Paint.green : Paint.violet)
                Text(title).font(.subheadline.weight(.medium)).foregroundStyle(.primary)
            }.frame(minHeight: 48)
        }.tint(Color.primary)
    }
    private var icon: String {
        switch path {
        case "daily-radar": return "scope"
        case "us-macro": return "building.columns"
        case "market-insights": return query["kind"] == "latest" ? "newspaper" : "lightbulb"
        case "pace-scan": return "metronome"
        default: return "doc.text"
        }
    }
}

struct StudyPoint: Identifiable {
    let date: String
    let value: Double
    var id: String { date }
}

struct Spark: View {
    let series: [StudyPoint]
    var color = Paint.violet
    var height: CGFloat = 54
    var body: some View {
        let low = series.map(\.value).min() ?? 0
        let high = series.map(\.value).max() ?? 1
        let pad = max((high-low)*0.1, abs(high)*0.0001, 0.00001)
        Chart(series.indices, id: \.self) { i in
            AreaMark(x: .value("Observation", i), yStart: .value("Floor", low-pad), yEnd: .value("Value", series[i].value))
                .foregroundStyle(LinearGradient(colors: [color.opacity(0.24), color.opacity(0)], startPoint: .top, endPoint: .bottom))
            LineMark(x: .value("Observation", i), y: .value("Value", series[i].value))
                .lineStyle(StrokeStyle(lineWidth: 2, lineJoin: .round)).foregroundStyle(color)
            if i == series.count-1 {
                PointMark(x: .value("Observation", i), y: .value("Value", series[i].value)).foregroundStyle(color).symbolSize(26)
            }
        }.chartYScale(domain: (low-pad)...(high+pad)).chartXAxis(.hidden).chartYAxis(.hidden)
            .frame(height: height).accessibilityHidden(true)
    }
}

struct Measure: Identifiable {
    let label: String
    let unit: String
    let currency: String
    let help: String
    let series: [StudyPoint]
    var id: String { label }
}

struct MeasureGrid: View {
    let metrics: [Measure]
    @State private var focus: Measure?
    @Environment(\.dynamicTypeSize) private var type
    var body: some View {
        if metrics.isEmpty { Caption("No observations available for this selection.") }
        LazyVGrid(columns: [GridItem(.adaptive(minimum: type.isAccessibilitySize ? 280 : 152, maximum: 360), spacing: 10, alignment: .top)], alignment: .leading, spacing: 10) {
            ForEach(metrics) { m in
                Button { focus = m } label: {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(m.label).font(.subheadline.weight(.medium)).lineLimit(2, reservesSpace: true).multilineTextAlignment(.leading)
                        Text(figure(m.series.last?.value, m.unit, m.currency))
                            .font(.system(.title3, design: .rounded, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.65).monospacedDigit()
                        if m.series.count > 1 {
                            Spark(series: m.series, color: m.unit == "money" ? Paint.green : Paint.violet)
                        }
                        Text(stampText(m.series.last?.date)).font(.caption).foregroundStyle(.secondary)
                    }.frame(maxWidth: .infinity, alignment: .leading).padding(12)
                        .background((m.unit == "money" ? Paint.green : Paint.violet).opacity(0.045), in: RoundedRectangle(cornerRadius: 16))
                        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Paint.hairline))
                }.buttonStyle(.plain).accessibilityHint("See definition and observations")
            }
        }
        .sheet(item: $focus) { m in
            NavigationStack {
                ContentPage {
                    Text(m.label).font(.title2.bold())
                    Caption(m.help)
                    if m.series.count > 1 { MeasureExplorer(metric: m) }
                    ForEach(Array(m.series.indices.reversed()), id: \.self) { i in
                        let p = m.series[i]
                        ValueLine(p.date, figure(p.value, m.unit, m.currency))
                        if abs(p.value) >= 1_000_000 { Caption(number(p.value) + (m.unit == "money" ? " " + m.currency : "")) }
                        Divider()
                    }
                }.toolbar { CloseButton() }
            }.presentationDetents([.medium, .large])
        }
    }
}

private struct MeasureExplorer: View {
    let metric: Measure
    @State private var cursor: Int?
    var body: some View {
        let values = metric.series
        let index = max(0,min(cursor ?? (values.count-1), values.count-1))
        let point = values[index]
        AuroraPanel(tint: Paint.green) {
            ValueLine(point.date, figure(point.value, metric.unit, metric.currency))
            Chart {
                ForEach(values.indices, id: \.self) { i in
                    LineMark(x: .value("Period",i), y: .value(metric.label,values[i].value))
                        .foregroundStyle(Paint.green)
                }
                RuleMark(x: .value("Observation",index)).foregroundStyle(Color.secondary.opacity(0.4))
                PointMark(x: .value("Observation",index),y: .value(metric.label,point.value))
                    .foregroundStyle(Paint.green).symbolSize(40)
            }.chartYScale(domain: .automatic(includesZero: false)).chartXAxis(.hidden)
                .chartXSelection(value: $cursor).frame(height: 156)
            HStack { Caption(values[0].date); Spacer(); Caption(values[values.count-1].date) }
        }
    }
}


struct ReportItem: Identifiable {
    let title: String
    let path: String
    let query: [String:String]
    var id: String { title }
    init(_ title:String,_ path:String,_ query:[String:String] = [:]) {
        self.title = title
        self.path = path
        self.query = query
    }
}

// Only the selected report mounts a loader. Switching never launches a whole catalog.
struct ReportSwitch: View {
    @EnvironmentObject private var store: Store
    let heading: String
    let items: [ReportItem]
    @State private var selected = ""
    private var current: ReportItem? {
        if let row = items.first(where: { $0.title == selected }) { return row }
        return store.snapshot?.automaticReports == true ? items.first : nil
    }
    var body: some View {
        let row = current
        VStack(alignment:.leading, spacing:9) {
            if items.count > 1 || row != nil { SectionTitle(heading) }
            if items.count > 1 || row == nil {
                ScrollView(.horizontal) {
                    HStack(spacing:7) {
                        ForEach(items) { item in
                            let picked = item.id == row?.id
                            Button { selected = item.title } label: {
                                Text(items.count == 1 ? heading : item.title)
                                    .font(.subheadline.weight(.semibold)).fixedSize()
                                    .padding(.horizontal,13).frame(minHeight:44)
                                    .foregroundStyle(picked ? Color.white : Color.primary)
                                    .background(picked ? Paint.violet : Paint.soft,in:Capsule())
                            }.buttonStyle(.plain).accessibilityAddTraits(picked ? .isSelected : [])
                        }
                    }.scrollTargetLayout()
                }.scrollTargetBehavior(.viewAligned).scrollIndicators(.hidden)
            }
            if let row { ResourceView(path:row.path,query:row.query).id(row.id) }
            else { Caption("Select a report to use your research allowance.") }
        }.sensoryFeedback(.selection,trigger:selected)
    }
}
