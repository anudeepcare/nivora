import SwiftUI

enum MarketTool: String, CaseIterable {
    case stock = "Stock screener", fund = "ETF screener", calendar = "Earnings calendar"
    case insider = "Insider activity", summary = "Market summary", mood = "Market mood"

    case tracker = "Market trackers"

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
    var payload: [String: Any]? {
        let text = value.trimmingCharacters(in: .whitespacesAndNewlines)
        let normalized = Locale.current.decimalSeparator == "," ? text.replacingOccurrences(of: ",", with: ".") : text
        guard let n = Double(normalized), n.isFinite,
              n >= ([Metric.upside, .performance].contains(field) ? -100 : 0),
              n <= 9_007_199_254_740_991 else { return nil }
        if (field == .cost || field == .coverage) && n > 100 { return nil }
        if field == .holdings && n > 1_000_000 { return nil }
        if (field == .holdings || field == .analysts) && n.rounded() != n { return nil }
        return ["field": field.rawValue, "op": op, "value": n]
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
                Picker("Metric", selection: $rule.field) {
                    ForEach(fields, id: \.self) { field in Text(field.name(fund: fund)).tag(field) }
                }
            } label: {
                HStack {
                    Text(rule.field.name(fund: fund)).font(.subheadline.bold())
                    Spacer()
                    Image(systemName: "chevron.down").font(.caption.bold()).foregroundStyle(Paint.violet)
                }.frame(minHeight: 44).padding(.horizontal, 12)
                    .background(Paint.violet.opacity(0.07), in: RoundedRectangle(cornerRadius: 11))
            }.buttonStyle(.plain)
            let layout = type > .large ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout(spacing: 10))
            layout {
                Picker("Comparison", selection: $rule.op) {
                    Text("At least").tag("GTE")
                    Text("At most").tag("LTE")
                }.pickerStyle(.segmented).frame(minWidth: 150)
                TextField("Threshold", text: $rule.value)
                    .keyboardType(.numbersAndPunctuation).multilineTextAlignment(.trailing)
                    .font(.callout.monospacedDigit()).padding(.horizontal, 10).frame(minHeight: 44)
                    .background(Paint.soft, in: RoundedRectangle(cornerRadius: 10))
                    .accessibilityLabel("Threshold without thousands separators")
            }
        }
    }
}

private struct Matches: Decodable {
    struct Item: Decodable {
        let ticker: String
        let name: String?
        let currentPrice, marketCap, analystCount, analystTargetUpsidePct: Double?
        let return1Y, volatility30D, expenseRatio, holdingsCount, weightCoveredPct: Double?
        let partial: Bool?
        func display(_ metric: Metric) -> String {
            switch metric {
            case .price: return currentPrice.map { number($0, digits: 6) } ?? "—"
            case .cap: return marketCap.map { money($0) } ?? "—"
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
}

private struct CalendarData: Decodable {
    struct Event: Decodable {
        let ticker, company, date, session: String
        let quarter: String?
        let confirmed, reported: Bool
    }
    let events: [Event]
    let omitted: Int
    let retrievedAt: String
    let preview: Bool
}

private struct Activity: Decodable {
    struct Item: Decodable {
        let ticker, companyName, latestDate: String
        let totalShares, totalValue: Double
        let tradeCount, insiderCount: Int
    }
    let buys, sells: [Item]
    let isPreview: Bool
    let receivedAt: String
    let omitted: Int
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

    var body: some View {
        ContentPage {
            HStack {
                TitleBar(name: "Screener")
                Spacer()
                if data.marketEnabled { Shortcut(module: .discovery, title:"Radar") }
            }
            if data.marketEnabled && data.access.features.overview == true {
                Menu {
                    Picker("Market view", selection: $tool) {
                        ForEach(MarketTool.allCases.filter { $0.available(data.access.features) }, id: \.self) { Text($0.rawValue).tag($0) }
                    }
                } label: {
                    PrismPanel(inset: 15) {
                        HStack(spacing: 12) {
                            Image(systemName: tool == .fund ? "square.stack.3d.up.fill" : "slider.horizontal.3")
                                .font(.title3.bold()).foregroundStyle(Paint.mint)
                            Text(tool.rawValue).font(.headline)
                            Spacer()
                            Image(systemName: "chevron.down.circle.fill").font(.title2).foregroundStyle(Paint.onInk)
                        }.frame(minHeight: 30)
                    }
                }.buttonStyle(.plain)
                if tool.available(data.access.features) {
                    MarketView(tool: tool, access: data.access).id(tool)
                } else { Caption("This market view isn’t included in your current plan.") }
            } else {
                if data.demo { ExampleScreen(data: data) } else { Caption("Market screens are unavailable on this account.") }
            }
            let extras = Module.availableMarkets(data).filter { ["indexes","options"].contains($0.action) }
            if !extras.isEmpty { ToolStrip(tools:extras) }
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
    @State private var tracker = "market-session"
    @State private var buys = true
    @State private var search = ""
    @State private var result: Board?
    @State private var runID = 0
    @State private var appliedPreset = false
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
    private func clear() { issue = nil; result = nil; search = "" }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if tool == .calendar && access.features.news == true {
                Picker("Earnings view", selection: $earningsView) {
                    Text("Upcoming").tag("calendar")
                    Text("Recently reported").tag("recent")
                    Text("Weekly statistics").tag("statistics")
                    Text("Ranked earnings").tag("ranked")
                }.pickerStyle(.menu).font(.headline).frame(minHeight: 44)
            }
            if tool == .calendar && earningsView != "calendar" && access.features.news == true {
                EarningsBoard(mode: earningsView).id(earningsView)
            } else { standardBoard }
        }
    }

    private func preset(_ title: String, _ label: String, _ metric: Metric, _ op: String, _ value: String, _ color: Color) -> some View {
        let template = Condition(field: metric, op: op, value: value)
        let chosen = first == template && !combine
        return Button {
            first = template
            combine = false
            appliedPreset = true
            runID += 1
        } label: {
            VStack(alignment: .leading, spacing: 5) {
                Text(title).font(.footnote.weight(.medium)).foregroundStyle(.secondary)
                Text(label).font(.headline.monospacedDigit()).foregroundStyle(color)
            }.multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading).padding(12)
                .background(Paint.paper, in: RoundedRectangle(cornerRadius: 13))
                .overlay(RoundedRectangle(cornerRadius: 13).strokeBorder(chosen ? color : Color.clear))
        }.buttonStyle(.plain).accessibilityIdentifier("preset." + title).accessibilityAddTraits(chosen ? .isSelected : [])
    }
    private var shortcuts: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 122), spacing: 10)], spacing: 10) {
            if tool == .fund {
                preset("Expense ratio", "≤ 0.1%", .cost, "LTE", "0.1", Paint.green)
                preset("Holdings", "≥ 100", .holdings, "GTE", "100", Paint.violet)
            } else {
                preset("Quote price", "≤ 50", .price, "LTE", "50", Paint.green)
                preset("Market cap", "≥ $10B", .cap, "GTE", "10000000000", Paint.violet)
            }
        }
    }

    private var standardBoard: some View {
        VStack(alignment: .leading, spacing: 12) {
            if isScreen {
                Kicker(title: "Quick filters")
                shortcuts.disabled(loading)
            }
            Surface {
                if isScreen {
                    Kicker(title: "Conditions")
                    FilterForm(rule: $first, fields: fields, fund: tool == .fund)
                    Toggle("Add a second condition", isOn: $combine).font(.subheadline)
                    if combine { FilterForm(rule: $second, fields: fields, fund: tool == .fund) }
                    Caption("Results include tracked securities with data for each filter.")
                } else if tool == .tracker {
                    Picker("Board", selection: $tracker) {
                        ForEach(TrackerReply.ids, id: \.self) { id in
                            Text(TrackerReply.name(id)).tag(id)
                        }
                    }.pickerStyle(.menu).frame(minHeight: 44)
                } else if tool == .calendar || tool == .insider {
                    Picker("Window", selection: $days) {
                        ForEach(tool == .insider ? [30, 90] : [7, 14, 30], id: \.self) { n in
                            Text("\(tool == .insider ? "Past" : "Next") \(n) days").tag(n)
                        }
                    }.pickerStyle(.segmented)
                }
                if !automatic { Caption("Each request counts toward your research limit.") }
                if loading { ProgressView("Loading results") }
                else if isScreen {
                    Button("Run screen") { appliedPreset = true; runID += 1 }.buttonStyle(SolidAction())
                } else {
                    Button(result == nil ? (issue == nil ? "Show results" : "Retry") : "Refresh",systemImage:"arrow.clockwise") {
                        appliedPreset = true
                        runID += 1
                    }.font(.subheadline.weight(.medium)).frame(minHeight:44)
                }
            }.disabled(loading)
            if let issue { Caption(issue) }
            if let result { rows(result) }
        }
        .onChange(of: first) { _, _ in if !appliedPreset && !loading { clear() } }
        .onChange(of: second) { _, _ in clear() }
        .onChange(of: combine) { _, _ in if !appliedPreset && !loading { clear() } }
        .task(id:requestID) {
            if isScreen {
                guard appliedPreset else { return }
                appliedPreset = false
            } else if !automatic && !appliedPreset {
                if result != nil { clear() }
                return
            } else { appliedPreset = false }
            await read()
        }
    }

    private func read() async {
        guard !loading else { return }
        clear()
        loading = true
        defer { loading = false }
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
            result = board
        } catch { if !Task.isCancelled { issue = failureText(error) } }
    }

    @ViewBuilder private func rows(_ board: Board) -> some View {
        switch board {
        case .tracker(let response): TrackerPanel(reply: response)
        case .matches(let answer):
            Text("\(answer.results.count) of \(answer.matched) matches").font(.headline).accessibilityIdentifier("screen.matches")
            Caption("Retrieved " + stampText(answer.retrievedAt))
            ForEach(answer.results.indices, id: \.self) { i in
                let item = answer.results[i]
                Divider()
                TickerButton(symbol: item.ticker) {
                    VStack(alignment: .leading, spacing: 3) {
                        HStack {
                            CompanyMark(symbol: item.ticker, size: 28)
                            Text(item.ticker + (item.name.map { " · " + $0 } ?? "")).font(.subheadline.bold())
                        }
                        ValueLine(first.field.name(fund: tool == .fund), item.display(first.field))
                        if combine { ValueLine(second.field.name(fund: tool == .fund), item.display(second.field)) }
                        if item.partial == true { Caption("Partial data") }
                    }
                }
            }
        case .dates(let results):
            Caption((results.preview ? "Preview · " : "") + "Retrieved " + stampText(results.retrievedAt))
            Caption("Selected companies · Dates can change · \(results.omitted) omitted")
            SearchField(term: $search, prompt: "Filter companies")
            let list = results.events.filter { matches($0.ticker, $0.company) }
            if list.isEmpty { Caption("No matching earnings in this window.") }
            ForEach(list.indices, id: \.self) { i in
                let item = list[i]
                Divider()
                TickerButton(symbol: item.ticker) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(item.ticker + " · " + item.company).font(.subheadline.bold())
                        Text(item.date + " · " + item.session.replacingOccurrences(of: "_", with: " ")).font(.subheadline)
                        Caption((item.quarter.map { $0 + " · " } ?? "") + (item.reported ? "Reported" : item.confirmed ? "Confirmed" : "Estimated"))
                    }
                }
            }
        case .trades(let activity):
            Caption((activity.isPreview ? "Preview · " : "") + "Form 4 totals by company · " + stampText(activity.receivedAt))
            if activity.omitted > 0 { Caption("\(activity.omitted) omitted") }
            Picker("Reported activity", selection: $buys) {
                Text("Buying").tag(true)
                Text("Selling").tag(false)
            }.pickerStyle(.segmented)
            SearchField(term: $search, prompt: "Filter companies")
            let list = (buys ? activity.buys : activity.sells).filter { matches($0.ticker, $0.companyName) }
            if list.isEmpty { Caption("No matching activity in this window.") }
            ForEach(list.indices, id: \.self) { i in
                let item = list[i]
                Divider()
                TickerButton(symbol: item.ticker) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(item.ticker + " · " + item.companyName).font(.subheadline.bold())
                        ValueLine(number(item.totalShares) + " shares", money(item.totalValue))
                        Caption("\(item.insiderCount) insiders · \(item.tradeCount) trades · Latest \(item.latestDate)")
                    }
                }
            }
        case .brief(let report):
            Caption("AI commentary · Generated " + stampText(report.generatedAt) + " · Verify with original reporting.")
            Text(report.headline ?? "No headline available.").font(.headline)
            if let detail = report.expandedContent {
                DisclosureGroup("Session analysis") {
                    Text(detail).font(.subheadline).padding(.top, 10).textSelection(.enabled)
                }
            }
            Caption("Received " + stampText(report.receivedAt))
        case .sentiment(let value):
            Caption((value.isPreview ? "Preview · " : "") + (value.partial ? "Partial · " : "") + stampText(value.asOf))
            if let mood = value.mood {
                Text(mood.phase + " · " + (mood.score.map { number($0) + "/100" } ?? "—")).font(.title2.bold())
                ForEach(mood.sectors.indices, id: \.self) { index in
                    let sector = mood.sectors[index]
                    Divider()
                    ValueLine(sector.name, sector.phase + " · " + (sector.score.map { number($0) } ?? "—"))
                }
            } else { Caption("Market mood unavailable for this period.") }
        }
    }

    private func matches(_ ticker: String, _ name: String) -> Bool {
        search.isEmpty || ticker.localizedCaseInsensitiveContains(search) || name.localizedCaseInsensitiveContains(search)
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
            return (pieces.compactMap { $0 } + flags).joined(separator: " · ")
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
        reply.data.rows.filter { row in
            search.isEmpty || row.name.localizedCaseInsensitiveContains(search)
                || row.researchSymbol?.localizedCaseInsensitiveContains(search) == true
                || row.category?.localizedCaseInsensitiveContains(search) == true
        }
    }
    var body: some View {
        let data = reply.data
        let filtered = rows
        LazyVStack(alignment: .leading, spacing: 9) {
            SectionTitle(data.name)
            if !data.description.isEmpty { Caption(data.description) }
            Caption("Retrieved " + stampText(reply.retrievedAt))
            if let date = data.asOf { Caption("As of " + stampText(date)) }
            if data.preview || data.limited { Caption("Preview · Partial coverage") }
            if !data.withheld.isEmpty { Caption("Withheld · " + data.withheld.joined(separator: ", ")) }
            values(data.headline)
            if !data.rows.isEmpty { SearchField(term: $search, prompt: "Filter tracker rows") }
            if filtered.isEmpty { Caption("No matching rows.") }
            ForEach(filtered.prefix(limit)) { row in
                VStack(alignment: .leading, spacing: 5) {
                    Divider()
                    if let symbol = row.researchSymbol, validTicker(symbol) {
                        CompanyLine(symbol: symbol, subtitle: row.name)
                    } else {
                        Text(row.name).font(.subheadline.bold())
                    }
                    if let category = row.category { Caption(category) }
                    values(row.metrics)
                }
            }
            if filtered.count > limit { Button("Show more rows") { limit += 20 }.frame(minHeight: 44) }
        }.onChange(of: search) { _, _ in limit = 20 }
    }

    @ViewBuilder private func values(_ fields: [TrackerReply.Field]) -> some View {
        ForEach(fields.indices, id: \.self) { i in
            let field = fields[i]
            ValueLine(field.label, field.display)
            if !field.context.isEmpty { Caption(field.context) }
        }
    }
}
