import SwiftUI
import Charts

// Offer only the sets present in this company's study. Retain each
// set's stable tag so an unavailable period never selects a different set
// accidentally after a refresh.
private struct PriceReferences {
    struct Item: Identifiable {
        let id: String
        let value: Double
    }
    private let groups: [[Item]]
    let choices: [Int]

    init(_ m: Datum, advanced: Bool) {
        var levels = Array(repeating: [Item](), count: 3)
        func add(_ group: Int, _ name: String, _ d: Datum) {
            guard let n = d.numeric, n > 0, !levels[group].contains(where: { $0.id == name }) else { return }
            levels[group].append(Item(id: name, value: n))
        }
        add(0, "EMA 20", m["price"]["ema20"])
        if advanced {
            for n in [20,50,100,200] { add(0, "SMA \(n)", m["professional"]["ma\(n)"]) }
            for row in m["advanced"]["fib"]["levels"].list {
                if let ratio = row["ratio"].numeric {
                    add(1, number(ratio * 100, digits: 1) + "%", row["price"])
                }
            }
            let pivot = m["professional"]["pivots"]
            for key in ["r2","r1","p","s1","s2"] { add(2, key == "p" ? "Pivot" : key.uppercased(), pivot[key]) }
        }
        add(0, "WMA 50w", m["technical"]["wma50Week"])
        add(0, "WMA 200w", m["technical"]["wma200Week"])
        choices = levels.indices.filter { !levels[$0].isEmpty }
        groups = levels.map { $0.sorted { $0.value > $1.value } }
    }

    func selected(_ requested: Int) -> Int {
        choices.contains(requested) ? requested : choices.first ?? 0
    }

    func items(_ requested: Int) -> [Item] { groups[selected(requested)] }
}

struct TechnicalLevels: View {
    let study: CompanyStudy
    let advanced: Bool
    @State private var mode = 0
    private typealias Item = PriceReferences.Item
    private let modes = ["Averages", "Fibonacci", "Pivots"]
    @Environment(\.dynamicTypeSize) private var type
    var body: some View {
        let m = study.model
        let levels = PriceReferences(m, advanced: advanced)
        let active = levels.selected(mode)
        let rows = levels.items(active)
        let last = m["closing"]["last"].numeric
        let timing = m["reference"]["brief"]["timing"]
        Surface(gap: 9) {
            HStack(alignment: .firstTextBaseline) {
                Text("Price levels").font(.headline.weight(.medium))
                Spacer(minLength: 4)
                if let day = m["closing"]["to"].string { Caption(stampText(day)) }
            }
            if let last, last > 0 {
                let close = figure(last, "money", study.currency)
                let trend = timing["ma200"].numeric != nil ? timing["trend"].string : nil
                let color = trend == "Constructive" ? Paint.green : trend == "Weak" ? Paint.loss : Paint.violet
                let rsi = timing["rsi"].numeric.map { number($0, digits: 1) }
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .top, spacing: 10) {
                        Readout(name: "Close", value: close).fixedSize()
                        if let trend {
                            Spacer(minLength: 0)
                            Readout(name: "Trend", value: trend, color: color).fixedSize()
                        }
                        if let rsi {
                            Spacer(minLength: 0)
                            Readout(name: "RSI · 14", value: rsi).fixedSize()
                        }
                    }
                    VStack(spacing: 3) {
                        ValueLine("Close", close)
                        if let trend { ValueLine("Trend", trend).foregroundStyle(color) }
                        if let rsi { ValueLine("RSI · 14", rsi) }
                    }
                }
            }
            if let last, last > 0, !rows.isEmpty {
                if levels.choices.count > 1 {
                    Picker("Price reference", selection: Binding(get: { active }, set: { mode = $0 })) {
                        ForEach(levels.choices, id: \.self) { option in
                            Text(modes[option]).tag(option)
                        }
                    }.aurynChoice(minimum: levels.choices.count == 2 ? 180 : 245).frame(minHeight: 44)
                } else if active != 0 {
                    Text(modes[active]).font(.subheadline.weight(.medium))
                }
                let extent = rows.map { abs($0.value / last - 1) }.max() ?? 0
                if type > .xxLarge {
                    stacked(rows, last: last, extent: extent)
                } else {
                    ViewThatFits(in: .horizontal) {
                        table(rows, last: last, extent: extent)
                        stacked(rows, last: last, extent: extent)
                    }
                }
                context(m, mode: active)
                if let day = m["technical"]["asOf"].string, day != m["closing"]["to"].string {
                    Caption("Daily indicators through " + stampText(day))
                }
            } else { Caption("Not enough completed sessions to compare these levels.") }
        }
        if advanced { RiskAndMomentum(values: m["professional"]) }
    }

    // One width decision per group. A long currency figure moves the whole
    // group to its vertical layout rather than breaking the column alignment.
    private func table(_ rows: [Item], last: Double, extent: Double) -> some View {
        Grid(alignment: .trailing, horizontalSpacing: 9, verticalSpacing: 7) {
            GridRow {
                Text("Level").gridColumnAlignment(.leading)
                Color.clear.frame(width: 30, height: 1)
                Text("Price")
                Text("vs close")
            }.font(.caption.weight(.medium)).foregroundStyle(Paint.muted)
            ForEach(rows) { row in
                levelRow(row, last: last, extent: extent)
            }
        }.font(.footnote.monospacedDigit())
    }

    private func levelRow(_ row: Item, last: Double, extent: Double) -> some View {
        let gap = row.value / last - 1
        let color: Color = gap > 0 ? Paint.violet : gap < 0 ? Paint.green : Paint.muted
        let price = figure(row.value, "money", study.currency)
        let change = pct(gap * 100)
        let label = "\(row.id), \(price), \(change) from the close"
        return GridRow {
            Text(row.id).fontWeight(.medium).fixedSize().frame(minHeight: 28)
            relativeBar(gap: gap, extent: extent, color: color).frame(minWidth: 30)
            Text(price).fixedSize()
            Text(change).foregroundStyle(color).fixedSize()
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(label))
    }

    private func stacked(_ rows: [Item], last: Double, extent: Double) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(rows) { row in
                let gap = row.value / last - 1
                let color = gap > 0 ? Paint.violet : gap < 0 ? Paint.green : Paint.muted
                VStack(alignment: .leading, spacing: 4) {
                    ValueLine(row.id, figure(row.value, "money", study.currency))
                    Text(pct(gap * 100) + " vs close").font(.footnote.monospacedDigit()).foregroundStyle(color)
                    relativeBar(gap: gap, extent: extent, color: color)
                }.accessibilityElement(children: .combine)
            }
        }
    }

    private func relativeBar(gap: Double, extent: Double, color: Color) -> some View {
        GeometryReader { proxy in
            let half = proxy.size.width / 2
            let width = half * CGFloat(abs(gap) / max(extent, 0.00001))
            ZStack(alignment: .leading) {
                Capsule().fill(Color.secondary.opacity(0.1)).frame(height: 5)
                Capsule().fill(color).frame(width: width, height: 5).offset(x: gap < 0 ? half - width : half)
                Rectangle().fill(Paint.muted).frame(width: 1, height: 12).offset(x: half)
            }
        }.frame(height: 12).accessibilityHidden(true)
    }
    @ViewBuilder private func context(_ m: Datum, mode: Int) -> some View {
        if mode == 1 {
            let fib = m["advanced"]["fib"]
            if let low = fib["lowDate"].string, let high = fib["highDate"].string {
                Caption("Swing low " + stampText(low) + " · High " + stampText(high))
            }
        } else if mode == 0 {
            Caption("SMA and EMA use daily prices. WMA gives more weight to recent weeks.")
        } else if let day = m["professional"]["pivots"]["date"].string {
            Caption("Support (S) and resistance (R) use the pivot from " + stampText(day) + ".")
        }
    }
}

private struct RiskAndMomentum: View {
    let values: Datum
    private let groups = [
        ["roc5", "roc120", "roc252"],
        ["vol10", "vol30", "vol90"],
        ["currentDrawdown", "distanceHigh", "distanceLow"]
    ]
    private let names = [
        ["5 sessions", "120 sessions", "1 year"],
        ["10 sessions", "30 sessions", "90 sessions"],
        ["From peak close", "From 1Y high", "From 1Y low"]
    ]
    private let headings = ["Price return", "Annualized volatility", "Distance from extremes"]
    @State private var expanded = false

    private var summary: String? {
        if let value = values["roc252"].numeric { return "1-year return " + pct(value) }
        if let value = values["vol30"].numeric { return "30-session volatility " + figure(value, "%") + " annualized" }
        if let value = values["currentDrawdown"].numeric { return "From peak close " + pct(value) }
        return nil
    }

    var body: some View {
        let visible = groups.indices.filter { group in groups[group].contains { values[$0].numeric != nil } }
        if !visible.isEmpty {
            Surface(inset: 12, gap: 0) {
                DisclosureGroup(isExpanded: $expanded) {
                    if expanded {
                        VStack(alignment: .leading, spacing: 8) {
                            ForEach(visible, id: \.self) { group in
                                Divider()
                                groupRows(group)
                            }
                        }
                    }
                } label: {
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Risk and momentum").font(.subheadline.weight(.medium))
                        if !expanded, let summary { Caption(summary) }
                    }
                }
            }
        }
    }
    private func groupRows(_ group: Int) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(headings[group]).font(.footnote.weight(.medium)).accessibilityAddTraits(.isHeader)
            ForEach(groups[group].indices, id: \.self) { col in
                if let n = values[groups[group][col]].numeric {
                    let color: Color = group == 0 ? Paint.direction(n) : Paint.ink
                    ValueLine(names[group][col], group == 1 ? figure(n, "%") : pct(n))
                        .foregroundStyle(color)
                }
            }
        }
    }
}

struct StrategyLab: View {
    @EnvironmentObject private var store: Store
    let data: Snapshot
    @State private var input = ""
    @State private var policy = "current-v7"
    @State private var fees = 10.0
    @State private var result: Datum?
    @State private var issue: String?
    @State private var working = false
    private var ticker: String { input.trimmingCharacters(in: .whitespacesAndNewlines).uppercased() }
    private var valid: Bool { validTicker(ticker) && (!data.demo || data.symbols.contains(ticker)) }
    private var controls: some View {
        Surface {
            HStack {
                TextField("Ticker or crypto pair", text: $input)
                    .textInputAutocapitalization(.characters).autocorrectionDisabled()
                    .textFieldStyle(.roundedBorder).accessibilityIdentifier("strategy.symbol")
                if !data.symbols.isEmpty {
                    Menu {
                        ForEach(data.symbols, id: \.self) { symbol in Button(symbol) { input = symbol } }
                    } label: { Label("Saved", systemImage: "bookmark").frame(minHeight: 44) }
                }
            }
            if data.demo { Caption("Use a sample company from Saved.") }
            else if !data.automaticReports { Caption("A new company report can count toward your research limit.") }
            Picker("Rule set", selection: $policy) {
                Text("Current v7").tag("current-v7")
                Text("Legacy v5").tag("legacy")
            }.aurynChoice(minimum: 218)
            Caption(policy == "legacy"
                    ? "Legacy buys at P1. Current rules keep cash at P1."
                    : "Completed months after release only. P0–P1 keep cash. P2 uses 1×, P3 uses 2× and P4 up to 4×, capped by available cash.")
            Stepper("Fees and slippage · \(Int(fees)) bps", value: $fees, in: 0...200)
            Button(working ? "Comparing…" : "Compare monthly policies") { Task { await compare() } }
                .buttonStyle(SolidAction()).disabled(!valid).accessibilityIdentifier("strategy.run")
        }
        .disabled(working)
        .onChange(of: input) { _,_ in result = nil; issue = nil }
        .onChange(of: policy) { _,_ in result = nil; issue = nil }
        .onChange(of: fees) { _,_ in result = nil; issue = nil }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            PrismPanel {
                Label("Fixed vs Pace", systemImage: "chart.xyaxis.line").font(.headline.weight(.medium))
                Text("Each strategy starts every eligible month with a new $100. Includes trading costs. Excludes taxes, business quality and personal limits.")
                    .font(.subheadline).foregroundStyle(Paint.muted).fixedSize(horizontal: false, vertical: true)
            }
            controls
            if let issue { Caption(issue) }
            if let result {
                SectionTitle(ticker + " · Hypothetical comparison")
                SimulationResult(result: result)
            }
        }
    }
    private func compare() async {
        guard !working, valid else { return }
        let symbol = ticker
        working = true
        result = nil
        issue = nil
        defer { working = false }
        do {
            let study = try await store.study(symbol)
            guard study.symbol == symbol, ticker == symbol else { return }
            let args: [String:Any] = ["mode":"backtest", "r":study.source.raw, "fee":fees, "policy":policy]
            let output = try await Calculations.shared.call(Datum(args))
            guard !Task.isCancelled, ticker == symbol else { return }
            result = output
        } catch { if !Task.isCancelled { issue = failureText(error) } }
    }
}

struct SimulationResult: View {
    let result: Datum
    private func csv(_ rows: [Datum]) -> String {
        var lines = ["month,signal_date,execution_date,policy_version,fixed_value,pace_value,pace_cash,contribution_multiple"]
        let fields = ["month", "signalDate", "executionDate", "policyVersion", "fixed", "adaptive", "cash", "multiplier"]
        for row in rows {
            let values = fields.map { field -> String in
                if let n = row[field].numeric { return String(n) }
                // Only known date and version formats. Exclude formula-like text.
                guard let s = row[field].string,
                      s.range(of: #"^[A-Za-z0-9][A-Za-z0-9._-]*$"#, options: .regularExpression) != nil else { return "" }
                return s
            }
            lines.append(values.joined(separator: ","))
        }
        return lines.joined(separator: "\r\n")
    }
    private func comparisonRow(_ name: String, _ field: String, unit: String = "money") -> [String] {
        [name, figure(result["fixed"][field].numeric, unit), figure(result["adaptive"][field].numeric, unit)]
    }
    private var comparison: some View {
        MetricTable(headers: ["Measure", "Fixed", "Pace"], rows: [
            comparisonRow("Ending value", "value"),
            comparisonRow("Deposited", "contributed"),
            comparisonRow("Costs", "costs"),
            comparisonRow("Drawdown", "drawdown", unit: "%")
        ])
    }
    private var exactFigures: some View {
        MetricTable(headers: ["Measure", "Fixed", "Pace"], rows: [
            comparisonRow("Cash", "cash"),
            comparisonRow("Turnover", "turnover"),
            comparisonRow("Units", "units", unit: ""),
            comparisonRow("Net asset value", "nav", unit: ""),
            comparisonRow("Peak NAV", "peak", unit: "")
        ])
    }
    var body: some View {
        let history = result["history"].list
        if let reason = result["reason"].string { Caption(reason) }
        if !history.isEmpty {
            Text(result["months"].text + " contributions · " + result["costBps"].text + " bps").font(.headline.weight(.medium))
            Chart {
                ForEach(["fixed","adaptive"], id: \.self) { key in
                    ForEach(history.indices, id: \.self) { i in
                        if let n = history[i][key].numeric {
                            LineMark(x: .value("Month", i), y: .value("USD",n))
                                .foregroundStyle(by: .value("Strategy", key == "fixed" ? "Fixed" : "Pace"))
                                .lineStyle(StrokeStyle(lineWidth: 2, dash: key == "fixed" ? [] : [5,3]))
                                .accessibilityLabel(Text(history[i]["month"].text))
                        }
                    }
                }
            }.chartXScale(domain: observationDomain(history.count))
                .chartXAxis(.hidden).frame(height: 175)
            Caption((history.first?["month"].text ?? "") + " – " + (history.last?["month"].text ?? ""))
            comparison
            // Build the CSV on demand. Scrolling or expanding a row should
            // never serialize or validate every monthly observation.
            ResearchExport(title: "Export monthly comparison · CSV", name: "auryn-\(result["mode"].text)-comparison.csv",
                           text: "", csv: true, prepare: { csv(history) })
            Branch(title: "Monthly observations", value: result["history"])
            DisclosureGroup("Simulation details") {
                if let version = result["policy"].string { ValueLine("Policy", version) }
                if let date = result["availableFrom"].string { ValueLine("Available from", stampText(date)) }
                exactFigures
            }
        }
        Branch(title: "Limitations", value: result["limitations"])
    }
}
