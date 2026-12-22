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
        "ispreview", "samplecompany", "dataset", "httpstatus", "accesstoken",
        "cachehit", "cachestatus", "cachehash", "payloadhash", "payloadversion", "schemaversion",
        "debuginfo", "rawresponse", "responseheaders", "requestheaders", "etag", "nextcursor", "renderkey"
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
    // The short scan response has an action but no supporting financials.
    // Keep the warning. Only a full decision can explain which test fired.
    static func guidance(_ text: String) -> String {
        let clean = prose(text)
        switch clean.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "reduce": return "Risk review"
        case "sell": return "Acute funding risk"
        case "avoid": return "Entry paused"
        default: break
        }
        if clean.hasPrefix("Losing money and burning cash;") {
            return "Operating margin and free cash flow are both negative."
        }
        if clean.hasPrefix("The AURYN View is Reduce.") || clean.hasPrefix("The AURYN View is Avoid.") {
            return "The business review pauses contributions regardless of the price zone."
        }
        if clean.hasPrefix("The AURYN View is Sell.") {
            return "Acute funding risk blocks contributions regardless of the price zone."
        }
        return clean
    }

    // Restrict presentation changes to model records. Publisher copy, analyst
    // opinions, transactions and the original export data are never rewritten.
    static func modelField(_ field: String, in row: Datum) -> Datum {
        let value = row[field]
        guard let text = value.string else { return value }
        let signal = !row["view"].missing || !row["actionLabel"].missing || !row["pace"].missing
        if (signal && ["action", "actionLabel", "assessment", "headline", "reason", "detail"].contains(field))
            || (["entry", "holding"].contains(field) && !row["entry"].missing && !row["holding"].missing) {
            return Datum(guidance(text))
        }
        return value
    }
    static func show(_ key: String, in row: Datum) -> Bool {
        let k = key.lowercased().filter { $0.isLetter || $0.isNumber }
        guard !hidden.contains(k), !row[key].missing else { return false }
        if !row["commercialDisplay"].missing && ["source","status","retrievedat","totalcount"].contains(k) { return false }
        if let s = row[key].string {
            if k == "action", s == row["actionLabel"].string { return false }
            if ["name", "title"].contains(k), s == row["label"].string { return false }
            if k == "sourceurl", row["sourceUrls"].list.contains(where: { $0.string == s }) { return false }
            if s.isEmpty || s.range(of: review, options:.regularExpression) != nil { return false }
            if (["source","feed","datasource","poweredby","attribution"].contains(k) || s.contains("://")) && containsService(s) { return false }
        }
        return hasContent(row[key])
    }
    // Retain zero, false and coverage explanations. Empty collections and
    // vendor-only metadata shouldn't create a disclosure of their own.
    static func hasContent(_ value: Datum) -> Bool {
        if value.missing { return false }
        if let text = value.string {
            let clean = text.trimmingCharacters(in: .whitespacesAndNewlines)
            if clean.hasPrefix("https://") || clean.hasPrefix("http://") {
                return PublisherLink(clean, allowHTTP: true) != nil
            }
            if clean.count > 9 { return true }
            return !["", "—", "–", "-", "n/a", "null", "undefined"].contains(clean.lowercased())
        }
        if let list = value.raw as? [Any] { return list.contains { hasContent(Datum($0)) } }
        if value.isGroup { return unavailable(value) != nil || value.keys.contains { show($0, in: value) } }
        return true
    }
    static func preview(_ row: Datum) -> Bool {
        row["isPreview"].raw as? Bool == true || row["status"].string == "preview"
    }
    static func unavailable(_ row: Datum) -> String? {
        guard !row["commercialDisplay"].missing || !row["dataset"].missing || !row["isPreview"].missing else { return nil }
        switch row["status"].string ?? "" {
        case "available", "preview", "":
            if preview(row) && row["data"].missing && row["clusters"].list.isEmpty && row["moves"].list.isEmpty {
                return "No preview records for this company."
            }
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

// Price timing and business risk are independent. Never infer a funding
// emergency from capex, or an exemption from a company name or ticker.
struct StudyReview {
    let title: String?
    let detail: String?

    init(_ decision: Datum) {
        let reason = decision["explanation"]
        let code = reason["code"].string
        let numbers = decision["brief"]["businessNumbers"]
        let candidate = decision["growthCandidate"].raw as? Bool == true
        let growth = numbers["revenueGrowth"].numeric
        let funding = decision["fundingAssessment"]
        let action = decision["action"].string ?? decision["actionLabel"].string
        let fallback = reason["detail"].string ?? decision["context"]["why"].string
        if code == "financials" || code == "price" {
            title = nil
            detail = nil
        } else if code == "insolvency" || action == "Sell" {
            title = "Acute funding risk"
            detail = fallback ?? "Review cash runway, debt and equity. Contributions are paused."
        } else if code == "funding" || funding["distress"].raw as? Bool == true {
            title = "Funding risk"
            detail = fallback ?? "Operating cash burn and available funding need review."
        } else if code == "deterioration" {
            title = "Business deterioration"
            detail = fallback ?? "Review the decline in revenue, operating profit and free cash flow."
        } else if code == "record" || code == "growthReview" {
            let burn = funding["operatingBurn"].raw as? Bool == true
            let cash = burn ? "Operations used cash and free cash flow was negative."
                            : "Operating margin and free cash flow were negative."
            if candidate, let growth, growth >= 20 - 1e-10 {
                title = "Growth and funding review"
                detail = "Revenue grew \(number(growth, digits: 1))%. \(cash) Check cash runway and dilution."
            } else {
                title = "Margin and cash flow review"
                detail = "\(cash) Look for a positive margin or free cash flow."
            }
        } else if code == "business", candidate, let growth, growth >= 20 - 1e-10 {
            title = "Growth under review"
            detail = "Revenue grew \(number(growth, digits: 1))%. Check margin progress, available funding and dilution."
        } else if action == "Reduce" || action == "Avoid" {
            title = "Business risk review"
            detail = fallback ?? "Contributions are paused while the business case is under review."
        } else {
            title = nil
            detail = nil
        }
    }
}

private let measureCaptions: [String: String] = ["ttm":"Trailing 12 months", "roe":"Return on equity", "roi":"Return on investment",
                    "wma200Week":"200-week weighted average", "marketCap":"Market capitalization", "rsi":"RSI",
                    "eps":"Earnings per share", "obv":"On-balance volume", "fcf":"Free cash flow", "cci":"CCI",
                    "mfi":"Money flow index", "adx":"ADX", "atr":"Average true range", "atrPct":"ATR (%)",
                    "macd":"MACD", "pct":"Percent", "sbc":"Stock compensation", "asOf":"As of",
                    "url":"Source", "sourceUrl":"Source", "sourceUrls":"Sources", "ocf":"Operating cash flow",
                    "capex":"Capital spending", "ma50":"50-session average", "ma200":"200-session average",
                    "fcfMargin":"Free cash flow margin", "revenueCagr":"Annualized revenue growth",
                    "epsBasic":"Basic EPS", "epsDiluted":"Diluted EPS", "actualEps":"Actual EPS",
                    "estimateEps":"Estimated EPS", "estimateLow":"Low EPS estimate", "estimateHigh":"High EPS estimate",
                    "estimateMean":"Mean EPS estimate", "surprisePct":"Surprise (%)", "surprise":"Surprise (%)",
                    "valueUsd":"Value (USD)", "pctOfClassOutstanding":"Share of class (%)",
                    "sharesChangePct":"Change in shares (%)", "weightPct":"Weight (%)", "movePct":"Move (%)",
                    "shortVolumeRatio":"Short volume (%)", "institutionalOwnershipPct":"Institutional ownership (%)",
                    "securityBasis":"Security basis", "periodMonths":"Period length (months)", "ceo":"CEO"]

func human(_ name: String) -> String {
    if name.lowercased() == "sentisense" { return "Composite score" }
    if name.count == 10 && name.first?.isNumber == true && parseStamp(name) != nil { return stampText(name) }
    if let label = measureCaptions[name] { return label }
    let words = name.replacingOccurrences(of: "([a-z])([A-Z0-9])", with: "$1 $2", options: .regularExpression)
        .replacingOccurrences(of: "_", with: " ").replacingOccurrences(of: "-", with: " ")
    return ResearchCopy.prose(words.prefix(1).uppercased() + words.dropFirst())
}

func figure(_ value: Double?, _ unit: String = "", _ currency: String = "USD") -> String {
    guard let n = value, n.isFinite else { return "—" }
    let cash = unit == "money" || unit == "perShare"
    let suffix = ["percent", "%"].contains(unit) ? "%" : (["ratio","×"].contains(unit) ? "×" : "")
    if abs(n) >= 1_000_000 {
        let divisor = abs(n) >= 1e12 ? 1e12 : abs(n) >= 1e9 ? 1e9 : 1e6
        let scale = divisor == 1e12 ? "T" : (divisor == 1e9 ? "B" : "M")
        if cash {
            let short = money(n / divisor, currency)
            if let end = short.lastIndex(where: { $0.isNumber }) {
                return String(short[...end]) + scale + String(short[short.index(after: end)...])
            }
        }
        return number(n / divisor) + scale + suffix
    }
    if cash { return money(n, currency, detail: abs(n) < 1) }
    if n != 0 && abs(n) < 0.00001 {
        return n.formatted(.number.notation(.scientific).precision(.significantDigits(1...3))) + suffix
    }
    return number(n, digits: abs(n) < 0.01 ? 5 : 2) + suffix
}

// Long report collections are often hundreds of rows deep. On initial
// expansion only project the first page and look ahead one actual record.
// The original offsets are preserved through filtering and pagination.
private struct ReportPage: Sendable {
    struct Entry: Identifiable, Sendable {
        let id: Int
        let title: String
        let value: Datum
        let headingOnly: Bool
    }
    private static let labels = ["label","name","title","segment","segmentName","insiderName",
        "representative","politician","politicianName","member","institution","filerName","firm",
        "periodLabel","metric","heading","event","category","version","form","type","symbol","ticker"]
    private static let stamps = ["date","time","month","end","asOf","period","expiry","transactionDate",
        "disclosureDate","filed","reportDate","periodEndDate","fiscalPeriodEnd","filingDate","settlementDate","snapshotDate"]

    let entries: [Entry]
    let more: Bool

    init(_ rows: [Any], limit: Int, term: String = "", offset: Int = 0) {
        var skipped = 0
        var links = Set<String>()
        var visible = [Entry]()
        for (index, raw) in rows.enumerated() {
            if index.isMultiple(of: 32), Task.isCancelled { break }
            let row = Datum(raw)
            guard ResearchCopy.hasContent(row) else { continue }
            if let text = row.string, text.contains("://"),
               let link = PublisherLink(text, allowHTTP: true),
               !links.insert(link.url.absoluteString).inserted { continue }
            if term.isEmpty && skipped < offset { skipped += 1; continue }
            let item = Self.entry(index, row)
            if !term.isEmpty && !item.title.localizedCaseInsensitiveContains(term) {
                if row.isGroup {
                    let match = row.keys.contains { key in
                        let field = row[key]
                        return !field.isGroup && ResearchCopy.show(key, in: row)
                            && field.text.localizedCaseInsensitiveContains(term)
                    }
                    if !match { continue }
                } else if !row.text.localizedCaseInsensitiveContains(term) { continue }
            }
            if skipped < offset { skipped += 1; continue }
            if visible.count == limit {
                entries = visible
                more = true
                return
            }
            visible.append(item)
        }
        entries = visible
        more = false
    }

    static func project(_ source: Datum, term: String, limit: Int, offset: Int) async -> ReportPage {
        let worker = Task.detached(priority: .userInitiated) {
            ReportPage(source.raw as? [Any] ?? [], limit: limit, term: term, offset: offset)
        }
        return await withTaskCancellationHandler {
            await worker.value
        } onCancel: {
            worker.cancel()
        }
    }

    private static func entry(_ index: Int, _ row: Datum) -> Entry {
        let fallback = "Item \(index + 1)"
        guard var fields = row.raw as? [String:Any], ResearchCopy.unavailable(row) == nil else {
            return Entry(id: index, title: fallback, value: row, headingOnly: false)
        }
        func key(in names: [String]) -> String? {
            names.first { row[$0].string != nil && ResearchCopy.show($0, in: row) }
        }
        let name = key(in: labels), date = key(in: stamps)
        let title = name.flatMap { row[$0].string }
        let stamp = date.flatMap { row[$0].string }
        let day = stamp.map { stampText($0) }
        let heading: String
        if let title, let day, title != day && title != stamp {
            heading = title + " · " + day
        } else {
            heading = title ?? day ?? fallback
        }
        // Preserve transaction, filing and settlement labels where the type
        // of date itself is meaningful. Only remove fields already in view.
        if let name {
            fields.removeValue(forKey: name)
            for alias in ["label","name","title"] where row[alias].string == title {
                fields.removeValue(forKey: alias)
            }
        }
        if let date, ["date","period","month","time"].contains(date) {
            fields.removeValue(forKey: date)
        }
        let remaining = Datum(fields)
        let plain = (title != nil || stamp != nil) && !ResearchCopy.hasContent(remaining)
        return Entry(id: index, title: ResearchCopy.prose(heading), value: remaining, headingOnly: plain)
    }
}

// Keep keystrokes local so a long search only invalidates its parent after
// the user pauses typing. Clearing the field is immediate.
private struct ReportFilter: View {
    let term: String
    let apply: (String) -> Void
    @State private var query = ""
    var body: some View {
        SearchField(term: $query, prompt: "Filter records")
            .task(id: query) {
                let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
                guard trimmed != term else { return }
                if !trimmed.isEmpty { try? await Task.sleep(for: .milliseconds(160)) }
                guard !Task.isCancelled else { return }
                apply(trimmed)
            }
    }
}

// Both directions have a full 44-point target. Taking a page never
// appends more views to an already long hierarchy.
struct ReportPager: View {
    let position: String
    let previousLabel: String
    let nextLabel: String
    let canReturn: Bool
    let canAdvance: Bool
    let previous: () -> Void
    let next: () -> Void

    var body: some View {
        HStack(spacing: 4) {
            Button(action: previous) {
                Image(systemName: "chevron.backward").frame(width: 44, height: 44)
            }.accessibilityLabel(previousLabel).disabled(!canReturn)
            Text(position).font(.footnote.monospacedDigit()).foregroundStyle(Paint.muted)
                .multilineTextAlignment(.center).frame(maxWidth: .infinity)
            Button(action: next) {
                Image(systemName: "chevron.forward").frame(width: 44, height: 44)
            }.accessibilityLabel(nextLabel).disabled(!canAdvance)
        }.buttonStyle(.borderless).tint(Paint.violet)
    }
}

private struct ReportList: View {
    let records: [Any]
    private let size = 12
    private struct Request: Equatable {
        let term: String
        let offset: Int
        let count: Int
    }
    @State private var term = ""
    @State private var offset = 0
    @State private var completed: (request: Request, page: ReportPage)?

    var body: some View {
        let request = Request(term: term, offset: offset, count: records.count)
        VStack(alignment: .leading, spacing: 4) {
            if records.count > size {
                ReportFilter(term: term) { newTerm in
                    offset = 0
                    term = newTerm
                }
            }
            if term.isEmpty && offset == 0 {
                contents(ReportPage(records, limit: size))
            } else if let completed, completed.request == request {
                contents(completed.page)
            } else {
                WaitingLine("Updating records")
            }
        }.font(.subheadline).frame(maxWidth: .infinity, alignment: .leading)
            .task(id: request) {
                guard !request.term.isEmpty || request.offset > 0 else { completed = nil; return }
                let page = await ReportPage.project(Datum(records), term: request.term,
                                                    limit: size, offset: request.offset)
                guard !Task.isCancelled else { return }
                completed = (request, page)
            }
    }

    @ViewBuilder private func contents(_ page: ReportPage) -> some View {
        if page.entries.isEmpty { Caption(term.isEmpty ? "No records available." : "No matching records.") }
        ForEach(page.entries) { item in
            if item.id != page.entries.first?.id { Divider() }
            if item.headingOnly {
                Text(verbatim: item.title).fixedSize(horizontal: false, vertical: true)
            } else if item.value.isGroup {
                Branch(title: item.title, value: item.value)
            } else { ReportText(value: item.value) }
        }
        if page.more || offset > 0 {
            ReportPager(position: "Page \(offset / size + 1)",
                        previousLabel: "Previous records", nextLabel: "Next records",
                        canReturn: offset > 0, canAdvance: page.more,
                        previous: { offset = max(0, offset - size) }, next: { offset += size })
        }
    }
}

struct DetailTree: View {
    let value: Datum
    private var entries: [(String, Datum)] {
        // Alias fields can share the same display label. Keep different
        // readings, source links and groups even when names coincide.
        var seen = Set<[String]>()
        return value.keys.compactMap { key in
            guard ResearchCopy.show(key, in: value) else { return nil }
            let label = human(key)
            let field = ResearchCopy.modelField(key, in: value)
            if !field.isGroup {
                let identity = [label, String(reflecting: field.raw)]
                guard seen.insert(identity).inserted else { return nil }
            }
            return (label, field)
        }
    }
    var body: some View {
        if let rows = value.raw as? [Any] {
            ReportList(records: rows)
        } else {
            let unavailable = ResearchCopy.unavailable(value)
            DetailRows(value: value, all: unavailable == nil ? entries : [], unavailable: unavailable)
        }
    }
}

// Filtering or showing the next page must not rebuild date, identity and
// publisher labels for every unfiltered record on each keystroke.
private struct DetailRows: View {
    let value: Datum
    let all: [(String, Datum)]
    let unavailable: String?
    private let size = 12
    @State private var offset = 0
    @State private var search = ""

    private func reading(_ value: Datum) -> String {
        let text = ResearchCopy.prose(value.text)
        guard value.string != nil, text.count >= 10, text.first?.isNumber == true, text.contains("-") else { return text }
        return stampText(text)
    }
    var body: some View {
        let term = search.trimmingCharacters(in: .whitespacesAndNewlines)
        let filtered = term.isEmpty ? all : all.filter { entry in
            if entry.0.localizedCaseInsensitiveContains(term) { return true }
            guard let text = entry.1.string else { return false }
            if term.contains(" ") { return (entry.0 + " " + text).localizedCaseInsensitiveContains(term) }
            return text.localizedCaseInsensitiveContains(term)
        }
        let first = filtered.indices.contains(offset) ? offset : 0
        let visible = filtered.dropFirst(first).prefix(size)
        let tabular = visible.count >= 2 && visible.allSatisfy { entry in
            !entry.1.isGroup && entry.1.text.count <= 24 && !entry.1.text.contains("://")
        }
        VStack(alignment: .leading, spacing: 5) {
            if ResearchCopy.preview(value) && unavailable == nil { Caption("Preview · Partial coverage") }
            if all.count > size { SearchField(term: $search, prompt: "Filter \(all.count) fields") }
            if let reason = unavailable { Caption(reason) }
            else if !value.isGroup { ReportText(value: value) }
            else if filtered.isEmpty { Caption(search.isEmpty ? "No records available." : "No matching items.") }
            else if tabular {
                MetricTable(headers: ["Field", "Value"], rows: visible.map { [$0.0, reading($0.1)] })
            } else {
                ForEach(visible.indices, id: \.self) { index in
                    let entry = filtered[index]
                    if index > visible.startIndex { Divider() }
                    if entry.1.isGroup {
                        Branch(title: entry.0, value: entry.1).id(search + String(index) + entry.0)
                    } else if let s = entry.1.string, s.count > 38 || s.contains("://") {
                        VStack(alignment: .leading, spacing: 5) {
                            Caption(entry.0)
                            ReportText(value: entry.1)
                        }
                    } else { ValueLine(entry.0, reading(entry.1)) }
                }
            }
            if filtered.count > size {
                ReportPager(position: "\(first + 1)–\(visible.endIndex) of \(filtered.count)",
                            previousLabel: "Previous fields", nextLabel: "Next fields",
                            canReturn: first > 0, canAdvance: visible.endIndex < filtered.count,
                            previous: { offset = max(0, first - size) }, next: { offset = visible.endIndex })
            }
        }.font(.subheadline).frame(maxWidth: .infinity, alignment: .leading)
            .onChange(of: search) { _, _ in offset = 0 }
    }
}

private struct ReportText: View {
    let value: Datum
    var body: some View {
        if let link = PublisherLink(value.string, allowHTTP: true) {
            SourceButton(destination: link.url) {
                Label(link.publisher, systemImage: "arrow.up.right")
                    .font(.subheadline.weight(.medium)).foregroundStyle(Paint.violet).frame(minHeight: 44)
            }
        } else {
            Text(verbatim: ResearchCopy.prose(value.text)).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
        }
    }
}

struct ResearchRecords: View {
    let title: String
    let items: [(String, Datum)]
    @State private var expanded = false
    var body: some View {
        let available = items.filter { ResearchCopy.hasContent($0.1) }
        if available.count == 1, let row = available.first {
            Branch(title: row.0, value: row.1)
        } else if !available.isEmpty {
            DisclosureGroup(isExpanded: $expanded) {
                if expanded {
                    VStack(alignment: .leading, spacing: 2) {
                        ForEach(available.indices, id: \.self) { index in
                            if index > 0 { Divider() }
                            Branch(title: available[index].0, value: available[index].1)
                                .id(available[index].0)
                        }
                    }.frame(maxWidth: .infinity, alignment: .leading)
                }
            } label: {
                Label(title, systemImage: "doc.text.magnifyingglass")
                    .font(.subheadline.weight(.medium)).foregroundStyle(expanded ? Paint.violet : Paint.ink).frame(minHeight: 44)
            }
        }
    }
}

struct Branch: View {
    let title: String
    let value: Datum
    @State private var open = false
    private var preview: String? {
        guard !open, ResearchCopy.unavailable(value) == nil,
              let reading = value["value"].numeric ?? value["close"].numeric ?? value["price"].numeric else { return nil }
        let unit = value["unit"].string ?? ""
        if ["money", "perShare"].contains(unit), value["currency"].string == nil {
            return number(reading, digits: 4)
        }
        return figure(reading, unit, value["currency"].string ?? "")
    }
    var body: some View {
        if ResearchCopy.hasContent(value) {
            if !value.isGroup {
                if value.string?.contains("://") == true {
                    VStack(alignment: .leading) { Caption(title); ReportText(value: value) }
                } else { ValueLine(title, ResearchCopy.prose(value.text)) }
            } else {
                DisclosureGroup(isExpanded: $open) {
                    if open { AnyView(DetailTree(value: value).disclosureGroupStyle(AurynDisclosure())) }
                } label: {
                    Group {
                        if let preview {
                            ValueLine(ResearchCopy.prose(title), preview)
                        } else {
                            HStack(spacing: 8) {
                                Text(verbatim: ResearchCopy.prose(title)).font(.subheadline.weight(.medium))
                                    .fixedSize(horizontal: false, vertical: true)
                                if let items = value.raw as? [Any], !items.isEmpty {
                                    Spacer(minLength: 0)
                                    Text(String(items.count)).font(.footnote.monospacedDigit())
                                        .foregroundStyle(Paint.muted).fixedSize()
                                }
                            }
                        }
                    }.foregroundStyle(open ? Paint.violet : Paint.ink).multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                }
            }
        }
    }
}

// Verify the requested issuer and section before rendering a response. Only
// compare the subject of a report. An ETF's holdings have their own tickers.
enum ReportIdentity {
    private static func same(_ id: String?, _ symbol: String) -> Bool {
        guard let id, !symbol.isEmpty else { return false }
        func normalized(_ raw: String) -> String {
            let upper = raw.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
            let ticker = upper.hasSuffix(".US") ? String(upper.dropLast(3)) : upper
            return ticker.replacingOccurrences(of: "-([A-Z])$", with: ".$1", options: .regularExpression)
        }
        return normalized(id) == normalized(symbol)
    }

    static func accepts(_ response: Datum, path: String, query: [String:String]) -> Bool {
        if path == "company-products" || path == "company-data" {
            guard let symbol = query["symbol"], same(response["symbol"].string, symbol) else { return false }
            func belongs(_ row: Datum) -> Bool {
                ["ticker", "symbol", "relatedStock"].allSatisfy { row[$0].missing || same(row[$0].string, symbol) }
            }
            if path == "company-data" {
                let dataset = query["dataset"] ?? "profile"
                guard response["dataset"].string == dataset, belongs(response["profile"]) else { return false }
                return response[dataset].list.allSatisfy(belongs)
            }
            guard response["symbol"].string == symbol, response["products"].raw is [Any] else { return false }
            var handles = Set<String>()
            return response["products"].list.allSatisfy { row in
                guard belongs(row), let name = row["name"].string, !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                      let handle = row["handle"].string, !handle.isEmpty else { return false }
                return handles.insert(handle).inserted
            }
        }
        if path == "product-entities", query["mode"] == "detail" {
            guard let handle = query["value"] else { return false }
            return response["mode"].string == "detail" && response["value"].string == handle &&
                response["data"]["handle"].string == handle
        }
        if path == "product-app-history" {
            guard let handle = query["handle"], let metric = query["metric"],
                  let days = query["days"].flatMap({ Double($0) }) else { return false }
            return response["handle"].string == handle && response["metric"].string == metric && response["days"].numeric == days
        }
        let requested = path.split(separator: "/").last.map(String.init) ?? ""
        if path.hasPrefix("research-evidence/") {
            guard same(response["symbol"].string, requested), response["kind"].string == query["kind"] else { return false }
            return response["clusters"].list.allSatisfy { same($0["ticker"].string, requested) }
        }
        if path.hasPrefix("research-context/") {
            return same(response["symbol"].string, requested) && response["kind"].string == query["kind"]
        }
        if path.hasPrefix("enrichment/") { return same(response["symbol"].string, requested) }
        if path == "congress", let symbol = query["symbol"] {
            return response["rows"].list.allSatisfy { same($0["symbol"].string, symbol) }
        }
        guard path.hasPrefix("intelligence/") else { return true }
        guard same(response["symbol"].string, requested),
              let dataset = query["dataset"], response["dataset"].string == dataset else { return false }
        let data = response["data"]
        func matches(_ row: Datum) -> Bool {
            ["ticker", "symbol"].allSatisfy { key in row[key].missing || same(row[key].string, requested) }
        }
        guard matches(data) else { return false }
        let collections = ["fundamentalsQuarterly":["periods"], "fundamentalsAnnual":["periods"],
                           "estimates":["estimates","surprises"], "holders":["holders"], "ownershipHistory":["quarters"],
                           "consensusHistory":["history"], "analystCoverage":["coverage"], "kpis":["kpis"],
                           "earningsReactions":["reactions"], "shortInterest":["dataPoints"], "shortVolume":["dataPoints"]]
        return (collections[dataset] ?? []).allSatisfy { key in data[key].list.allSatisfy(matches) }
    }
}

// Length delimiters protect identity when a product handle, query or URL
// itself contains a separator.
private func reportIdentityKey(_ path: String, _ query: [String: String]) -> String {
    var key = "\(path.count):\(path)"
    for name in query.keys.sorted() {
        let value = query[name] ?? ""
        key += "\(name.count):\(name)\(value.count):\(value)"
    }
    return key
}

struct ResourceView: View {
    @EnvironmentObject private var store: Store
    let path: String
    var query: [String:String] = [:]
    @State private var response: Datum?
    @State private var error: String?
    @State private var emptyKey: String?
    @State private var attempt = 0
    @State private var displayedKey = ""
    @State private var lastAttempt = 0
    private var requestKey: String {
        reportIdentityKey(path, query)
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if displayedKey == requestKey, let response { ResourceSummary(path: path,query: query,value: response).id(requestKey) }
            if emptyKey == requestKey {
                Label("No saved report for this symbol yet.", systemImage: "tray")
                    .font(.subheadline).foregroundStyle(Paint.muted)
            } else if displayedKey == requestKey, let error { RetryLine(message: error) { attempt += 1 } }
            else if displayedKey != requestKey || response == nil { WaitingLine("Loading records") }
        }.task(id: requestKey + "#" + String(attempt)) {
            let key = requestKey
            // A failed request stays actionable. Scrolling away and back
            // must never turn a failed manual retry into a new forced read.
            if displayedKey == key, error != nil, lastAttempt == attempt { return }
            let retrying = displayedKey == key && error != nil && lastAttempt != attempt
            lastAttempt = attempt
            // Long pages can remount a row while scrolling. Retain a confirmed
            // same-request result while the store checks its short-lived cache.
            if displayedKey != key || retrying { response = nil }
            error = nil
            emptyKey = nil
            displayedKey = key
            guard store.snapshot?.marketEnabled == true || path.hasPrefix("owner/") || path == "billing" else {
                error = "This data source needs a connected account."
                return
            }
            do {
                let result = try await store.readReport(path, query, refresh:retrying)
                try Task.checkCancellation()
                guard displayedKey == key else { return }
                if let reason = ResearchCopy.unavailable(result) {
                    if ["unavailable","invalid-response","rate-limited","subject-mismatch"].contains(result["status"].text) {
                        response = nil
                        error = reason
                    } else { response = result }
                } else if !ReportIdentity.accepts(result, path: path, query: query) {
                    response = nil
                    error = "The report didn’t match this request. Its records were withheld."
                } else if path == "research-coverage" && result["status"].string != "available" {
                    response = nil
                    error = "Coverage couldn’t be verified."
                } else { response = result }
            } catch {
                guard !Task.isCancelled && displayedKey == key else { return }
                response = nil
                if error is MissingValuation {
                    emptyKey = key
                } else if path.hasPrefix("valuation/"), (error as? RequestFailure)?.code == 503 {
                    self.error = "Saved reports are temporarily unavailable."
                } else {
                    self.error = failureText(error)
                }
            }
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
            if open { ResourceView(path: path, query: query) }
        } label: {
            HStack(spacing: 10) {
                Image(systemName: icon).font(.subheadline)
                    .foregroundStyle(query["kind"] == "latest" ? Paint.amber : path == "us-macro" ? Paint.green : Paint.violet)
                    .frame(width: 20).accessibilityHidden(true)
                Text(title).font(.subheadline.weight(.medium)).foregroundStyle(open ? Paint.violet : Paint.ink)
            }.frame(minHeight: 44)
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

struct StudyPoint: Identifiable, Hashable, Sendable {
    let date: String
    let value: Double
    var currency: String? = nil
    var basis: String? = nil
    var id: String { date }
}

struct Spark: View {
    let series: [StudyPoint]
    var color = Paint.violet
    var height: CGFloat = 54
    // List and tile previews are decorative. Draw one path per row instead
    // of materializing a chart with a separate line and area mark per point.
    var body: some View {
        Canvas { context, size in
            guard let first = series.first, series.count > 1, size.width > 8, size.height > 8 else { return }
            var low = first.value
            var high = first.value
            for entry in series {
                guard entry.value.isFinite else { return }
                low = min(low, entry.value)
                high = max(high, entry.value)
            }
            let span = high - low
            guard span.isFinite else { return }
            // A one-tick move in an otherwise flat series should stay subtle.
            let domain = max(span, abs(high) * 0.0002, 0.00002)
            let step = (size.width - 8) / CGFloat(series.count - 1)
            let amplitude = size.height - 8
            var line = Path()
            var last = CGPoint.zero
            for (index, point) in series.enumerated() {
                let fraction = 0.5 + ((high - point.value) - span * 0.5) / domain
                last = CGPoint(x: 4 + CGFloat(index) * step, y: 4 + CGFloat(fraction) * amplitude)
                if index == 0 { line.move(to: last) }
                else { line.addLine(to: last) }
            }
            var fill = line
            fill.addLine(to: CGPoint(x: last.x, y: size.height))
            fill.addLine(to: CGPoint(x: 4, y: size.height))
            fill.closeSubpath()
            let gradient = Gradient(colors: [color.opacity(0.21), color.opacity(0)])
            context.fill(fill, with: .linearGradient(gradient, startPoint: .zero,
                                                    endPoint: CGPoint(x: 0, y: size.height)))
            context.stroke(line, with: .color(color),
                           style: StrokeStyle(lineWidth: 1.8, lineCap: .round, lineJoin: .round))
            let dot = CGRect(x: last.x - 2.8, y: last.y - 2.8, width: 5.6, height: 5.6)
            context.fill(Path(ellipseIn: dot), with: .color(color))
        }
        .allowsHitTesting(false).frame(height: height).accessibilityHidden(true)
    }
}

struct Measure: Identifiable, Sendable {
    let label: String
    let unit: String
    let currency: String
    let help: String
    let series: [StudyPoint]
    // A supplied snapshot can be valid even when there is no comparable series.
    var snapshot: Double? = nil
    var context: String? = nil
    var sources: [String] = []
    var signed = false
    var id: String { label }
    var latest: Double? { snapshot ?? series.last?.value }
    var note: String? { context ?? series.last.map { stampText($0.date) } }
    var ink: Color { unit == "money" || unit == "perShare" ? Paint.green : Paint.violet }
    var display: String {
        let prefix = signed && (latest ?? 0) > 0 ? "+" : ""
        return prefix + figure(latest, unit, currency)
    }
    // Do not trace a line across unrelated accounting bases or currencies.
    var comparable: Bool {
        guard series.count > 1, let last = series.last else { return false }
        var previous: String?
        for point in series {
            guard point.currency == last.currency, point.basis == last.basis else { return false }
            if let previous, point.date <= previous { return false }
            previous = point.date
        }
        return true
    }
}

struct MeasureGrid: View {
    let metrics: [Measure]
    var title: String? = nil
    @State private var focus: Measure?
    @State private var expanded = false
    @Environment(\.horizontalSizeClass) private var width
    @Environment(\.dynamicTypeSize) private var type
    @ScaledMetric(relativeTo: .footnote) private var labelHeight: CGFloat = 29

    // Merge repeated readings, not distinct periods or series with the same label.
    // The first item keeps its position and all its citations.
    private var available: [Measure] {
        var items: [Measure] = []
        var positions: [String: [Int]] = [:]
        for metric in metrics where metric.latest != nil {
            let key = metric.label.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            guard !key.isEmpty, key != "—" else { continue }
            if let index = positions[key]?.first(where: { i in
                let other = items[i]
                return metric.unit == other.unit && metric.currency == other.currency &&
                    metric.context == other.context && metric.latest == other.latest &&
                    metric.series == other.series && metric.help == other.help
            }) {
                items[index].sources.append(contentsOf: metric.sources)
            } else {
                positions[key, default: []].append(items.count)
                items.append(metric)
            }
        }
        return items
    }
    var body: some View {
        let items = available
        if items.isEmpty { Caption("No observations available for this selection.") }
        else {
            let notes = items.map(\.note)
            let firstNote = notes[0]
            let shared = notes.allSatisfy { $0 == firstNote } ? firstNote : nil
            let wide = width == .regular && type <= .large
            let dense = type > .xLarge || items.count > 4 || (items.count == 3 && !wide)
            let span = wide ? items.count : min(2, items.count)
            Surface(inset: 0, gap: 0) {
                if title != nil || shared != nil {
                    VStack(alignment: .leading, spacing: 4) {
                        if let title { Text(title).font(.subheadline.weight(.medium)).foregroundStyle(Paint.ink).accessibilityAddTraits(.isHeader) }
                        if let shared { Text(shared).font(.caption).foregroundStyle(Paint.muted) }
                    }.padding(.horizontal, 12).padding(.vertical, 8)
                    Divider()
                }
                if dense {
                    readings(items, notes: shared == nil ? notes : [])
                } else {
                    tiles(items, columns: span, showDate: shared == nil)
                }
            }.sheet(item: $focus) { metric in MeasureDetail(metric: metric) }
                .onChange(of: title) { _, _ in expanded = false }
        }
    }

    @ViewBuilder private func readings(_ items: [Measure], notes: [String?]) -> some View {
        let previewCount = 8
        let canExpand = items.count > previewCount + 1
        let limit = canExpand && !expanded ? previewCount : items.count
        let rows = items.prefix(limit).map { [$0.label, $0.display] }
        MetricTable(headers: ["Measure", "Latest"], rows: rows,
                    selectionHint: "Show details for this measure", notes: notes) { index in
            focus = items[index]
        }.padding(.horizontal, 12).padding(.vertical, 2)
        if canExpand {
            Divider()
            Button { expanded.toggle() } label: {
                HStack(spacing: 6) {
                    Text(expanded ? "Show fewer" : "Show \(items.count - previewCount) more measures")
                    Image(systemName: expanded ? "chevron.up" : "chevron.down")
                        .font(.caption2).accessibilityHidden(true)
                }
                .font(.footnote.weight(.medium)).foregroundStyle(Paint.violet)
                .frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
            }.buttonStyle(.plain)
        }
    }

    private func tiles(_ items: [Measure], columns span: Int, showDate: Bool) -> some View {
        ForEach(0..<((items.count + span - 1) / span), id: \.self) { row in
            if row > 0 { Divider() }
            let start = row * span
            HStack(alignment: .top, spacing: 0) {
                ForEach(start..<min(start + span, items.count), id: \.self) { index in
                    let metric = items[index]
                    Button { focus = metric } label: {
                        cell(metric, showDate: showDate, paired: span > 1)
                    }.buttonStyle(.plain)
                    .accessibilityIdentifier("measure." + metric.label)
                    .accessibilityHint("Show details for this measure")
                    .overlay(alignment: .leading) {
                        if index != start { Rectangle().fill(Paint.hairline).frame(width: 0.5) }
                    }
                }
            }
        }
    }

    private func cell(_ metric: Measure, showDate: Bool, paired: Bool) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(alignment: .firstTextBaseline, spacing: 5) {
                Text(metric.label).font(.footnote.weight(.medium)).fixedSize(horizontal: false, vertical: true)
                Image(systemName: "info.circle").font(.caption).accessibilityHidden(true)
            }.foregroundStyle(Paint.muted)
                .frame(minHeight: paired ? labelHeight : 0, alignment: .topLeading)
            Text(metric.display).font(.system(.body, design: .rounded, weight: .medium))
                .lineLimit(1).minimumScaleFactor(0.67).monospacedDigit()
                .foregroundStyle(metric.signed ? Paint.direction(metric.latest) : Paint.ink)
            if metric.comparable { Spark(series: metric.series, color: metric.ink, height: 26).padding(.vertical, 2) }
            if showDate, let note = metric.note { Text(note).font(.caption).foregroundStyle(Paint.muted) }
        }.multilineTextAlignment(.leading)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .padding(.vertical, 8).padding(.horizontal, 11)
            .contentShape(Rectangle()).accessibilityElement(children: .combine)
    }
}

private struct MeasureDetail: View {
    let metric: Measure
    @State private var limit = 12

    private var citations: [PublisherLink] {
        var seen = Set<URL>()
        return metric.sources.compactMap { PublisherLink($0, allowHTTP: true) }
            .filter { seen.insert($0.url).inserted }
    }

    private var observations: [StudyPoint] {
        var seen = Set<StudyPoint>()
        return metric.series.reversed().filter { seen.insert($0).inserted }
    }

    private func amount(_ value: Double, currency: String) -> String {
        let sign = metric.signed && value > 0 ? "+" : ""
        if ["money", "perShare"].contains(metric.unit), !currency.isEmpty {
            return sign + money(value, currency, detail: true)
        }
        let suffix = ["percent", "%"].contains(metric.unit) ? "%" : (["ratio", "×"].contains(metric.unit) ? "×" : "")
        return sign + number(value, digits: 8) + suffix
    }

    private func observation(_ point: StudyPoint, mixed: Bool) -> [String] {
        var label = stampText(point.date)
        if mixed {
            let context = [point.basis, point.currency].compactMap { $0 }.joined(separator: " · ")
            if !context.isEmpty { label += "\n" + context }
        }
        let currency = point.currency ?? (mixed ? "" : metric.currency)
        return [label, amount(point.value, currency: currency)]
    }

    var body: some View {
        let links = citations
        let points = observations
        let mixed = points.count > 1 && !metric.comparable
        let separateSnapshot = metric.snapshot != nil && metric.snapshot != metric.series.last?.value
        NavigationStack {
            ContentPage {
                VStack(alignment: .leading, spacing: 5) {
                    Text(metric.label).font(.title3.weight(.medium)).accessibilityAddTraits(.isHeader)
                    if let value = metric.latest, !metric.comparable || separateSnapshot {
                        ReadingValue(value: amount(value, currency: metric.currency))
                            .font(.system(.title3, design: .rounded, weight: .medium)).monospacedDigit()
                            .textSelection(.enabled)
                    }
                    if let context = metric.note { Caption(context) }
                    if !mixed, let first = points.first {
                        let summary = [first.basis, first.currency].compactMap { $0 }
                            .filter { item in item != "Provider" && metric.note?.contains(item) != true }
                            .joined(separator: " · ")
                        if !summary.isEmpty { Caption(summary) }
                    }
                }
                if metric.comparable { MeasureExplorer(metric: metric) }
                if !metric.help.isEmpty && metric.help != "—" {
                    Text(verbatim: ResearchCopy.prose(metric.help)).font(.subheadline)
                        .lineSpacing(3).textSelection(.enabled)
                }
                if points.count > 1 || (!points.isEmpty && separateSnapshot) {
                    SectionTitle("Observations")
                    if mixed {
                        Caption("Dates, reporting bases or currencies differ. Compare the individual observations below.")
                    }
                    MetricTable(headers: ["Period", "Value"], rows: points.prefix(limit).map { observation($0, mixed: mixed) })
                        .textSelection(.enabled)
                    if points.count > limit {
                        Button("Show \(min(24, points.count - limit)) older observations") {
                            limit += 24
                        }.frame(minHeight: 44)
                    }
                }
                if !links.isEmpty {
                    SectionTitle("Sources")
                    ForEach(links.indices, id: \.self) { index in
                        let link = links[index]
                        let title = links.count > 1 ? "\(index + 1). " + link.publisher : link.publisher
                        SourceButton(destination: link.url) {
                            Label(title, systemImage: "arrow.up.right").font(.subheadline.weight(.medium))
                                .foregroundStyle(Paint.violet).frame(minHeight: 44)
                        }
                    }
                }
            }.navigationTitle("Measure details").navigationBarTitleDisplayMode(.inline)
                .toolbar { CloseButton() }
        }.presentationDetents([.medium, .large])
    }
}

private struct MeasureExplorer: View {
    let metric: Measure
    @State private var cursor: Int?

    var body: some View {
        let values = metric.series
        if let first = values.first, let last = values.last {
            let index = max(0, min(cursor ?? (values.count - 1), values.count - 1))
            let point = values[index]
            AuroraPanel(tint: metric.ink) {
                ValueLine(stampText(point.date), figure(point.value, metric.unit, point.currency ?? metric.currency))
                MeasurePlot(metric: metric, cursor: $cursor).equatable()
                HStack {
                    Caption(stampText(first.date))
                    Spacer()
                    Caption(stampText(last.date))
                }
            }
        }
    }
}

// All cursor reads live outside the chart's marks. Underlying corrections,
// units and currency changes still invalidate the line and its axis.
private struct MeasurePlot: View, Equatable {
    let metric: Measure
    @Binding var cursor: Int?

    nonisolated static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.metric.label == rhs.metric.label && lhs.metric.unit == rhs.metric.unit &&
        lhs.metric.currency == rhs.metric.currency && lhs.metric.series == rhs.metric.series
    }

    var body: some View {
        let values = metric.series
        Chart(values.indices, id: \.self) { i in
            LineMark(x: .value("Period", i), y: .value(metric.label, values[i].value))
                .foregroundStyle(metric.ink)
        }
        .chartXScale(domain: observationDomain(values.count))
        .chartYScale(domain: .automatic(includesZero: false)).chartXAxis(.hidden)
        .chartYAxis {
            AxisMarks(position: .leading, values: .automatic(desiredCount: 4)) { mark in
                AxisGridLine(stroke: StrokeStyle(lineWidth: 1, dash: [3, 3])).foregroundStyle(Paint.hairline)
                AxisValueLabel {
                    if let amount = mark.as(Double.self) {
                        Text(figure(amount, metric.unit, metric.currency))
                            .font(.caption.monospacedDigit()).foregroundStyle(Paint.muted)
                    }
                }
            }
        }
        .chartXSelection(value: $cursor)
        .chartOverlay { proxy in
            ChartReadingCursor(proxy: proxy, count: values.count, color: metric.ink, selected: $cursor) {
                values[$0].value
            }.allowsHitTesting(false).accessibilityHidden(true)
        }
        .frame(height: 156)
    }
}

struct ReportItem: Identifiable {
    let title: String
    let path: String
    let query: [String:String]
    let id: String

    // Long research menus use flat native sections, keeping every report
    // one tap away. Route identifiers stay independent of display copy.
    var section: String {
        if path == "etf-aggregate-evidence" { return "Funds" }
        if path == "market-context" || path == "stock-insights" { return "Events" }
        if path == "research-coverage" { return "Financials" }
        if path == "congress" || query["kind"] == "clusters" { return "Transactions" }
        switch query["dataset"] {
        case "etfHoldings", "etfAnalyst", "stockEtfs": return "Funds"
        case "dividends", "splits", "announcements", "earningsReactions": return "Events"
        case "earnings", "fundamentalsCurrent", "fundamentalsQuarterly", "fundamentalsAnnual", "kpis", "kpiTypes": return "Financials"
        case "insiders", "politicians": return "Transactions"
        case "holders", "ownershipHistory", "float", "shortInterest", "shortVolume": return "Ownership"
        case "consensus", "consensusHistory", "estimates": return "Estimates"
        case "analystActions", "analystCoverage": return "Coverage"
        default: return "Reports"
        }
    }

    init(_ title:String,_ path:String,_ query:[String:String] = [:]) {
        self.id = reportIdentityKey(path, query)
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
        if let row = items.first(where: { $0.id == selected }) { return row }
        return store.snapshot?.automaticReports == true ? items.first : nil
    }
    private struct ReportSection: Identifiable {
        let id: String
        var reports: [ReportItem]
    }
    private var sections: [ReportSection] {
        var result = [ReportSection]()
        for item in items {
            let title = item.section
            if let index = result.firstIndex(where: { $0.id == title }) {
                result[index].reports.append(item)
            } else {
                result.append(ReportSection(id: title, reports: [item]))
            }
        }
        return result
    }
    private func choices(_ reports: [ReportItem], currentID: String?) -> some View {
        ForEach(reports) { item in
            Button { selected = item.id } label: {
                if item.id == currentID { Label(item.title, systemImage: "checkmark") }
                else { Text(item.title) }
            }
        }
    }
    // One row on phones where the title fits. Long report names and large
    // text use a second line without clipping the current selection.
    private func reportLabel(_ title: String) -> some View {
        HStack(spacing: 8) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) {
                    Text(heading).foregroundStyle(Paint.ink).fixedSize()
                    Spacer(minLength: 0)
                    Text(title).foregroundStyle(Paint.violet).fixedSize()
                }
                VStack(alignment: .leading, spacing: 4) {
                    Text(heading).font(.footnote).foregroundStyle(Paint.muted)
                    Text(title).foregroundStyle(Paint.violet)
                }.frame(maxWidth: .infinity, alignment: .leading)
                    .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
            }
            Image(systemName: "chevron.up.chevron.down").font(.caption.weight(.medium))
                .foregroundStyle(Paint.violet).accessibilityHidden(true)
        }.font(.subheadline.weight(.medium))
            .padding(.vertical, 4).frame(maxWidth: .infinity, minHeight: 44)
            .contentShape(Rectangle()).overlay(alignment: .bottom) { Divider() }
    }

    var body: some View {
        let row = current
        VStack(alignment: .leading, spacing: 9) {
            if items.count > 1 {
                Menu {
                    if items.count >= 8 {
                        ForEach(sections) { group in
                            Section(group.id) { choices(group.reports, currentID: row?.id) }
                        }
                    } else {
                        choices(items, currentID: row?.id)
                    }
                } label: {
                    reportLabel(row?.title ?? "Choose a report")
                }.accessibilityLabel(heading).accessibilityValue(row?.title ?? "Choose a report")
            } else if row != nil {
                SectionTitle(heading)
            } else if let item = items.first {
                Button { selected = item.id } label: {
                    Label(heading, systemImage: "doc.text.magnifyingglass")
                        .font(.subheadline.weight(.medium)).frame(minHeight: 44)
                }
            }
            if let row { ResourceView(path: row.path, query: row.query).id(row.id) }
            else if !items.isEmpty { Caption("Opening a report uses your research allowance.") }
        }.sensoryFeedback(.selection, trigger: selected)
    }
}

// No refetch or additional report use. The snapshot and its clock travel together.
struct EvidenceReceipt: View {
    let study: CompanyStudy
    @State private var showing = false
    var body: some View {
        Button { showing = true } label: {
            HStack {
                Label("Research receipt", systemImage: "doc.text.magnifyingglass")
                    .font(.subheadline.weight(.medium))
                Spacer()
                Image(systemName: "chevron.right").font(.caption.weight(.medium))
            }.frame(minHeight: 44)
                .foregroundStyle(Paint.violet).contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityIdentifier("research.receipt")
            .sheet(isPresented: $showing) { ReceiptPage(study: study) }
    }
}

private struct ReceiptPage: View {
    let study: CompanyStudy
    @Environment(\.dismiss) private var dismiss
    @State private var section = "Metrics"
    @State private var result: Datum?
    @State private var failed = false
    private var sample: Bool { study.source["demo"].raw as? Bool == true }
    var body: some View {
        NavigationStack {
            ContentPage(page: section) {
                Caption((sample ? "Sample · " : "") + "Observed " + stampText(study.source["retrievedAt"].string))
                AurynTabs(items: ["Metrics", "Earnings", "Filings"], selection: $section)
                if section == "Filings" {
                    FilingComparison(filings: study.source["filings"].list)
                } else if let result {
                    if section == "Metrics" { metrics(result) }
                    else { review(result) }
                } else if failed {
                    RetryLine(message: "Couldn’t read this snapshot.") { Task { await load() } }
                } else { WaitingLine("Opening report") }
            }
            .navigationTitle(study.symbol + " · Research receipt")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .task { await load() }
        }
    }
    private func load() async {
        failed = false
        do { result = try await Calculations.shared.call(Datum(["mode":"receipt","r":study.source.raw])) }
        catch { if !Task.isCancelled { failed = true } }
    }
    private func links(_ row: Datum) -> [PublisherLink] {
        var visited = Set<URL>()
        return row["sources"].list.compactMap { PublisherLink($0.string) }.filter { visited.insert($0.url).inserted }
    }
    @ViewBuilder private func metrics(_ result: Datum) -> some View {
        let rows = result["rows"].list
        if let first = rows.first {
            Kicker(title: result["periodBasis"].text + " · " + stampText(first["period"].string), color: Paint.green)
            Surface(inset: 12, gap: 0) {
                ForEach(rows.indices, id: \.self) { i in
                    if i > 0 { Divider() }
                    receiptRow(rows[i]).padding(.vertical, 6)
                }
            }
            ResearchExport(title: "Export research · Markdown", name: (sample ? "sample-" : "") + symbolPath(study.symbol) + "-research.md", text: markdown(rows))
            Caption("Includes these metrics, formulas and public sources. Positions and notes stay private.")
        } else { Caption("No dated financial statements are available in this snapshot.") }
    }
    private func receiptRow(_ row: Datum) -> some View {
        let unit = row["unit"].text
        let value = figure(row["value"].numeric, unit == "%" ? "%" : "money", unit)
        let sources = links(row)
        return VStack(alignment: .leading, spacing: 3) {
            ValueLine(row["label"].text, value)
            let formula = row["formula"].text
            if !formula.isEmpty, formula != "—" {
                Text(verbatim: formula).font(.footnote).foregroundStyle(Paint.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if row["value"].missing, !row["gap"].missing { Caption(row["gap"].text) }
            ForEach(sources.indices, id: \.self) { n in
                let link = sources[n]
                let title = sources.count == 1 ? link.publisher : "\(n + 1). " + link.publisher
                SourceButton(destination: link.url) {
                    Label(title, systemImage: "arrow.up.right")
                        .font(.footnote.weight(.medium)).foregroundStyle(Paint.violet)
                        .frame(minHeight: 44)
                }
            }
        }
    }
    private func markdown(_ rows: [Datum]) -> String {
        let title = (sample ? "Sample · " : "") + study.symbol
        var lines = ["# " + title, "Observed " + study.source["retrievedAt"].text]
        for row in rows {
            let number = row["value"].numeric.map { String(format: "%.2f", $0) + " " + row["unit"].text } ?? "Unavailable"
            lines += ["## " + row["label"].text, number + " · " + row["period"].text, row["formula"].text]
            if row["value"].missing { lines.append(row["gap"].text) }
            lines += links(row).map { "<" + $0.url.absoluteString + ">" }
        }
        return lines.joined(separator: "\n\n") + "\n"
    }
    @ViewBuilder private func review(_ result: Datum) -> some View {
        let eps = result["earnings"]
        if !eps.missing {
            Surface {
                Kicker(title: stampText(eps["date"].string))
                Text(eps["label"].text).font(.headline.weight(.medium))
                ValueLine("Actual EPS", figure(eps["actual"].numeric))
                ValueLine("Estimate", figure(eps["estimate"].numeric))
                ValueLine("Surprise", pct(eps["surprise"].numeric))
                Caption("Reported and adjusted figures may use different accounting bases.")
            }
        } else { Caption("No dated earnings result is available.") }
        SectionTitle("What changed")
        let changes = result["checks"].list
        if changes.isEmpty { Caption("Comparable statements are needed to measure changes.") }
        ForEach(changes.indices, id: \.self) { i in
            Text(changes[i].text).font(.subheadline)
        }
        let count = study.source["issues"].list.count
        if count > 0 { Caption("Source coverage issues in this snapshot · \(count)") }
    }
}

private struct FilingComparison: View {
    let filings: [Datum]
    @State private var earlier = ""
    @State private var later = ""
    @State private var lines: [Datum] = []
    @State private var error: String?
    @State private var working = false
    var body: some View {
        if !filings.isEmpty {
            DisclosureGroup("Original filings") {
                ForEach(filings.prefix(6).indices, id: \.self) { i in
                    let row = filings[i]
                    if let link = PublisherLink(row["url"].string) {
                        SourceButton(destination: link.url) {
                            Label(row["form"].text + " · " + stampText(row["date"].string), systemImage: "arrow.up.right")
                        }
                    }
                }
            }
        }
        Caption("Paste matching sections to compare lines on this device. Each passage can have up to 250 lines and 30,000 characters.")
        editor("Earlier passage", $earlier)
        editor("Later passage", $later)
        Button(working ? "Comparing…" : "Compare passages") { Task { await compare() } }
            .buttonStyle(SolidAction()).disabled(working || earlier.isEmpty || later.isEmpty)
        if let error { Caption(error) }
        ForEach(lines.indices, id: \.self) { i in
            let kind = lines[i]["kind"].text
            let prefix = kind == "added" ? "+ " : kind == "removed" ? "− " : "  "
            let color = kind == "added" ? Paint.green : kind == "removed" ? Paint.loss : Paint.ink
            Text(verbatim: prefix + lines[i]["text"].text).font(.footnote.monospaced())
                .foregroundStyle(color).textSelection(.enabled)
        }
    }
    private func editor(_ title: String, _ value: Binding<String>) -> some View {
        TextField(title, text: value, axis: .vertical).lineLimit(3...8)
            .autocorrectionDisabled().textInputAutocapitalization(.never).textFieldStyle(.roundedBorder)
            .disabled(working).onChange(of: value.wrappedValue) { _,_ in lines = []; error = nil }
    }
    private func compare() async {
        guard !working else { return }
        let input = ["before":earlier,"after":later]
        guard input.values.allSatisfy({ $0.utf16.count <= 30000 && $0.components(separatedBy: "\n").count <= 250 }) else {
            error = "Shorten each passage to 250 lines and 30,000 characters or fewer."
            return
        }
        working = true
        defer { working = false }
        do {
            let payload: [String:Any] = ["mode":"passages","input":input]
            lines = try await Calculations.shared.call(Datum(payload)).list
        } catch { self.error = "Couldn’t compare these passages." }
    }
}
