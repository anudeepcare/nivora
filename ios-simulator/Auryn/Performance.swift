import SwiftUI
import Charts
import Combine

private struct Curve: Sendable, Equatable {
    struct Point: Decodable, Sendable, Equatable {
        let time: String
        let value: Double
    }
    let points: [Point]
    let symbol: String?
    let gap: Double?
    let plotIndices: [Int]

    init(points: [Point], symbol: String?, gap: Double?) {
        self.points = points
        self.symbol = symbol
        self.gap = gap
        plotIndices = Self.vertices(points)
    }

    // Bound chart drawing cost while scrubbing long histories. Keep both
    // endpoints and each interval's extremes in chronological order.
    // Selection, comparison and risk always use the original series.
    private static func vertices(_ points: [Point]) -> [Int] {
        guard points.count > 256 else { return Array(points.indices) }
        let last = points.count - 1
        var indices = [0]
        indices.reserveCapacity(256)
        for bucket in 0..<127 {
            let start = 1 + bucket * (last - 1) / 127
            let end = 1 + (bucket + 1) * (last - 1) / 127
            var low = start
            var high = start
            for i in start..<end {
                if points[i].value < points[low].value { low = i }
                if points[i].value >= points[high].value { high = i }
            }
            indices.append(min(low, high))
            if low != high { indices.append(max(low, high)) }
        }
        indices.append(last)
        return indices
    }

    func change(_ index: Int) -> Double? {
        guard let first = points.first, first.value > 0, points.indices.contains(index) else { return nil }
        return (points[index].value / first.value - 1) * 100
    }
}

// A live price changes the range estimate. It does not change the closing dates or the inspected point.
private struct BasketRequest: Equatable, Sendable {
    let period: String
    let window: String
    let prices: [String: Double]
}

// Decode each quote window once. Only compare curves with exactly the same closing dates.
private struct BasketReport: Sendable {
    let created = Date()
    let key: BasketRequest
    let raw: Datum
    let curves: [Curve]
    let floor: Double
    let hasPoints: Bool
    // The engine already returned a JSON tree. Read only the points for
    // this line, without re-encoding every overlay and risk record.
    private static func curve(_ value: Datum) -> Curve? {
        guard let source = value["points"].raw as? [Any] else { return nil }
        var points: [Curve.Point] = []
        points.reserveCapacity(source.count)
        for item in source {
            let row = Datum(item)
            guard let time = row["time"].string, let amount = row["value"].numeric else { return nil }
            points.append(Curve.Point(time: time, value: amount))
        }
        return Curve(points: points, symbol: value["symbol"].string, gap: value["gap"].numeric)
    }
    init(key: BasketRequest, result: Datum) {
        self.key = key
        raw = result
        hasPoints = (result["points"].raw as? [Any])?.isEmpty == false
        guard let main = Self.curve(result), main.points.count > 1 else {
            curves = []
            floor = 0
            return
        }
        let available = result["overlays"].list.compactMap(Self.curve).filter { curve in
            main.points.elementsEqual(curve.points) { $0.time == $1.time }
        }
        let overlays = ["SPY", "QQQ"].compactMap { ticker in available.first { $0.symbol == ticker } }
        curves = [main] + overlays
        floor = main.points.indices.compactMap { main.change($0) }.min() ?? 0
    }
}

// A quote tick updates current risk, but it usually leaves the historical
// closes untouched. Keep the interactive chart alive until its data changes.
private struct BasketPlot: View, Equatable {
    nonisolated static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.floor == rhs.floor && lhs.series == rhs.series
    }

    let series: [Curve]
    let floor: Double
    @State private var choice: Int?
    @Environment(\.dynamicTypeSize) private var type
    private func ink(_ j: Int) -> Color {
        switch series[j].symbol {
        case "SPY": return Paint.green
        case "QQQ": return Paint.amber
        default: return Paint.violet
        }
    }
    private func title(_ j: Int) -> String {
        switch series[j].symbol {
        case "SPY": return "S&P 500 · SPY"
        case "QQQ": return "Nasdaq-100 · QQQ"
        default: return series[j].symbol ?? "Current holdings"
        }
    }
    private func stroke(_ j: Int) -> StrokeStyle {
        if j == 0 { return StrokeStyle(lineWidth: 2.4, lineCap: .round, lineJoin: .round) }
        let dash: [CGFloat] = series[j].symbol == "QQQ" ? [2, 3] : [6, 4]
        return StrokeStyle(lineWidth: 1.7, lineCap: .round, dash: dash)
    }
    private func legend(_ j: Int, _ index: Int) -> some View {
        let curve = series[j]
        let layout = type > .xxLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 5))
                                     : AnyLayout(HStackLayout(spacing: 9))
        return layout {
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Path { p in
                        p.move(to: CGPoint(x: 0, y: 3))
                        p.addLine(to: CGPoint(x: 21, y: 3))
                    }.stroke(ink(j), style: stroke(j)).frame(width: 21, height: 6).accessibilityHidden(true)
                    Text(title(j)).font(.footnote.weight(.medium)).foregroundStyle(Paint.ink)
                }
                Text(money(curve.points[index].value) + (j == 0 ? " basket" : " rebased"))
                    .font(.caption).foregroundStyle(Paint.muted)
            }.frame(maxWidth: .infinity, alignment: .leading)
            Text(pct(curve.change(index))).font(.body.weight(.medium)).foregroundStyle(ink(j))
        }.monospacedDigit().frame(minHeight: 44).accessibilityElement(children: .combine)
    }
    var body: some View {
        let main = series[0]
        let index = min(max(0, choice ?? (main.points.count - 1)), main.points.count - 1)
        VStack(alignment: .leading, spacing: 6) {
            ForEach(series.indices, id: \.self) { j in
                legend(j, index)
                Divider()
            }
            Caption(stampText(main.points[index].time) + (choice == nil ? " · Latest close" : " · Selected close"))
            plot(index)
            HStack {
                Text(stampText(main.points.first?.time))
                Spacer(minLength: 6)
                Text(stampText(main.points.last?.time)).multilineTextAlignment(.trailing)
            }.font(.caption).foregroundStyle(Paint.muted)
            ForEach(series.indices, id: \.self) { j in
                if let gap = series[j].gap, let symbol = series[j].symbol {
                    let rounded = abs(gap) < 0.005 ? 0 : gap
                    ValueLine("Full period vs. " + symbol, (rounded > 0 ? "+" : "") + number(rounded) + " pp")
                }
            }
        }
    }
    private func plot(_ index: Int) -> some View {
        let main = series[0]
        let shade = LinearGradient(colors: [Paint.violet.opacity(0.14), Paint.violet.opacity(0.01)],
                                   startPoint: .top, endPoint: .bottom)
        return Chart {
            ForEach(main.plotIndices, id: \.self) { i in
                if let value = main.change(i) {
                    AreaMark(x: .value("Session", i), yStart: .value("Floor", floor), yEnd: .value("Holdings", value))
                        .foregroundStyle(shade)
                }
            }
            RuleMark(y: .value("Start", 0)).foregroundStyle(Paint.muted.opacity(0.52))
            if choice != nil {
                RuleMark(x: .value("Selected", index)).foregroundStyle(Paint.muted.opacity(0.82))
            }
            ForEach(series.indices, id: \.self) { j in
                let curve = series[j]
                ForEach(curve.plotIndices, id: \.self) { i in
                    if let value = curve.change(i) {
                        LineMark(x: .value("Session", i), y: .value("Price change (%)", value),
                                 series: .value("Basket", title(j)))
                            .foregroundStyle(ink(j)).lineStyle(stroke(j))
                    }
                }
                if let value = curve.change(index) {
                    PointMark(x: .value("Session", index), y: .value("Price change (%)", value))
                        .foregroundStyle(ink(j)).symbolSize(CGFloat(j == 0 ? 48 : 30))
                }
            }
        }
        .chartXScale(domain: 0...max(1, main.points.count - 1))
        .chartXAxis(.hidden).chartXSelection(value: $choice)
        .chartYAxis {
            AxisMarks(position: .leading, values: .automatic(desiredCount: 5)) { mark in
                AxisGridLine(stroke: StrokeStyle(lineWidth: 1, dash: [3, 4]))
                    .foregroundStyle(Paint.hairline)
                AxisValueLabel {
                    if let n = mark.as(Double.self) {
                        Text(number(n) + "%").font(.caption2.monospacedDigit()).foregroundStyle(Paint.muted)
                    }
                }
            }
        }
        .frame(height: type.isAccessibilitySize ? 255 : 205)
        .accessibilityLabel("Price changes from the first shared close in percent")
        .accessibilityHint("Drag to inspect each date or expand Closing values below.")
    }
}

// Keep at most two requests in flight. Start the next holding when either
// slot frees up, instead of waiting for the slower request in every pair.
private func collectHistory<Entry: Sendable>(
    _ symbols: [String], fetch: @escaping @Sendable (String) async throws -> Entry?
) async throws -> [String: Entry] {
    try await withThrowingTaskGroup(of: (String, Entry?).self) { group in
        var remaining = symbols.makeIterator()
        var records: [String: Entry] = [:]
        for _ in 0..<2 {
            try Task.checkCancellation()
            guard let symbol = remaining.next() else { break }
            group.addTask { (symbol, try await fetch(symbol)) }
        }
        while let (symbol, record) = try await group.next() {
            try Task.checkCancellation()
            if let record { records[symbol] = record }
            if let next = remaining.next() {
                group.addTask { (next, try await fetch(next)) }
            }
        }
        return records
    }
}

// The owning screen survives PageScroll's tab resets. Reuse only a matching
// account, snapshot, time window and price set. Never persist these reports.
@MainActor final class PortfolioHistoryCache {
    private var reports: [String: BasketReport] = [:]
    fileprivate func match(_ key: BasketRequest, now: Date = Date()) -> BasketReport? {
        guard let entry = reports[key.period], entry.key == key, entry.hasPoints,
              (0..<120).contains(now.timeIntervalSince(entry.created)) else { return nil }
        return entry
    }
    fileprivate func remember(_ entry: BasketReport) {
        reports[entry.key.period] = entry
    }
}

struct HoldingsPerformance: View {
    @State private var cache = PortfolioHistoryCache()
    let data: Snapshot
    var body: some View {
        ContentPage { PerformancePanel(data: data, cache: cache) }
    }
}

struct PerformancePanel: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dynamicTypeSize) private var type
    let data: Snapshot
    let cache: PortfolioHistoryCache
    var ledgerVersion = 0
    @State private var account = "Holdings prices"
    @State private var period = "6M"
    @State private var issue: (window: String, message: String)?
    @State private var displayed: BasketReport?
    @State private var refresh = 0
    private var periods: [String] {
        ["1M","3M","6M","1Y"] + (data.access.features.longHistory == true ? ["2Y"] : [])
    }
    private var requestKey: BasketRequest {
        var prices: [String: Double] = [:]
        var window = "\(store.generation)|\(data.received.timeIntervalSinceReferenceDate)|\(period)|\(refresh)"
        for position in data.workspace.positions where position.assetType != "cash" {
            let symbol = position.symbol
            if prices[symbol] == nil, let price = store.quote(for: symbol)?.price { prices[symbol] = price }
            window += "|\(symbol):\(position.quantity):\(prices[symbol] != nil)"
        }
        return BasketRequest(period: period, window: window, prices: prices)
    }
    var body: some View {
        let viewingAccount = account == "Actual account" && !data.demo
        let key = viewingAccount ? BasketRequest(period: period, window: "", prices: [:]) : requestKey
        let current = displayed?.key.window == key.window ? displayed : cache.match(key)
        VStack(alignment: .leading, spacing: 12) {
            if !data.demo {
                AurynTabs(items: ["Holdings prices", "Actual account"], selection: $account)
            }
            Surface(inset: 13, gap: 7) {
                if viewingAccount {
                    LedgerHistory().id(ledgerVersion)
                } else {
                    Text("Portfolio history").font(.subheadline.weight(.medium))
                        .foregroundStyle(Paint.ink).accessibilityAddTraits(.isHeader)
                    priceHistory(current, key: key)
                }
            }
            if !viewingAccount, let current, current.hasPoints {
                let output = current.raw
                drivers(output["drivers"].list)
                range(output["risk"], priorQuotes: current.key != key)
                if (output["sources"].raw as? [Any])?.isEmpty == false {
                    Branch(title: "Price sources", value: output["sources"])
                }
                Branch(title: "Closing values", value: output["points"])
            }
        }
    }
    private func priceHistory(_ current: BasketReport?, key: BasketRequest) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            if type > .xLarge {
                AurynTabs(items: periods, selection: $period)
            } else {
                Picker("Comparison period", selection: $period) {
                    ForEach(periods, id: \.self) { Text($0).tag($0) }
                }.aurynChoice(minimum: 265).frame(minHeight: 44)
            }
            if !data.workspace.positions.contains(where: { $0.assetType != "cash" }) {
                Caption("Add a holding to see its price history.")
            } else if key.prices.isEmpty && store.updatingPrices {
                WaitingLine("Checking holding prices")
            } else if let issue, issue.window == key.window {
                RetryLine(message: issue.message) {
                    if !data.demo && key.prices.isEmpty { store.reloadPrices() }
                    refresh += 1
                }
            } else if current == nil {
                WaitingLine("Matching closing dates")
            }
            if let current {
                let omitted = current.raw["excluded"].list.map(\.text)
                if !omitted.isEmpty { Caption("Excludes " + omitted.joined(separator: ", ") + " · Partial coverage") }
                if !current.curves.isEmpty {
                    BasketPlot(series: current.curves, floor: current.floor).equatable().id(current.key.window)
                    if current.curves.count < 3 {
                        Caption(data.demo ? "Sample data has no benchmark closes." : "Each benchmark needs a close on every holding date shown.")
                    }
                    let sampled = current.curves.contains { $0.plotIndices.count < $0.points.count }
                    Caption(sampled
                        ? "Current quantities at shared USD closes. Excludes cash, debt and trades. Lines show interval highs and lows. Drag for each close."
                        : "Current quantities at shared USD closes. Excludes cash, debt and trades. Drag to compare dates.")
                } else { Caption("There aren’t enough shared dates to calculate a change.") }
            }
        }
        .task(id: key.window) { await followWindow(key) }
    }
    @ViewBuilder private func drivers(_ rows: [Datum]) -> some View {
        if !rows.isEmpty {
            let extent = rows.reduce(0.0) { max($0, abs($1["change"].numeric ?? 0)) }
            LazyVStack(alignment: .leading, spacing: 0) {
                SectionTitle("What moved the most").padding(.bottom, 6)
                ForEach(rows.indices, id: \.self) { i in
                    let symbol = rows[i]["symbol"].text
                    let delta = rows[i]["change"].numeric
                    VStack(spacing: 0) {
                        if i > 0 { Divider() }
                        TickerButton(symbol: symbol) {
                            let layout = type > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
                                                        : AnyLayout(HStackLayout(spacing: 9))
                            layout {
                                HStack(spacing: 7) {
                                    CompanyMark(symbol: symbol, size: 27)
                                    Text(symbol).fontWeight(.medium)
                                }
                                if type <= .xLarge {
                                    if let delta, extent > 0 {
                                        movementBar(delta: delta, extent: extent)
                                    } else { Spacer() }
                                }
                                HStack(spacing: 6) {
                                    ReadingValue(value: figure(delta, "money")).foregroundStyle(Paint.direction(delta))
                                    Image(systemName: "chevron.right").font(.caption2).foregroundStyle(Paint.muted)
                                }.layoutPriority(1)
                            }
                            .font(.subheadline.monospacedDigit()).frame(minHeight: 48)
                            .padding(.vertical, type > .xLarge ? 7 : 0).contentShape(Rectangle())
                        }
                    }
                }
            }
        }
    }
    private func movementBar(delta: Double, extent: Double) -> some View {
        let fraction = CGFloat(min(1, abs(delta) / extent))
        return GeometryReader { track in
            Capsule().fill(Paint.hairline)
                .overlay(alignment: .leading) {
                    Capsule().fill(Paint.direction(delta))
                        .frame(width: max(0, track.size.width) * fraction)
                }
        }.frame(height: 3).accessibilityHidden(true)
    }
    @ViewBuilder private func range(_ risk: Datum, priorQuotes: Bool) -> some View {
        if risk["available"].raw as? Bool == true {
            Surface(inset: 14, gap: 9) {
                Text(priorQuotes ? "Historical range · Prior quotes" : "Historical range")
                    .font(.body.weight(.medium))
                let start = stampText(risk["from"].string)
                let end = stampText(risk["through"].string)
                let horizon = risk["horizon"].text
                Caption("\(start) – \(end) · \(horizon) sessions per window")
                let cases = risk["cases"].list
                let needsRoom = cases.contains { figure($0["value"].numeric, "money").count > 11 }
                let layout = type > .xLarge || needsRoom ? AnyLayout(VStackLayout(alignment: .leading, spacing: 9))
                                            : AnyLayout(HStackLayout(alignment: .top, spacing: 6))
                layout {
                    ForEach(cases.indices, id: \.self) { i in
                        let c = cases[i]
                        let color = c["name"].text == "Bear" ? Paint.loss : (c["name"].text == "Bull" ? Paint.green : Paint.violet)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(c["name"].text).font(.caption.weight(.medium)).foregroundStyle(Paint.muted)
                            ReadingValue(value: figure(c["value"].numeric, "money"))
                                .font(.subheadline.weight(.medium)).foregroundStyle(Paint.ink)
                            ReadingValue(value: pct(c["change"].numeric))
                                .font(.caption.weight(.medium)).foregroundStyle(color)
                        }.monospacedDigit().frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.vertical, 4)
                            .accessibilityElement(children: .combine)
                    }
                }
                Divider()
                ValueLine("Annualized volatility", figure(risk["volatility"].numeric, "%"))
                ValueLine("Peak-to-trough decline", figure(risk["drawdown"].numeric, "%"))
                ValueLine("Priced value covered", figure(risk["coverage"].numeric, "%"))
                Caption(risk["caveat"].text)
                DisclosureGroup("Risk contributions and assumptions") {
                    RiskDetails(risk: risk)
                }
            }
        } else if let reason = risk["reason"].string { Caption(reason) }
    }

    private struct RiskDetails: View {
        let risk: Datum
        var body: some View {
            let drivers = risk["drivers"].list.map { row in
                [row["symbol"].text, figure(row["weight"].numeric, "%"), figure(row["riskShare"].numeric, "%")]
            }
            let changes = risk["cases"].list.map { row in
                [row["name"].text, row["percentile"].text, figure(row["delta"].numeric, "money")]
            }
            let excluded = risk["excluded"].list.map(\.text)
            VStack(alignment: .leading, spacing: 6) {
                ValueLine("Reference value", figure(risk["reference"].numeric, "money"))
                ValueLine("Overlapping windows", risk["samples"].text)
                ValueLine("Nonoverlapping windows", risk["independent"].text)
                MetricTable(headers: ["Case", "Percentile", "USD change"], rows: changes)
                MetricTable(headers: ["Symbol", "Weight", "Risk share"], rows: drivers)
                if !excluded.isEmpty { Caption("Excludes " + excluded.joined(separator: ", ")) }
            }
        }
    }

    @MainActor private func bars(_ symbol: String, range: String) async throws -> PriceHistory? {
        do { return try await store.history(symbol: symbol, range: range, force: false) }
        catch let failure as RequestFailure where [401,403,429].contains(failure.code) { throw failure }
        catch { try Task.checkCancellation(); return nil }
    }
    // A price tick must not cancel a window already loading. Keep just the
    // newest pending update while the chart or its range is being calculated.
    @MainActor private func followWindow(_ initial: BasketRequest) async {
        guard !Task.isCancelled else { return }
        issue = nil
        guard !initial.prices.isEmpty else {
            issue = (initial.window, "No current USD quotes yet.")
            return
        }
        let (updates, continuation) = AsyncStream<Void>.makeStream(bufferingPolicy: .bufferingNewest(1))
        let subscription = store.quoteUpdates.sink { _ in continuation.yield() }
        // A passthrough subscription has no initial event. Attach it before
        // reading the first window so no incoming trade is lost.
        continuation.yield()
        defer {
            subscription.cancel()
            continuation.finish()
        }
        var history: Datum?
        var previous: BasketRequest?
        for await _ in updates {
            guard !Task.isCancelled else { return }
            let request = requestKey
            guard request.window == initial.window else { return }
            if request == previous { continue }
            if let cached = cache.match(request) {
                displayed = cached
                previous = request
                continue
            }
            do {
                if previous != nil {
                    try await Task.sleep(for: .seconds(1))
                } else if store.updatingPrices {
                    try await Task.sleep(for: .milliseconds(180))
                }
                if history == nil { history = try await loadHistory(initial) }
                try Task.checkCancellation()
                let latest = requestKey
                guard latest.window == initial.window, let history else { return }
                if latest != previous {
                    try await calculate(latest, history: history)
                    previous = latest
                }
            } catch {
                if !Task.isCancelled {
                    issue = (initial.window, failureText(error))
                }
                return
            }
        }
    }

    @MainActor private func loadHistory(_ key: BasketRequest) async throws -> Datum {
        let range = key.period == "2Y" ? "5Y" : (key.period == "1Y" ? "1Y" : "6M")
        let symbols = Set(Array(key.prices.keys) + (data.demo ? [] : ["SPY","QQQ"])).sorted()
        let responses: [String: PriceHistory] = try await collectHistory(symbols) { symbol in
            try await self.bars(symbol, range: range)
        }
        try Task.checkCancellation()
        // Packing every closing value for a multi-year basket can allocate tens
        // of thousands of dictionaries. Keep this off the rendering thread.
        let packed = await Task.detached(priority: .userInitiated) { [responses] in
            let history = responses.mapValues { response -> [String: Any] in
                let candles: [[String:Any]] = response.candles.map { ["time":$0.time, "close":$0.close] }
                return ["candles": candles, "source": response.source]
            }
            return Datum(history)
        }.value
        try Task.checkCancellation()
        return packed
    }

    @MainActor private func calculate(_ key: BasketRequest, history: Datum) async throws {
        let window = key.period
        let positions = data.workspace.positions.filter { $0.assetType != "cash" }
        var quotes: [String:Any] = [:]
        for (symbol, price) in key.prices {
            quotes[symbol] = ["quote":["price":price,"currency":"USD"] as [String:Any]]
        }
        let list: [[String:Any]] = positions.map { ["symbol":$0.symbol, "assetType":$0.assetType, "quantity":$0.quantity] }
        var input: [String:Any] = ["quotes":quotes, "history":history.raw, "positions":list, "period":window]
        if data.demo { input["asOf"] = String(Datum.examples["APP"]["retrievedAt"].text.prefix(10)) }
        let answer = try await Calculations.shared.call(Datum(["mode":"basket","input":input]))
        try Task.checkCancellation()
        let decoded = await Task.detached(priority: .userInitiated) {
            BasketReport(key: key, result: answer)
        }.value
        try Task.checkCancellation()
        cache.remember(decoded)
        displayed = decoded
    }
}
