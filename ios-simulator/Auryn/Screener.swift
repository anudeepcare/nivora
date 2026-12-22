import SwiftUI

enum MarketTool: String, CaseIterable {
    case stock = "Stock screener", fund = "ETF screener", calendar = "Earnings calendar"
    case insider = "Insider activity", summary = "Market summary", mood = "Market mood"

    case tracker = "Market trackers"

    var glyph: String {
        switch self {
        case .stock: return "slider.horizontal.3"
        case .fund: return "square.stack.3d.up"
        case .calendar: return "calendar"
        case .insider: return "person.2"
        case .summary: return "newspaper"
        case .mood: return "gauge.with.dots.needle.50percent"
        case .tracker: return "chart.xyaxis.line"
        }
    }

    static func destination(_ action: String) -> MarketTool? {
        switch action {
        case "stocks": return .stock
        case "etfs": return .fund
        case "earnings": return .calendar
        case "insiders": return .insider
        case "trackers": return .tracker
        case "summary": return .summary
        case "mood": return .mood
        default: return nil
        }
    }

    func available(_ features: Access.Features) -> Bool {
        switch self {
        case .fund, .insider, .mood, .tracker: return features.advanced == true
        case .calendar: return features.analysts == true
        default: return true
        }
    }
}

private enum Metric: String, CaseIterable {
    case price = "PRICE", cap = "MARKET_CAP", analysts = "ANALYST_COUNT"
    case upside = "ANALYST_TARGET_UPSIDE_PCT", performance = "RETURN_1Y"
    case volatility = "VOLATILITY_30D", cost = "EXPENSE_RATIO"
    case holdings = "HOLDINGS_COUNT", coverage = "WEIGHT_COVERED_PCT"

    func name(fund: Bool) -> String {
        switch self {
        case .price: return "Price (quote units)"
        case .cap: return fund ? "Assets (USD)" : "Market cap (USD)"
        case .analysts: return "Analyst count"
        case .upside: return "Analyst target upside (%)"
        case .performance: return "1-year return (%)"
        case .volatility: return "30-day volatility (%)"
        case .cost: return "Annual expense ratio (%)"
        case .holdings: return "Holding count"
        case .coverage: return "Data coverage (%)"
        }
    }
}

private struct Condition: Equatable {
    var field: Metric
    var op: String
    var value = ""
    var threshold: Double? {
        let text = value.trimmingCharacters(in: .whitespacesAndNewlines)
        let normalized = Locale.current.decimalSeparator == "," ? text.replacingOccurrences(of: ",", with: ".") : text
        guard let n = Double(normalized), n.isFinite,
              n >= ([Metric.upside, .performance].contains(field) ? -100 : 0),
              n <= 9_007_199_254_740_991 else { return nil }
        if (field == .cost || field == .coverage) && n > 100 { return nil }
        if field == .holdings && n > 1_000_000 { return nil }
        if (field == .holdings || field == .analysts) && n.rounded() != n { return nil }
        return n
    }
    var payload: [String: Any]? {
        guard let threshold else { return nil }
        return ["field": field.rawValue, "op": op, "value": threshold]
    }
    func summary(fund: Bool) -> String {
        let comparison = op == "GTE" ? " ≥ " : " ≤ "
        let formatted = threshold.map { number($0, digits: 8) } ?? value
        return field.name(fund: fund) + comparison + formatted
    }
}

private struct FilterForm: View {
    @Binding var rule: Condition
    let fields: [Metric]
    let fund: Bool
    @Environment(\.dynamicTypeSize) private var type
    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            Menu {
                Picker("Metric", selection: Binding(get: { rule.field }, set: { field in
                    if field != rule.field { rule.field = field; rule.value = "" }
                })) {
                    ForEach(fields, id: \.self) { field in Text(field.name(fund: fund)).tag(field) }
                }
            } label: {
                HStack {
                    Text(rule.field.name(fund: fund)).font(.subheadline.weight(.medium))
                    Spacer()
                    Image(systemName: "chevron.down").font(.caption.weight(.medium)).foregroundStyle(Paint.violet)
                }.frame(minHeight: 44).padding(.horizontal, 12)
                    .background(Paint.violet.opacity(0.07), in: RoundedRectangle(cornerRadius: 11))
            }.buttonStyle(.plain)
            let layout = type > .large ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout(spacing: 10))
            layout {
                Picker("Comparison", selection: $rule.op) {
                    Text("At least").tag("GTE")
                    Text("At most").tag("LTE")
                }.aurynChoice(minimum: 150).frame(minWidth: 150)
                TextField("Threshold", text: $rule.value)
                    .keyboardType(.numbersAndPunctuation).multilineTextAlignment(.trailing)
                    .font(.callout.monospacedDigit()).padding(.horizontal, 10).frame(minHeight: 44)
                    .background(Paint.soft, in: RoundedRectangle(cornerRadius: 10))
                    .accessibilityLabel("Threshold without thousands separators")
            }
        }
    }
}

private struct Matches: Decodable, Sendable {
    struct Item: Decodable, Sendable {
        let ticker: String
        let name: String?
        let currentPrice, marketCap, analystCount, analystTargetUpsidePct: Double?
        let return1Y, volatility30D, expenseRatio, holdingsCount, weightCoveredPct: Double?
        let partial: Bool?
        let changePercent, priceAsOf, lastUpdated: Double?
        var timestamp: Date? {
            // Stock timestamps are milliseconds, fund snapshots are seconds.
            guard let seconds = priceAsOf.map({ $0 / 1000 }) ?? lastUpdated,
                  seconds > 0, seconds <= Date.now.timeIntervalSince1970 else { return nil }
            return Date(timeIntervalSince1970: seconds)
        }
        var date: String? { timestamp?.formatted(date: .abbreviated, time: .omitted) }
        func display(_ metric: Metric) -> String {
            switch metric {
            case .price: return currentPrice.map { number($0, digits: 6) } ?? "—"
            case .cap: return marketCap.map { "$" + boardAmount($0) } ?? "—"
            case .analysts: return analystCount.map { number($0) } ?? "—"
            case .upside: return pct(analystTargetUpsidePct)
            case .performance: return pct(return1Y)
            case .volatility: return volatility30D.map { number($0) + "%" } ?? "—"
            case .cost: return expenseRatio.map { number($0, digits: 5) + "%" } ?? "—"
            case .holdings: return holdingsCount.map { number($0) } ?? "—"
            case .coverage: return weightCoveredPct.map { number($0) + "%" } ?? "—"
            }
        }
    }
    let matched: Int
    let results: [Item]
    let source, retrievedAt: String

    // Compare the actual local dates once per response. Mixed or missing
    // dates must stay with their own rows, even when filtering the list.
    var sharedDate: String? {
        guard let date = results.first?.timestamp,
              let day = Calendar.current.dateInterval(of: .day, for: date) else { return nil }
        for row in results.dropFirst() {
            guard let stamp = row.timestamp, stamp >= day.start, stamp < day.end else { return nil }
        }
        return date.formatted(date: .abbreviated, time: .omitted)
    }
}

private struct CalendarData: Decodable, Sendable {
    struct Event: Decodable, Sendable {
        let ticker, company, date, session: String
        let quarter: String?
        let confirmed, reported: Bool
    }
    let events: [Event]
    let omitted: Int
    let retrievedAt: String
    let preview: Bool
}

private struct Activity: Decodable, Sendable {
    struct Item: Decodable, Sendable {
        let ticker, companyName, latestDate: String
        let latestInsider, latestTitle: String?
        let totalShares, totalValue: Double
        let tradeCount, insiderCount: Int
    }
    let buys, sells: [Item]
    let isPreview: Bool
    let receivedAt: String
    let omitted: Int

    // Keep large Form 4 searches off the UI actor and stop obsolete queries promptly.
    nonisolated func matching(_ query: String, buying: Bool) async throws -> [Item] {
        var found: [Item] = []
        for item in (buying ? buys : sells) {
            try Task.checkCancellation()
            if item.ticker.localizedCaseInsensitiveContains(query) ||
                item.companyName.localizedCaseInsensitiveContains(query) {
                found.append(item)
            }
        }
        return found
    }
}

private struct Brief: Decodable {
    let headline, expandedContent, generatedAt: String?
    let receivedAt: String
}

private struct Mood: Decodable {
    struct Reading: Decodable {
        struct Sector: Decodable {
            let name, phase: String
            let score: Double?
        }
        let score: Double?
        let phase: String
        let sectors: [Sector]
    }
    let isPreview, partial: Bool
    let asOf: String?
    let mood: Reading?
}

struct ScreenerPage: View {
    @EnvironmentObject private var store: Store
    let data: Snapshot
    @State private var tool: MarketTool = .stock
    @Environment(\.dynamicTypeSize) private var type

    var body: some View {
        let choices = MarketTool.allCases.filter { $0.available(data.access.features) }
        let active: MarketTool = choices.contains(tool) ? tool : .stock
        let choice = Binding<MarketTool>(get: { active }, set: { tool = $0 })
        ContentPage(page: active.rawValue) {
            DeskHeading(title: "Screener")
            if data.marketEnabled && data.access.features.overview == true {
                Menu {
                    Picker("Market view", selection: choice) {
                        ForEach(choices, id: \.self) { Label($0.rawValue, systemImage: $0.glyph).tag($0) }
                    }
                } label: {
                    HStack(spacing: 11) {
                        Image(systemName: active.glyph)
                            .font(.body).foregroundStyle(Paint.violet)
                        Text(active.rawValue).font(.body.weight(.medium)).foregroundStyle(Paint.ink)
                        Spacer(minLength: 0)
                        Image(systemName: "chevron.up.chevron.down").font(.footnote).foregroundStyle(Paint.muted)
                    }
                    .padding(.vertical, 4).padding(.horizontal, 16).frame(minHeight: 50)
                    .contentShape(Rectangle())
                    .aurynGlass(cornerRadius: 24, interactive: true)
                }.contentShape(Rectangle()).buttonStyle(.plain).accessibilityLabel("Market view").accessibilityValue(active.rawValue)
                MarketView(tool: active, access: data.access).id(active)
            } else {
                if data.demo { ExampleScreen(data: data) } else { Caption("Market screens are unavailable on this account.") }
            }
            let extras = Module.availableMarkets(data).filter { ["indexes","options"].contains($0.action) }
            if !extras.isEmpty { ToolStrip(tools:extras) }
        }.onChange(of: choices) { _, options in
            if !options.contains(tool) { tool = .stock }
        }
    }
}

private enum Board {
    case tracker(TrackerReply)
    case matches(Matches), dates(CalendarData), trades(Activity), brief(Brief), sentiment(Mood)
}

struct MarketView: View {
    @EnvironmentObject private var store: Store
    let tool: MarketTool
    let access: Access
    @State private var first: Condition
    @State private var second = Condition(field: .cap, op: "GTE")
    @State private var combine = false
    @State private var days: Int
    @State private var earningsView = "calendar"
    @State private var earningsReports: [String: EarningsBoard.Receipt] = [:]
    @State private var sharedDate: String?
    @State private var tracker = "market-session"
    @State private var limit = 20
    @State private var requestToken: UUID?
    @State private var search = ""
    @State private var result: Board?
    @State private var resultID = UUID()
    @State private var filteredIndices: [Int] = []
    @State private var appliedSearch = ""
    private var query: String { search.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var filtering: Bool { !query.isEmpty && appliedSearch != query }
    private var showAll: Bool { query.isEmpty || appliedSearch.isEmpty }
    @State private var runID = 0
    @State private var appliedPreset = false
    @State private var editing = true
    @Environment(\.dynamicTypeSize) private var type
    private var automatic: Bool { store.snapshot?.automaticReports == true }
    private var requestID: String { tracker + "|" + String(days) + "|" + String(runID) }
    @State private var loading = false
    @State private var issue: String?

    init(tool: MarketTool, access: Access) {
        self.tool = tool
        self.access = access
        _first = State(initialValue: Condition(field: tool == .fund ? .cost : .price, op: tool == .fund ? "LTE" : "GTE"))
        _days = State(initialValue: tool == .insider ? 90 : 14)
    }

    private var fields: [Metric] {
        if tool == .fund { return [.cost, .cap, .holdings, .coverage] }
        var list: [Metric] = [.price, .cap]
        if access.features.analysts == true { list += [.analysts, .upside] }
        if access.features.technicals == true { list += [.performance, .volatility] }
        return list
    }
    private var isScreen: Bool { tool == .stock || tool == .fund }
    private func clear() {
        issue = nil
        result = nil
        search = ""
        appliedSearch = ""
        filteredIndices = []
        sharedDate = nil
        resultID = UUID()
        limit = 20
    }
    private func edit<Value>(_ value: Binding<Value>) -> Binding<Value> {
        Binding(get: { value.wrappedValue }, set: { value.wrappedValue = $0; clear() })
    }
    private func run() {
        guard !loading else { return }
        appliedPreset = true
        runID += 1
    }
    private var earningsTabs: some View {
        let titles = ["Upcoming", "Recently reported", "Weekly statistics", "Ranked earnings"]
        let views = ["calendar", "recent", "statistics", "ranked"]
        let columns = Array(repeating: GridItem(.flexible(minimum: 0), spacing: 4), count: type.isAccessibilitySize ? 1 : 2)
        return LazyVGrid(columns: columns, spacing: 3) {
            ForEach(views.indices, id: \.self) { i in
                let selected = earningsView == views[i]
                Button {
                    earningsView = views[i]
                } label: {
                    Text(titles[i]).font(.footnote.weight(selected ? .medium : .regular))
                        .multilineTextAlignment(.center).foregroundStyle(selected ? Paint.violet : Color.primary)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .background(selected ? Paint.violet.opacity(0.09) : .clear, in: RoundedRectangle(cornerRadius: 10))
                        .contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityAddTraits(selected ? .isSelected : [])
            }
        }.padding(3).background(Paint.paper.opacity(0.78), in: RoundedRectangle(cornerRadius: 14))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if tool == .calendar && access.features.news == true {
                earningsTabs
            }
            if tool == .calendar && earningsView != "calendar" && access.features.news == true {
                EarningsBoard(results: $earningsReports, mode: earningsView).id(earningsView)
            } else { standardBoard }
        }
    }

    private func preset(_ title: String, _ label: String, _ metric: Metric, _ op: String, _ value: String, _ color: Color) -> some View {
        let template = Condition(field: metric, op: op, value: value)
        let chosen = first == template && !combine
        return Button {
            if !chosen { clear() }
            first = template
            combine = false
            editing = false
            run()
        } label: {
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text(title).font(.footnote).foregroundStyle(Paint.muted)
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 3)
                    Image(systemName: chosen ? "checkmark" : "arrow.up.right")
                        .font(.caption.weight(.medium)).foregroundStyle(color).accessibilityHidden(true)
                }
                Text(label).font(.system(.headline, design: .rounded, weight: .medium))
                    .monospacedDigit().foregroundStyle(color)
            }.multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 9).padding(.horizontal, 11)
                .background(color.opacity(chosen ? 0.11 : 0), in: RoundedRectangle(cornerRadius: 13))
                .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityIdentifier("preset." + title).accessibilityAddTraits(chosen ? .isSelected : [])
    }
    private var shortcuts: some View {
        let stacked = type > .large
        let layout = stacked ? AnyLayout(VStackLayout(spacing: 3)) : AnyLayout(HStackLayout(spacing: 3))
        return layout {
            if tool == .fund {
                preset("Expense ratio", "≤ 0.1%", .cost, "LTE", "0.1", Paint.green)
                ruleDivider(stacked)
                preset("Holdings", "≥ 100", .holdings, "GTE", "100", Paint.violet)
            } else {
                preset("Quote price", "≤ 50", .price, "LTE", "50", Paint.green)
                ruleDivider(stacked)
                preset("Market cap", "≥ $10B", .cap, "GTE", "10000000000", Paint.violet)
            }
        }.padding(4)
            .background(LinearGradient(colors: [Paint.green.opacity(0.065), Paint.violet.opacity(0.07)],
                                       startPoint: .leading, endPoint: .trailing),
                        in: RoundedRectangle(cornerRadius: 17))
    }

    @ViewBuilder private func ruleDivider(_ stacked: Bool) -> some View {
        if stacked { Rectangle().fill(Paint.hairline).frame(height: 1).padding(.horizontal, 10) }
        else { Rectangle().fill(Paint.hairline).frame(width: 1, height: 35) }
    }

    private var conditions: some View {
        VStack(alignment: .leading, spacing: 10) {
            if !automatic { Caption("Each preset or custom screen counts toward your research limit.") }
            shortcuts
            if editing || (result == nil && !loading) {
                Surface(inset: 13, gap: 9) {
                    HStack {
                        Text("Custom screen").font(.body.weight(.medium)).foregroundStyle(Paint.ink)
                            .accessibilityAddTraits(.isHeader)
                        if result != nil {
                            Spacer(minLength: 4)
                            Button("Done") { editing = false }.font(.footnote.weight(.medium)).frame(minHeight: 44)
                        }
                    }
                    FilterForm(rule: edit($first), fields: fields, fund: tool == .fund)
                    Toggle("Add a second condition", isOn: edit($combine)).font(.subheadline).frame(minHeight: 44)
                    if combine {
                        FilterForm(rule: edit($second), fields: fields, fund: tool == .fund)
                    }
                    Caption("Includes tracked securities with data for every condition.")
                    if loading {
                        WaitingLine("Running screen").frame(minHeight: 44)
                    } else {
                        Button("Run screen", action: run).buttonStyle(SolidAction())
                    }
                }
            } else {
                Button { editing = true } label: {
                    HStack(spacing: 10) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(first.summary(fund: tool == .fund))
                            if combine { Text(second.summary(fund: tool == .fund)) }
                        }.font(.footnote.monospacedDigit()).foregroundStyle(Paint.ink)
                        Spacer()
                        Label("Edit", systemImage: "slider.horizontal.3").font(.footnote.weight(.medium))
                    }.multilineTextAlignment(.leading).frame(minHeight: 44).contentShape(Rectangle())
                }.buttonStyle(.plain)
            }
        }
    }
    private var boardHasPicker: Bool {
        tool == .tracker || tool == .calendar || tool == .insider
    }

    @ViewBuilder private var boardPicker: some View {
        if tool == .tracker {
            Picker("Board", selection: edit($tracker)) {
                ForEach(TrackerReply.ids, id: \.self) { id in
                    Text(TrackerReply.name(id)).tag(id)
                }
            }.pickerStyle(.menu).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        } else {
            Picker("Window", selection: edit($days)) {
                ForEach(tool == .insider ? [30, 90] : [7, 14, 30], id: \.self) { n in
                    Text("\(tool == .insider ? "Past" : "Next") \(n) days").tag(n)
                }
            }.aurynChoice(minimum: tool == .insider ? 211 : 284)
                .frame(maxWidth: .infinity)
        }
    }

    @ViewBuilder private var boardControls: some View {
        if boardHasPicker {
            HStack(spacing: 8) {
                boardPicker.disabled(loading)
                if result != nil || loading || (automatic && issue == nil) {
                    BoardRefresh(busy: loading, name: tool.rawValue, action: run)
                }
            }
        }
        if !automatic { Caption("Each request counts toward your research limit.") }
        if result == nil {
            if loading && !boardHasPicker {
                WaitingLine("Loading results").frame(minHeight: 44)
            } else if !loading && (!automatic || issue != nil) {
                Button(issue == nil ? "Show results" : "Retry", action: run).buttonStyle(SolidAction())
            }
        }
    }

    private func receipt(_ text: String) -> some View {
        HStack(spacing: 8) {
            Caption(text).frame(maxWidth: .infinity, alignment: .leading)
            BoardRefresh(busy: loading, name: tool.rawValue, action: run)
        }
    }

    private var standardBoard: some View {
        VStack(alignment: .leading, spacing: tool == .insider ? 6 : 12) {
            if isScreen {
                conditions.disabled(loading)
                if loading && !editing { WaitingLine("Running screen") }
            } else {
                boardControls
            }
            if let issue {
                if isScreen && !editing && result != nil { RetryLine(message: issue, action: run) }
                else { Caption(issue) }
            }
            if let result { rows(result) }
        }
        .task(id: resultID.uuidString + query) {
            if let result { await filter(result, term: query, revision: resultID) }
        }
        .onChange(of: search) { _, _ in limit = 20 }
        .task(id:requestID) {
            if isScreen {
                guard appliedPreset else { return }
                appliedPreset = false
            } else if !appliedPreset && (!automatic || result != nil) { return }
            else { appliedPreset = false }
            await read()
        }
    }

    private func read() async {
        guard !Task.isCancelled else { return }
        // A cancelled task can outlive its tab. Only the newest request owns the spinner.
        let token = UUID()
        requestToken = token
        // Edits clear incompatible results. A refresh keeps the matching
        // board and its local search on screen, even if the request fails.
        issue = nil
        loading = true
        defer { if requestToken == token { loading = false } }
        do {
            let board: Board
            switch tool {
            case .fund, .stock:
                guard var payload = first.payload, fields.contains(first.field) else {
                    issue = "Enter a valid threshold for the first metric."
                    return
                }
                if combine {
                    guard let input = second.payload, fields.contains(second.field) else {
                        issue = "Enter a valid threshold for the second metric."
                        return
                    }
                    if first.field == second.field, let a = first.threshold, let b = second.threshold {
                        guard first.op != second.op, first.op == "GTE" ? a <= b : b <= a else {
                            issue = "Use one minimum and one maximum for the same metric. The minimum can’t exceed the maximum."
                            return
                        }
                    }
                    payload["second"] = input
                }
                let body = try JSONSerialization.data(withJSONObject: payload)
                board = .matches(try await store.request(tool == .fund ? "etf-screener" : "stock-screener", body: body))
            case .tracker:
                let answer: TrackerReply = try await store.request("market-trackers", ["id": tracker])
                guard answer.data.id == tracker else { throw RequestFailure(code: 502) }
                board = .tracker(answer)
            case .calendar: board = .dates(try await store.request("global-earnings", ["days": String(days)]))
            case .insider: board = .trades(try await store.request("market-insider", ["days": String(days)]))
            case .summary: board = .brief(try await store.request("market-summary"))
            case .mood: board = .sentiment(try await store.request("market-mood", ["kind": "mood"]))
            }
            try Task.checkCancellation()
            guard requestToken == token else { return }
            filteredIndices = []
            appliedSearch = ""
            resultID = token
            if case .matches(let answer) = board { sharedDate = answer.sharedDate }
            result = board
            if isScreen { editing = false }
        } catch { if !Task.isCancelled && requestToken == token { issue = failureText(error) } }
    }

    @ViewBuilder private func rows(_ board: Board) -> some View {
        switch board {
        case .tracker(let response): TrackerPanel(reply: response)
        case .matches(let answer):
            screenResults(answer)
        case .dates(let results):
            Caption((results.preview ? "Preview · " : "") + "Retrieved " + stampText(results.retrievedAt))
            Caption("Selected companies · Dates can change" + (results.omitted > 0 ? " · \(results.omitted) omitted" : ""))
            if results.events.count > 6 || !search.isEmpty {
                SearchField(term: $search, prompt: "Filter companies")
            }
            let count = showAll ? results.events.count : filteredIndices.count
            if filtering && count == 0 { WaitingLine("Filtering companies") }
            else if count == 0 { Caption("No matching earnings in this window.") }
            LazyVStack(alignment: .leading, spacing: 10) {
                let positions = showAll ? Array(results.events.indices.prefix(limit)) : Array(filteredIndices.prefix(limit))
                ForEach(positions, id: \.self) { i in
                    let item = results.events[i]
                    TickerButton(symbol: item.ticker) {
                        VStack(alignment: .leading, spacing: 4) {
                            Divider().padding(.bottom, 6)
                            let layout = type > .large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 3))
                                                       : AnyLayout(HStackLayout(spacing: 7))
                            layout {
                                TickerIdentity(symbol: item.ticker)
                                if let quarter = item.quarter, !quarter.isEmpty { Kicker(title: quarter) }
                                if type <= .large { Spacer(minLength: 0) }
                                Kicker(title: stampText(item.date), color: Paint.green).monospacedDigit()
                            }
                            if !item.company.isEmpty && item.company != item.ticker {
                                Text(verbatim: item.company).font(.footnote).foregroundStyle(Paint.muted)
                                    .multilineTextAlignment(.leading)
                            }
                            let session = item.session.replacingOccurrences(of: "_", with: " ").trimmingCharacters(in: .whitespaces)
                            let status = item.reported ? "Reported" : item.confirmed ? "Confirmed" : "Estimated"
                            Kicker(title: session.isEmpty ? status : session + " · " + status,
                                   color: item.confirmed || item.reported ? Paint.violet : Paint.muted)
                        }
                    }
                }
            }.id(resultID).allowsHitTesting(!filtering).accessibilityHidden(filtering)
            if !filtering { moreResults(count) }
        case .trades(let activity):
            InsiderResults(activity: activity)
        case .brief(let report):
            receipt("AI commentary · Generated " + stampText(report.generatedAt) + " · Verify with original reporting.")
            Text(report.headline ?? "No headline available.").font(.headline.weight(.medium))
            if let detail = report.expandedContent {
                DisclosureGroup("Session analysis") {
                    Text(detail).font(.subheadline).padding(.top, 10).textSelection(.enabled)
                }
            }
            Caption("Received " + stampText(report.receivedAt))
        case .sentiment(let value):
            receipt((value.isPreview ? "Preview · " : "") + (value.partial ? "Partial · " : "") + stampText(value.asOf))
            if let mood = value.mood {
                let scoreLabel = mood.score.map { " · " + number($0) + "/100" } ?? ""
                Text(mood.phase + scoreLabel).font(.title3.weight(.medium))
                if let score = mood.score, (0...100).contains(score) {
                    ProgressView(value: score, total: 100).tint(Paint.violet).accessibilityHidden(true)
                }
                ForEach(mood.sectors.indices, id: \.self) { index in
                    let sector = mood.sectors[index]
                    Divider()
                    let scoreText = sector.score.map { " · " + number($0) } ?? ""
                    ValueLine(sector.name, sector.phase + scoreText)
                    if let score = sector.score, (0...100).contains(score) {
                        ProgressView(value: score, total: 100).tint(Paint.green).accessibilityHidden(true)
                    }
                }
            } else { Caption("Market mood unavailable for this period.") }
        }
    }

    @ViewBuilder private func moreResults(_ count: Int) -> some View {
        if count > limit {
            Button("Show \(min(count - limit, 20)) more · \(limit) of \(count)") { limit += 20 }
                .font(.subheadline.weight(.medium)).frame(maxWidth: .infinity, minHeight: 44)
        }
    }

    private func screenResults(_ answer: Matches) -> some View {
        let count = showAll ? answer.results.count : filteredIndices.count
        return VStack(alignment: .leading, spacing: 9) {
            VStack(alignment: .leading, spacing: 3) {
                Text(filtering ? "Filtering companies…" : "\(count) of \(answer.matched) matches")
                    .font(.body.weight(.medium)).monospacedDigit().foregroundStyle(Paint.ink)
                    .accessibilityAddTraits(.isHeader).accessibilityIdentifier("screen.matches")
                if let sharedDate {
                    Caption("As of " + sharedDate + " · Retrieved " + stampText(answer.retrievedAt))
                } else {
                    Caption("Retrieved " + stampText(answer.retrievedAt))
                }
            }
            if answer.results.count < answer.matched {
                Caption("Search covers the first \(answer.results.count) results. Narrow your filters to see other matches.")
            }
            if answer.results.count > 6 || !search.isEmpty {
                SearchField(term: $search, prompt: "Filter these results")
            }
            if !filtering && count == 0 { Caption(query.isEmpty ? "Try a broader threshold." : "No matching names or symbols.") }
            if count > 0 && type <= .large {
                HStack(alignment: .firstTextBaseline, spacing: 0) {
                    Text(tool == .fund ? "ETF" : "Stock")
                    Spacer()
                    Text(first.field.name(fund: tool == .fund)).multilineTextAlignment(.trailing)
                    if capInScreen { Color.clear.frame(width: 44, height: 1) }
                }.font(.caption.weight(.medium)).foregroundStyle(Paint.muted).padding(.top, 3)
            }
            LazyVStack(alignment: .leading, spacing: 0) {
                let positions = showAll ? Array(answer.results.indices.prefix(limit)) : Array(filteredIndices.prefix(limit))
                ForEach(positions, id: \.self) { i in
                    let item = answer.results[i]
                    VStack(spacing: 0) {
                        Divider()
                        HStack(spacing: 0) {
                            TickerButton(symbol: item.ticker) {
                                match(item).padding(.vertical, 8).frame(minHeight: 48)
                            }
                            if capInScreen {
                                if let cap = item.marketCap {
                                    ExactMarketAmount(symbol: item.ticker, label: Metric.cap.name(fund: tool == .fund), amount: cap)
                                } else if type <= .large {
                                    Color.clear.frame(width: 44, height: 1).accessibilityHidden(true)
                                }
                            }
                        }
                    }
                }
            }.id(resultID).allowsHitTesting(!filtering).accessibilityHidden(filtering)
            if !filtering { moreResults(count) }
        }
    }

    private var capInScreen: Bool { first.field == .cap || (combine && second.field == .cap) }

    private func match(_ item: Matches.Item) -> some View {
        let fund = tool == .fund
        let value = item.display(first.field)
        let stacked = type > .large || value.count > 13 || item.ticker.count > 7
        let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 5))
                             : AnyLayout(HStackLayout(alignment: .top, spacing: 9))
        let date = sharedDate == nil ? item.date : nil
        return VStack(alignment: .leading, spacing: 5) {
            layout {
                HStack(spacing: 8) {
                    CompanyMark(symbol: item.ticker, size: 36)
                    VStack(alignment: .leading, spacing: 3) {
                        TickerIdentity(symbol: item.ticker)
                        if let name = item.name ?? store.quote(for: item.ticker)?.company?.name,
                           !name.isEmpty, name != item.ticker {
                            Text(name).font(.caption).foregroundStyle(Paint.muted).lineLimit(type.isAccessibilitySize ? nil : 2)
                        }
                    }
                }.frame(maxWidth: .infinity, alignment: .leading)
                VStack(alignment: stacked ? .leading : .trailing, spacing: 3) {
                    ReadingValue(value: value).font(.system(.body, design: .rounded, weight: .medium))
                        .monospacedDigit().foregroundStyle(Paint.ink)
                        .accessibilityLabel(first.field.name(fund: fund) + " " + value)
                    if stacked {
                        Text(first.field.name(fund: fund)).font(.caption).foregroundStyle(Paint.muted)
                    }
                    if !stacked, let change = item.changePercent {
                        dayChange(change)
                    }
                }.layoutPriority(1)
            }
            if combine && second.field != first.field {
                ValueLine(second.field.name(fund: fund), item.display(second.field))
            }
            if item.partial == true { Caption("Partial coverage") }
            if let date {
                Text(date).font(.caption).foregroundStyle(Paint.muted).padding(.leading, stacked ? 0 : 40)
            }
            if stacked, let change = item.changePercent { dayChange(change) }
        }.multilineTextAlignment(.leading)
    }

    private func dayChange(_ change: Double) -> some View {
        DeltaChip(value: change).accessibilityLabel("Day change " + pct(change))
    }

    // Keep original offsets for row-local state, including exact-value popovers.
    // Only rerun the search for a new result or term, never on a page expansion.
    private func filter(_ board: Board, term: String, revision: UUID) async {
        if term.isEmpty {
            if !appliedSearch.isEmpty && !Task.isCancelled && revision == resultID && query.isEmpty {
                appliedSearch = ""
                filteredIndices = []
            }
            return
        }
        guard appliedSearch != term else { return }
        let indices: [Int]
        switch board {
        case .matches(let answer):
            indices = await Self.matching(answer.results, term: term) { ($0.ticker, $0.name ?? "") }
        case .dates(let dates):
            indices = await Self.matching(dates.events, term: term) { ($0.ticker, $0.company) }
        default: return
        }
        guard !Task.isCancelled, revision == resultID, term == query else { return }
        filteredIndices = indices
        appliedSearch = term
    }

    nonisolated private static func matching<Row: Sendable>(
        _ rows: [Row], term: String, fields: @Sendable (Row) -> (String, String)
    ) async -> [Int] {
        var indices: [Int] = []
        for i in rows.indices {
            if Task.isCancelled { return [] }
            let (ticker, name) = fields(rows[i])
            if ticker.localizedCaseInsensitiveContains(term) || name.localizedCaseInsensitiveContains(term) {
                indices.append(i)
            }
        }
        return indices
    }
}

// These lists return USD and whole share counts. Keep raw values for inspection.
private func boardAmount(_ amount: Double) -> String {
    let magnitude = abs(amount)
    if magnitude < 1_000 { return number(amount, digits: magnitude < 1 ? 6 : 2) }
    let scales: [(Double, String)] = [(1e12, "T"), (1e9, "B"), (1e6, "M"), (1e3, "K")]
    for (divisor, suffix) in scales where magnitude >= divisor {
        let scaled = amount / divisor
        if abs(scaled) >= 999.995 && divisor < 1e12 {
            return boardAmount((amount < 0 ? -1.0 : 1.0) * divisor * 1000)
        }
        return number(scaled) + suffix
    }
    return number(amount)
}

private struct ExactMarketAmount: View {
    let symbol: String
    let label: String
    let amount: Double
    @State private var expanded = false

    var body: some View {
        Button { expanded = true } label: {
            Image(systemName: "info.circle").foregroundStyle(Paint.violet)
                .frame(width: 44, height: 44).contentShape(Rectangle())
        }.buttonStyle(.plain)
            .accessibilityLabel("Exact " + label + " for " + symbol)
            .accessibilityValue(money(amount, detail: true))
            .popover(isPresented: $expanded) {
                VStack(alignment: .leading, spacing: 8) {
                    Text(symbol + " · " + label).font(.footnote).foregroundStyle(Paint.muted)
                    Text(money(amount, detail: true)).font(.body.monospacedDigit()).textSelection(.enabled)
                }.padding().presentationCompactAdaptation(.popover)
            }
    }
}

private struct InsiderResults: View {
    let activity: Activity
    @State private var buys = true
    @State private var search = ""
    @State private var limit = 20
    @Environment(\.dynamicTypeSize) private var type

    private struct Filter: Equatable {
        let receipt: String
        let buying: Bool
        let query: String
    }
    @State private var filtered: [Activity.Item] = []
    @State private var applied: Filter?

    var body: some View {
        let filter = Filter(receipt: activity.receivedAt, buying: buys,
                            query: search.trimmingCharacters(in: .whitespacesAndNewlines))
        let waiting = !filter.query.isEmpty && applied != filter
        let previous = applied?.receipt == filter.receipt && applied?.buying == filter.buying
        // Keep the current rows in place while typing. Never mix a different window or direction.
        let list = !filter.query.isEmpty && previous ? filtered : (buys ? activity.buys : activity.sells)
        VStack(alignment: .leading, spacing: 8) {
            Picker("Reported activity", selection: $buys) {
                Text("Buying").tag(true)
                Text("Selling").tag(false)
            }.aurynChoice(minimum: 171)
            Caption((activity.isPreview ? "Preview · " : "") + "Form 4 totals · " + stampText(activity.receivedAt))
            if !buys { Caption("Sales include transfers to the issuer and exclude tax withholding.") }
            if activity.omitted > 0 { Caption("\(activity.omitted) omitted") }
            SearchField(term: $search, prompt: "Filter companies")
            if waiting && list.isEmpty {
                WaitingLine("Filtering companies").frame(minHeight: 44)
            } else if list.isEmpty {
                Caption("No matching activity in this window.")
            } else if type <= .large {
                HStack(spacing: 6) {
                    Text("Company").frame(maxWidth: .infinity, alignment: .leading)
                    Text("Shares").frame(width: 73, alignment: .trailing)
                    Text("Value ($)").frame(width: 82, alignment: .trailing)
                }.padding(.trailing, 44).padding(.top, 4).font(.caption.weight(.medium)).foregroundStyle(Paint.muted)
            }
            LazyVStack(spacing: 0) {
                ForEach(list.prefix(limit), id: \.ticker) { item in
                    InsiderResultRow(item: item)
                }
            }.id(buys).allowsHitTesting(!waiting).accessibilityHidden(waiting)
            if !waiting && list.count > limit {
                Button("Show \(min(list.count - limit, 20)) more · \(limit) of \(list.count)") { limit += 20 }
                    .font(.subheadline.weight(.medium)).frame(maxWidth: .infinity, minHeight: 44)
            }
        }
        .onChange(of: search) { _, _ in limit = 20 }
        .onChange(of: buys) { _, _ in limit = 20 }
        .task(id: filter) {
            if filter.query.isEmpty { applied = nil; filtered = []; return }
            guard applied != filter else { return }
            do {
                let result = try await activity.matching(filter.query, buying: filter.buying)
                try Task.checkCancellation()
                filtered = result
                applied = filter
            } catch { /* A newer filter superseded this one. */ }
        }
    }
}

private struct InsiderResultRow: View {
    let item: Activity.Item
    @State private var expanded = false
    @Environment(\.dynamicTypeSize) private var type

    private var company: String {
        let name = item.companyName.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleaned = name.hasSuffix(" /NEW/") ? String(name.dropLast(6)) : name
        guard cleaned == cleaned.uppercased() else { return cleaned }
        return cleaned.split(separator: " ").map { part in
            part.filter { $0.isLetter }.count <= 3 ? String(part) : part.capitalized
        }.joined(separator: " ")
    }

    var body: some View {
        let shares = boardAmount(item.totalShares)
        let value = "$" + boardAmount(item.totalValue)
        let name = company
        VStack(alignment: .leading, spacing: 0) {
            Divider()
            HStack(spacing: 0) {
                TickerButton(symbol: item.ticker) {
                    VStack(alignment: .leading, spacing: 3) {
                        if type <= .large && item.ticker.count <= 6 {
                            HStack(spacing: 6) {
                                Text(item.ticker).foregroundStyle(Paint.violet)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                Text(shares).fontWeight(.regular).foregroundStyle(Paint.muted)
                                    .frame(width: 73, alignment: .trailing)
                                Text(value).foregroundStyle(Paint.ink).frame(width: 82, alignment: .trailing)
                            }.font(.subheadline.weight(.medium)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.8)
                        } else {
                            Text(item.ticker).font(.subheadline.weight(.medium)).foregroundStyle(Paint.violet)
                            ValueLine("Shares", shares)
                            ValueLine("Value (USD)", value)
                        }
                        if !name.isEmpty && name != item.ticker {
                            Text(name).font(.caption).foregroundStyle(Paint.muted)
                                .multilineTextAlignment(.leading).lineLimit(expanded || type.isAccessibilitySize ? nil : 2)
                        }
                    }.padding(.vertical, 10)
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel(item.ticker + ", " + item.companyName)
                        .accessibilityValue(number(item.totalShares) + " shares, " + money(item.totalValue, detail: true))
                }
                Button { expanded.toggle() } label: {
                    Image(systemName: expanded ? "chevron.up" : "chevron.down")
                        .font(.caption.weight(.medium)).foregroundStyle(expanded ? Paint.violet : Paint.muted)
                        .frame(width: 44, height: 44).contentShape(Rectangle())
                }.buttonStyle(.plain)
                    .accessibilityLabel("Reported activity for " + item.ticker)
                    .accessibilityValue(expanded ? "Expanded" : "Collapsed")
            }
            if expanded {
                VStack(alignment: .leading, spacing: 6) {
                    let exactShares = number(item.totalShares)
                    let exactValue = money(item.totalValue, detail: true)
                    if exactShares != shares { ValueLine("Shares", exactShares) }
                    if exactValue != value { ValueLine("Value (USD)", exactValue) }
                    ValueLine("Insiders", String(item.insiderCount))
                    ValueLine("Trades", String(item.tradeCount))
                    ValueLine("Latest transaction", stampText(item.latestDate))
                    if let insider = item.latestInsider, !insider.isEmpty { ValueLine("Latest insider", insider) }
                    if let title = item.latestTitle, !title.isEmpty { ValueLine("Role", title) }
                }.padding(.leading, 12).overlay(alignment: .leading) {
                    Capsule().fill(Paint.violet.opacity(0.23)).frame(width: 2)
                }.padding(.bottom, 12).textSelection(.enabled)
            }
        }
    }
}

private struct TrackerReply: Decodable {
    static let ids = ["market-session", "market-heatmap", "sentiment-movers", "sentiment-leaderboard",
                      "media-darlings", "reddit-picks", "trending-products", "institution-concentration",
                      "institution-aum", "hedge-fund-reported-returns", "data-center-moratoriums"]
    static func name(_ id: String) -> String {
        if id == "market-heatmap" { return "S&P 500 prices" }
        if id == "institution-aum" { return "Institutional assets" }
        return id.replacingOccurrences(of: "-", with: " ").capitalized
    }

    enum Reading: Decodable {
        case amount(Double), text(String)
        init(from decoder: Decoder) throws {
            let container = try decoder.singleValueContainer()
            if let amount = try? container.decode(Double.self) { self = .amount(amount) }
            else { self = .text(try container.decode(String.self)) }
        }
    }
    struct Field: Decodable {
        let label: String
        let unit, asOf, note, period: String?
        let value: Reading?
        let flags: [String]

        var display: String {
            guard let value else { return "—" }
            switch value {
            case .text(let text): return text + (unit.map { " " + $0 } ?? "")
            case .amount(let amount):
                if unit == "usd" { return money(amount, detail: abs(amount) < 1) }
                if unit == "percent" { return number(amount, digits: 3) + "%" }
                return number(amount, digits: 5) + (unit.map { " " + $0 } ?? "")
            }
        }
        var context: String {
            let pieces: [String?] = [period, asOf.map { stampText($0) }, note]
            var used = Set<String>()
            let parts = pieces.compactMap { $0 } + flags
            return parts.filter { !$0.isEmpty && used.insert($0).inserted }.joined(separator: " · ")
        }
    }
    struct Row: Decodable, Identifiable {
        let id, name: String
        let researchSymbol, category: String?
        let metrics: [Field]
    }
    struct BoardData: Decodable {
        let id, name, description: String
        let asOf: String?
        let preview, limited: Bool
        let withheld: [String]
        let headline: [Field]
        let rows: [Row]
    }
    let data: BoardData
    let retrievedAt, source: String
}

private struct TrackerPanel: View {
    let reply: TrackerReply
    @State private var search = ""
    @State private var limit = 20

    private var rows: [TrackerReply.Row] {
        guard !search.isEmpty else { return reply.data.rows }
        let term = search.trimmingCharacters(in: .whitespacesAndNewlines)
        if term.isEmpty { return reply.data.rows }
        return reply.data.rows.filter { row in
            row.name.localizedCaseInsensitiveContains(term)
                || row.researchSymbol?.localizedCaseInsensitiveContains(term) == true
                || row.category?.localizedCaseInsensitiveContains(term) == true
        }
    }
    var body: some View {
        let data = reply.data
        let filtered = rows
        LazyVStack(alignment: .leading, spacing: 9) {
            SectionTitle(data.name)
            if !data.description.isEmpty { Caption(data.description) }
            if let date = data.asOf, !date.isEmpty {
                Caption("As of " + stampText(date))
            } else { Caption("Retrieved " + stampText(reply.retrievedAt)) }
            if data.preview || data.limited { Caption("Preview · Partial coverage") }
            if !data.withheld.isEmpty { Caption("Withheld · " + data.withheld.joined(separator: ", ")) }
            let highlights = data.headline.filter { $0.value != nil || !$0.context.isEmpty }
            values(highlights)
            if data.rows.count > 6 || !search.isEmpty { SearchField(term: $search, prompt: "Filter tracker rows") }
            if filtered.isEmpty && !data.rows.isEmpty { Caption("No matching rows.") }
            else if data.rows.isEmpty && highlights.isEmpty { Caption("No readings for this period.") }
            ForEach(filtered.prefix(limit)) { row in
                VStack(alignment: .leading, spacing: 5) {
                    Divider()
                    if let symbol = row.researchSymbol, validTicker(symbol) {
                        CompanyLine(symbol: symbol, subtitle: row.name)
                    } else {
                        Text(row.name).font(.subheadline.weight(.medium))
                    }
                    if let category = row.category, !category.isEmpty, category != row.name { Caption(category) }
                    let fields = row.metrics.filter { $0.value != nil || !$0.context.isEmpty }
                    values(Array(fields.prefix(2)))
                    if fields.count > 2 {
                        DisclosureGroup("More measures (\(fields.count - 2))") {
                            values(Array(fields.dropFirst(2)))
                        }
                    }
                }
            }
            if filtered.count > limit { Button("Show more rows") { limit += 20 }.frame(minHeight: 44) }
        }.onChange(of: search) { _, _ in limit = 20 }
    }

    @ViewBuilder private func values(_ fields: [TrackerReply.Field]) -> some View {
        ForEach(fields.indices, id: \.self) { i in
            let field = fields[i]
            ValueLine(field.label, field.display)
            let context = field.context
            if !context.isEmpty { Caption(context) }
        }
    }
}
