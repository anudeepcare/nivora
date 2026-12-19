import SwiftUI
import Charts

private struct Curve: Decodable {
    struct Point: Decodable {
        let time: String
        let value: Double
    }
    let points: [Point]
    let symbol: String?
    let gap: Double?
    func change(_ index: Int) -> Double? {
        guard let first = points.first, first.value > 0, points.indices.contains(index) else { return nil }
        return (points[index].value / first.value - 1) * 100
    }
}

private struct BasketPlot: View {
    let series: [Curve]
    @State private var choice: Int?
    private let colors = [Paint.violet, Paint.green, Color.orange]
    var body: some View {
        let base = series[0]
        let index = min(max(0, choice ?? (base.points.count-1)), base.points.count-1)
        let mark = base.points[index]
        HStack(alignment: .firstTextBaseline) {
            Text(money(mark.value)).font(.system(.title2, design: .rounded, weight: .bold)).monospacedDigit()
            Spacer()
            Text(mark.time).font(.caption.monospacedDigit()).foregroundStyle(.secondary)
        }
        Chart {
            ForEach(series.indices, id: \.self) { j in
                let curve = series[j]
                ForEach(curve.points.indices, id: \.self) { i in
                    if let value = curve.change(i) {
                        LineMark(x: .value("Session", i), y: .value("Price change (%)", value),
                                 series: .value("Basket", curve.symbol ?? "Holdings"))
                            .foregroundStyle(colors[j])
                            .lineStyle(StrokeStyle(lineWidth: j == 0 ? 2.4 : 1.6, dash: j == 0 ? [] : [5,3]))
                    }
                }
                if let y = curve.change(index) {
                    PointMark(x: .value("Session", index), y: .value("Price change (%)", y))
                        .foregroundStyle(colors[j])
                }
            }
            RuleMark(y: .value("Start", 0)).foregroundStyle(Color.secondary.opacity(0.25))
            if choice != nil {
                RuleMark(x: .value("Selected", index)).foregroundStyle(Color.secondary.opacity(0.4))
            }
        }
        .chartXAxis(.hidden).chartXSelection(value: $choice).frame(height: 210)
        .accessibilityLabel("Price changes from the first shared close, in percent")
        HStack {
            Caption(base.points[0].time)
            Spacer()
            Caption(base.points[base.points.count-1].time)
        }
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 90), alignment: .leading)], spacing: 8) {
            ForEach(series.indices, id: \.self) { j in
                Readout(name: series[j].symbol ?? "Holdings", value: pct(series[j].change(index)), color: colors[j])
            }
        }
        ForEach(series.indices, id: \.self) { j in
            if let gap = series[j].gap, let symbol = series[j].symbol {
                ValueLine("Full period vs " + symbol, (gap > 0 ? "+" : "") + number(gap) + " pp")
            }
        }
    }
}

struct HoldingsPerformance: View {
    @EnvironmentObject private var store: Store
    let data: Snapshot
    @State private var period = "6M"
    @State private var busy = false
    @State private var issue: String?
    @State private var output: Datum?
    @State private var refresh = 0
    @State private var showLedger = false
    private var requestKey: String {
        let keys = data.workspace.positions.filter { $0.assetType != "cash" }.map { item in
            item.symbol + ":" + String(item.quantity) + ":" + String(store.quotes[item.symbol]?.price ?? 0)
        }
        return period + "|" + String(refresh) + "|" + keys.joined(separator: ",")
    }
    private var periods: [String] {
        ["1M","3M","6M","1Y"] + (data.access.features.longHistory == true ? ["2Y"] : [])
    }

    var body: some View {
        ContentPage {
            SectionTitle("Today’s holdings over time")
            Caption("Current quantities at shared USD closing prices. Cash, borrowing and trading activity are excluded.")
            if !data.demo {
                Button("See actual account history", systemImage: "list.bullet.rectangle") { showLedger = true }
                    .font(.subheadline.weight(.medium)).frame(minHeight: 44)
            }
            Picker("Comparison period", selection: $period) {
                ForEach(periods, id: \.self) { Text($0).tag($0) }
            }.pickerStyle(.segmented)
            if busy { ProgressView("Matching closing dates…") }
            if let issue { RetryLine(message: issue) { refresh += 1 } }
            if let output {
                if output["period"].text != period { Caption("Showing the previous period · " + output["period"].text) }
                results(output)
            }
        }
        .sheet(isPresented: $showLedger) { LedgerPage(showHistory: true) }
        .task(id: requestKey) {
            busy = true
            issue = nil
            output = nil
            // Coalesce quote batches arriving while this view is opening.
            try? await Task.sleep(nanoseconds: 180_000_000)
            if !Task.isCancelled { await load() }
        }
    }

    @ViewBuilder private func results(_ result: Datum) -> some View {
        let omitted = result["excluded"].list.map(\.text)
        if !omitted.isEmpty { Text("Partial coverage · Excludes " + omitted.joined(separator: ", ")).font(.footnote.bold()) }
        if let main = result.decode(Curve.self), main.points.count > 1 {
            let overlays = result["overlays"].list.compactMap { $0.decode(Curve.self) }
                .filter { $0.points.map(\.time) == main.points.map(\.time) }.prefix(2)
            BasketPlot(series: [main] + Array(overlays)).id(result["period"].text)
            if overlays.count < 2 {
                Caption(data.demo ? "Sample data has no benchmark closes." : "A benchmark appears only when it covers every holding date shown.")
            }
            Caption("Change starts at the first available shared close. Drag over the chart to compare dates.")
            SectionTitle("What moved the most")
            let rows = result["drivers"].list
            ForEach(rows.indices, id: \.self) { i in
                let row = rows[i]
                TickerButton(symbol: row["symbol"].text) {
                    HStack {
                        CompanyMark(symbol: row["symbol"].text, size: 30)
                        Text(row["symbol"].text).fontWeight(.medium)
                        Spacer()
                        Text(figure(row["change"].numeric, "money")).foregroundStyle(Paint.direction(row["change"].numeric))
                        Image(systemName: "chevron.right").font(.caption2).foregroundStyle(.secondary)
                    }.font(.subheadline.monospacedDigit()).frame(minHeight: 44).contentShape(Rectangle())
                }
            }
            Branch(title: "Price sources", value: result["sources"])
            Branch(title: "Closing values", value: result["points"])
        } else { Caption("There aren’t enough shared dates to calculate a change.") }
        let risk = result["risk"]
        if risk["available"].raw as? Bool == true {
            SectionTitle("Historical range")
            Caption(risk["from"].text + " – " + risk["through"].text + " · " + risk["horizon"].text + " sessions per window")
            let cases = risk["cases"].list
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 125), alignment: .leading)], spacing: 8) {
                ForEach(cases.indices, id: \.self) { i in
                    let c = cases[i]
                    Readout(name: c["name"].text, value: figure(c["value"].numeric, "money"), color: Paint.direction(c["change"].numeric))
                }
            }
            ValueLine("Annualized volatility", figure(risk["volatility"].numeric, "%"))
            ValueLine("Peak-to-trough decline", figure(risk["drawdown"].numeric, "%"))
            ValueLine("Priced value covered", figure(risk["coverage"].numeric, "%"))
            Caption(risk["caveat"].text)
            Branch(title: "Risk contributions and assumptions", value: risk)
        } else if let reason = risk["reason"].string { Caption(reason) }
    }

    @MainActor private func bars(_ symbol: String, range: String) async throws -> PriceHistory? {
        do { return try await store.history(symbol: symbol, range: range, force: false) }
        catch let failure as RequestFailure where [401,403,429].contains(failure.code) { throw failure }
        catch { try Task.checkCancellation(); return nil }
    }
    @MainActor private func load() async {
        let window = period
        let range = window == "2Y" ? "5Y" : (window == "1Y" ? "1Y" : "6M")
        let positions = data.workspace.positions.filter { $0.assetType != "cash" }
        var quotes: [String:Any] = [:]
        for p in positions {
            if let price = store.quotes[p.symbol]?.price { quotes[p.symbol] = ["quote":["price":price,"currency":"USD"] as [String:Any]] }
        }
        guard !quotes.isEmpty else { busy = false; issue = "No current USD quotes yet."; return }
        busy = true
        issue = nil
        defer { if !Task.isCancelled { busy = false } }
        let symbols = Set(Array(quotes.keys) + (data.demo ? [] : ["SPY","QQQ"])).sorted()
        var history: [String:Any] = [:]
        do {
            for i in stride(from: 0, to: symbols.count, by: 2) {
                try Task.checkCancellation()
                let first = symbols[i]
                async let one = bars(first, range: range)
                let second = i+1 < symbols.count ? symbols[i+1] : nil
                let two: PriceHistory?
                if let second { two = try await bars(second, range: range) } else { two = nil }
                let records = [(first, try await one), (second ?? "", two)]
                for (symbol, response) in records {
                    guard let response else { continue }
                    let candles: [[String:Any]] = response.candles.map { ["time":$0.time, "close":$0.close] }
                    history[symbol] = ["candles":candles, "source":response.source] as [String:Any]
                }
            }
            let list: [[String:Any]] = positions.map { ["symbol":$0.symbol, "assetType":$0.assetType, "quantity":$0.quantity] }
            var input: [String:Any] = ["quotes":quotes, "history":history, "positions":list, "period":window]
            if data.demo { input["asOf"] = String(Datum.examples["APP"]["retrievedAt"].text.prefix(10)) }
            let answer = try await Calculations.shared.call(Datum(["mode":"basket","input":input]))
            try Task.checkCancellation()
            output = answer
        } catch { if !Task.isCancelled { issue = failureText(error) } }
    }
}
