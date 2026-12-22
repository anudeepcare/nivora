import SwiftUI
import UIKit
import Charts

struct ScoreBoard: View {
    let study: CompanyStudy
    @EnvironmentObject private var store: Store
    @State private var chosenStyle: String?
    private var style: String { chosenStyle ?? store.preferences.style }
    private struct StyleKey: Hashable {
        let style: String
        let report: Date
    }
    @State private var scores: [StyleKey: Datum] = [:]
    @Environment(\.dynamicTypeSize) private var type
    @State private var selected: ScoreItem?
    @State private var failure: StyleKey?
    private struct ScoreItem: Identifiable {
        let record: Datum
        var id: String { record["id"].text }
    }
    private func ink(_ score: Double?) -> Color {
        guard let score else { return Paint.muted }
        return score >= 7 ? Paint.green : score < 4 ? Paint.amber : Paint.violet
    }
    private func display(_ score: Double?) -> String {
        score.map { number($0, digits: 1) } ?? "—"
    }
    private func category(_ entry: Datum) -> some View {
        let name = entry["name"].text
        let score = entry["score"].numeric
        let value = score == nil ? "Unrated" : display(score)
        return Button { selected = ScoreItem(record: entry) } label: {
            HStack(spacing: 9) {
                ValueLine(name, value)
                Image(systemName: "chevron.right").font(.caption2).foregroundStyle(Paint.muted)
            }
            .frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain).multilineTextAlignment(.leading)
        .accessibilityLabel(name)
        .accessibilityValue(score == nil ? value : value + " out of ten")
    }
    private func metricRow(_ metric: Datum, currency: String) -> some View {
        let amount = figure(metric["value"].numeric, metric["unit"].text, currency)
        return VStack(alignment: .leading, spacing: 5) {
            ValueLine(metric["label"].text, amount)
            if let score = metric["score"].numeric {
                HStack(spacing: 8) {
                    ProgressView(value: min(10, max(0, score)), total: 10)
                        .tint(ink(score)).accessibilityHidden(true)
                    Text(display(score) + " / 10").font(.caption.monospacedDigit()).foregroundStyle(ink(score))
                }
            }
            if let reason = metric["reason"].string { Caption(reason) }
        }
    }
    var body: some View {
        let base = study.model["decision"]
        if !base["lenses"].list.isEmpty {
            let key = StyleKey(style: style, report: study.created)
            let current = scores[key]
            let result = style == "Balanced" ? base : (current ?? .empty)
            let overall = result["overall"].numeric
            let rows = result["lenses"].list
            Surface {
                let titleLayout = type > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2))
                                                 : AnyLayout(HStackLayout(spacing: 8))
                titleLayout {
                    Kicker(title: "Decision Atlas", color: Paint.green)
                    if type <= .xLarge { Spacer(minLength: 0) }
                    Picker("Scoring style", selection: Binding(get: { style }, set: { chosenStyle = $0 })) {
                        ForEach(["Balanced","Value","Growth","Quality","Income"], id: \.self) { s in Text(s).tag(s) }
                    }.pickerStyle(.menu).frame(minHeight: 44)
                }
                if failure == key { Caption("This style couldn’t be calculated. Select another style.") }
                else if result.missing { WaitingLine("Updating weights") }
                else {
                    let scoreLayout = type.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
                                                              : AnyLayout(HStackLayout(spacing: 15))
                    scoreLayout {
                        ZStack {
                            Circle().stroke(Paint.soft, lineWidth: 7)
                            Circle().trim(from: 0, to: CGFloat(min(1,max(0,(overall ?? 0)/10))))
                                .stroke(ink(overall), style: .init(lineWidth: 7,lineCap: .round)).rotationEffect(.degrees(-90))
                            Text(display(overall)).font(.system(.title2, design: .rounded, weight: .medium)).minimumScaleFactor(0.6)
                        }.frame(width: 68,height: 68).accessibilityLabel(overall == nil ? "Unrated" : display(overall) + " out of ten")
                        VStack(alignment: .leading, spacing: 4) {
                            Text(style + " score").font(.headline.weight(.medium))
                            Caption(result["scoredLenses"].text + " of \(rows.count) categories scored")
                            if let date = result["period"].string { Caption(StudyDate.session(date)) }
                        }
                    }.padding(.bottom, 6)
                    Caption("Scores are out of 10. Style changes the category weights.")
                    VStack(spacing: 0) {
                        ForEach(rows.indices, id: \.self) { i in
                            if i > 0 { Divider() }
                            category(rows[i])
                        }
                    }
                }
            }
            .task(id: key) {
                failure = nil
                guard key.style != "Balanced", current == nil else { return }
                do {
                    let model = try await study.result(.score(key.style))
                    try Task.checkCancellation()
                    guard model["style"].string == key.style else { failure = key; return }
                    scores[key] = model
                } catch { if !Task.isCancelled { failure = key } }
            }
            .onChange(of: study.created) { _, report in
                selected = nil
                scores = scores.filter { $0.key.report == report }
            }
            .sheet(item: $selected) { item in
                NavigationStack {
                    ContentPage {
                        let record = item.record
                        let metrics = record["metrics"].list.filter {
                            $0["value"].numeric != nil || $0["score"].numeric != nil || $0["reason"].string != nil
                        }
                        AuroraPanel(tint: ink(record["score"].numeric)) {
                            Readout(name: record["name"].text, value: record["score"].numeric.map { display($0) + " / 10" } ?? "Unrated")
                            if let note = record["note"].string { Caption(note) }
                        }
                        if !metrics.isEmpty {
                            let currency = result["currency"].string ?? study.currency
                            Surface {
                                ForEach(metrics.indices, id: \.self) { i in
                                    if i > 0 { Divider() }
                                    metricRow(metrics[i], currency: currency)
                                }
                            }
                        }
                    }.navigationTitle(study.symbol + " · " + style).navigationBarTitleDisplayMode(.inline)
                        .toolbar { CloseButton() }
                }.presentationDetents([.medium,.large])
            }
        }
    }
}

// The calculation engine can serialize a trading day as midnight UTC.
// Keep that day intact in western time zones. Actual intraday quotes and
// account activity still use the reader's local clock.
enum StudyDate {
    static func session(_ stamp: String?) -> String {
        guard let stamp else { return stampText(nil) }
        return stampText(String(stamp.prefix(10)))
    }

    private static func isDay(_ stamp: String, _ instant: Date) -> Bool {
        stamp.count == 10 || instant.timeIntervalSince1970.truncatingRemainder(dividingBy: 86_400) == 0
    }

    static func observation(_ stamp: String?, settled: Bool = false) -> String {
        guard let stamp, let date = parseStamp(stamp) else { return stampText(stamp) }
        if settled || isDay(stamp, date) { return session(stamp) }
        return stampText(stamp)
    }

    static func matches(_ first: String?, _ second: String?, settled: Bool) -> Bool {
        guard let first, let second, let a = parseStamp(first), let b = parseStamp(second) else { return false }
        if a == b { return true }
        return isDay(first, a) && (settled || isDay(second, b)) && first.prefix(10) == second.prefix(10)
    }
}

struct CaseBand: View {
    let study: CompanyStudy
    var openModel: (() -> Void)? = nil
    @State private var selection: StudyCases.Row?
    @Environment(\.dynamicTypeSize) private var type

    var body: some View {
        if study.source["company"]["assetType"].string == "stock" {
            let cases = StudyCases(study)
            Surface(inset: 13, gap: 8) {
                HStack(spacing: 2) {
                    Text(cases.title).font(.subheadline.weight(.medium)).fixedSize(horizontal: false, vertical: true)
                        .accessibilityAddTraits(.isHeader)
                    Spacer(minLength: 0)
                    if let openModel {
                        Button(action: openModel) {
                            Image(systemName: "arrow.up.right").font(.subheadline.weight(.medium))
                                .frame(width: 44, height: 44).contentShape(Rectangle())
                        }.foregroundStyle(Paint.violet)
                            .accessibilityLabel("Open valuation").accessibilityIdentifier("cases.valuation")
                    }
                    if cases.source != .unavailable {
                        Button { selection = cases.rows[1] } label: {
                            Image(systemName: "info.circle").frame(width: 44, height: 44)
                        }
                        .accessibilityLabel("Scenario details and assumptions")
                        .accessibilityIdentifier("cases.details")
                    }
                }
                if let reference = cases.reference, let date = cases.referenceDate {
                    let basis = cases.settled ? "Closing price" : "Reference"
                    Caption(basis + " " + amount(reference, cases) + " · " + StudyDate.observation(date, settled: cases.settled))
                } else if cases.source != .unavailable {
                    Caption("No dated price in this currency for comparison.")
                }
                if cases.source != .unavailable { scenarioRows(cases) }
                switch cases.source {
                case .unavailable:
                    Caption(cases.explanation)
                case .history:
                    Caption("Based on past prices. No valuation available.")
                case .analyst:
                    if let stamp = cases.asOf { Caption("Analyst opinions as of " + StudyDate.session(stamp)) }
                case .model:
                    if let end = cases.end { Caption("Fiscal period ending " + StudyDate.session(end)) }
                    else if let reference = cases.reference {
                        if cases.rows.allSatisfy({ ($0.target ?? reference) < reference }) {
                            Caption("All three values fall below the reference price.")
                        } else if cases.rows.allSatisfy({ ($0.target ?? reference) > reference }) {
                            Caption("All three values exceed the reference price.")
                        }
                    }
                }
            }
            .sheet(item: $selection) { row in
                NavigationStack {
                    details(row, cases)
                        .navigationTitle(study.symbol + " · " + row.label)
                        .navigationBarTitleDisplayMode(.inline)
                        .toolbar { CloseButton() }
                }.presentationDetents([.medium, .large])
            }
            .onChange(of: study.created) { _, _ in selection = nil }
        }
    }

    private func amount(_ value: Double, _ cases: StudyCases) -> String {
        money(value, cases.currency, detail: abs(value) > 0 && abs(value) < 1)
    }

    private func color(_ row: StudyCases.Row) -> Color {
        [Paint.loss, Paint.violet, Paint.green][row.id]
    }

    @ScaledMetric(relativeTo: .subheadline) private var figureSize: CGFloat = 15
    @Environment(\.legibilityWeight) private var legibility

    private struct Scenario: Identifiable {
        let item: StudyCases.Row
        let price: String
        let change: String?
        var id: Int { item.id }
    }
    private struct Scale {
        let peak: Double
        let reference: Double?
        let nameWidth: CGFloat
        let priceWidth: CGFloat
        let changeWidth: CGFloat
    }

    // All three bars share a baseline, a price scale and a fixed reference
    // marker, even when one price needs twice as many digits as another.
    private func scenarioRows(_ cases: StudyCases) -> some View {
        let rows = cases.rows.map { row in
            Scenario(item: row, price: row.target.map { amount($0, cases) } ?? "—",
                     change: row.change.map { pct($0) })
        }
        let font = UIFont.monospacedDigitSystemFont(ofSize: figureSize, weight: legibility == .bold ? .bold : .medium)
        func width(_ labels: [String]) -> CGFloat {
            labels.reduce(0) { largest, string in
                let size = (string as NSString).size(withAttributes: [.font: font])
                return max(largest, ceil(size.width) + 4)
            }
        }
        let scale = Scale(peak: max(cases.reference ?? 0, cases.rows.compactMap(\.target).max() ?? 0),
                          reference: cases.reference, nameWidth: width(rows.map { $0.item.label }),
                          priceWidth: width(rows.map(\.price)), changeWidth: width(rows.compactMap(\.change)))
        return Group {
            if type.isAccessibilitySize {
                scenarioTable(rows, scale: scale, stacked: true)
            } else {
                ViewThatFits(in: .horizontal) {
                    scenarioTable(rows, scale: scale, stacked: false)
                    scenarioTable(rows, scale: scale, stacked: true)
                }
            }
        }
    }

    private func scenarioTable(_ rows: [Scenario], scale: Scale, stacked: Bool) -> some View {
        VStack(spacing: 0) {
            ForEach(rows) { row in
                if row.id != rows.first?.id { Divider().opacity(0.6) }
                Button { selection = row.item } label: {
                    cell(row, scale: scale, stacked: stacked)
                }
                .buttonStyle(.plain).disabled(row.item.target == nil)
                .accessibilityLabel(row.item.label)
                .accessibilityValue(Text(verbatim: row.price + (row.change.map { ", " + $0 + " versus reference" } ?? "")))
                .accessibilityHint("View scenario details")
                .accessibilityIdentifier("cases." + row.item.label.lowercased().replacingOccurrences(of: " ", with: "-"))
            }
        }
    }

    private func cell(_ row: Scenario, scale: Scale, stacked: Bool) -> some View {
        let tone = color(row.item)
        let price = Text(row.price).fontWeight(.medium).foregroundStyle(Paint.ink)
        let label = Text(row.item.label).fontWeight(.medium).foregroundStyle(tone)
        let change = Text(row.change ?? "").foregroundStyle(Paint.direction(row.item.change))
        let plot = bar(row.item.target ?? 0, scale, tone)
        return Group {
            if stacked {
                VStack(alignment: .leading, spacing: 4) {
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 8) {
                            label.fixedSize()
                            Spacer(minLength: 0)
                            price.fixedSize()
                            if row.change != nil { change.fixedSize() }
                        }
                        VStack(alignment: .leading, spacing: 3) {
                            label
                            price
                            if row.change != nil { change }
                        }
                    }
                    plot
                }.padding(.vertical, 7)
            } else {
                HStack(spacing: 8) {
                    label.fixedSize().frame(width: scale.nameWidth, alignment: .leading)
                    plot.frame(minWidth: 54, maxWidth: .infinity)
                    price.fixedSize().frame(width: scale.priceWidth, alignment: .trailing)
                    if scale.changeWidth > 0 {
                        change.fixedSize().frame(width: scale.changeWidth, alignment: .trailing)
                    }
                    Image(systemName: "chevron.right").font(.caption).foregroundStyle(Paint.muted).accessibilityHidden(true)
                }
            }
        }
        .font(.system(size: figureSize)).monospacedDigit().multilineTextAlignment(.leading)
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        .contentShape(Rectangle())
    }

    private func bar(_ value: Double, _ scale: Scale, _ tone: Color) -> some View {
        GeometryReader { proxy in
            let width = max(0, proxy.size.width)
            ZStack(alignment: .leading) {
                Capsule().fill(Paint.muted.opacity(0.14)).frame(height: 5)
                if scale.peak > 0 {
                    Capsule().fill(tone).frame(width: width * CGFloat(value / scale.peak), height: 5)
                    if let ref = scale.reference {
                        Capsule().fill(Paint.ink).frame(width: 2, height: 11)
                            .offset(x: max(0, width - 2) * CGFloat(ref / scale.peak))
                    }
                }
            }.frame(height: 11)
        }.frame(height: 11).accessibilityHidden(true)
    }

    private func details(_ row: StudyCases.Row, _ cases: StudyCases) -> some View {
        ContentPage {
            if let target = row.target {
                AuroraPanel(tint: color(row)) {
                    Readout(name: cases.title, value: amount(target, cases), color: color(row))
                    if let ref = cases.reference {
                        ValueLine(cases.settled ? "Settled close" : "Reference price", amount(ref, cases))
                        if let change = row.change { ValueLine("Change from reference", pct(change)) }
                        ValueLine("Difference per share", (target > ref ? "+" : "") + amount(target - ref, cases))
                        Caption("The marker on each bar shows the reference price on a common scale.")
                    }
                    if let annual = row.annual { ValueLine("Annualized change", pct(annual)) }
                }
            }
            if let date = cases.referenceDate {
                ValueLine("Price observed", StudyDate.observation(date, settled: cases.settled))
            }
            if let date = cases.asOf, cases.source != .history,
               !StudyDate.matches(date, cases.referenceDate, settled: cases.settled) {
                ValueLine("Data as of", StudyDate.observation(date))
            }
            if let end = cases.end { ValueLine("Fiscal period ends", StudyDate.session(end)) }
            if let years = cases.horizon { ValueLine("Years to period end", number(years, digits: 1)) }
            switch cases.source {
            case .model:
                SectionTitle("Assumptions and limits")
                Caption("The three cases use different assumptions. The base case carries no assigned probability.")
            case .history:
                SectionTitle("Historical price risk")
                Caption("The range reflects past price swings. It cannot predict future returns.")
            case .analyst:
                SectionTitle("Published analyst targets")
                Caption("These are the low, consensus and high targets reported by analysts.")
            case .unavailable:
                EmptyView()
            }
            if cases.source != .model { SectionTitle("Why the model is unavailable") }
            Caption(cases.explanation)
        }
    }
}

struct CashModel: View {
    let study: CompanyStudy
    @State private var growth = 10.0
    @State private var rate = 10.0
    @State private var terminal = 3.0
    @State private var calculation: (key: [Double], value: Datum)?
    @State private var failure: [Double]?
    private func control(_ name: String, _ binding: Binding<Double>, _ range: ClosedRange<Double>) -> some View {
        VStack(spacing: 1) {
            ValueLine(name, figure(binding.wrappedValue,"%"))
            Slider(value: binding,in: range,step: 0.5).accessibilityLabel(name)
        }
    }
    var body: some View {
        let decision = study.model["decision"]
        let currency = decision["currency"].string ?? study.currency
        let spot = study.source["quote"]["price"].numeric
        if study.source["company"]["assetType"].string == "stock" {
            EarningsCaseLink(study: study).id(study.created)
        }
        if decision["modelEligible"].text == "Yes", let cash = decision["modelCashFlowPerShare"].numeric, cash > 0,
           currency == study.currency, let spot, spot > 0 {
            // Never show the prior estimate under a new set of assumptions.
            let key = [growth, rate, terminal, spot, cash]
            let output = calculation?.key == key ? calculation?.value : nil
            Surface(inset: 13, gap: 8) {
                Text("10-year cash flow").font(.headline.weight(.medium)).accessibilityAddTraits(.isHeader)
                ResearchColumns(minimum: 125) {
                    Readout(name: "Model per share", value: figure(output?["value"].numeric,"money",currency), color: Paint.green)
                    Readout(name: "Price", value: money(spot,currency))
                }
                if let asOf = study.source["quote"]["asOf"].string {
                    let label = study.source["quote"]["stale"].raw as? Bool == true ? "Dated reference" : "Quote"
                    Caption(label + " · " + StudyDate.observation(asOf))
                }
                assumptions(cash, currency: currency)
                if failure == key { Caption("The cash flow model is unavailable for these assumptions.") }
                else {
                    ZStack {
                        ResearchColumns(minimum: 128) {
                            Readout(name: "Implied growth", value: figure(output?["growth"].numeric,"%"))
                            Readout(name: "Implied return", value: figure(output?["rate"].numeric,"%"))
                        }.opacity(output == nil ? 0 : 1).accessibilityHidden(output == nil)
                        if output == nil { WaitingLine("Updating cash flow") }
                    }
                    if output?["growth"].missing == true || output?["rate"].missing == true {
                        Caption("A dash means no solution in range.")
                    }
                }
            }.task(id: key) {
                failure = nil
                guard output == nil else { return }
                let input = ["cashFlow":cash,"growth":growth,"discount":rate,"terminal":terminal]
                do {
                    if calculation != nil { try await Task.sleep(for: .milliseconds(65)) }
                    try Task.checkCancellation()
                    let result = try await Calculations.shared.call(Datum(["mode":"cash","input":input,"price":spot]))
                    try Task.checkCancellation()
                    calculation = (key, result)
                } catch { if !Task.isCancelled { failure = key } }
            }
        } else {
            DisclosureGroup("Cash flow model unavailable") {
                Caption("This model requires an eligible business, positive cash flow per share and a matching quote currency.")
            }
        }
    }

    private func assumptions(_ cash: Double, currency: String) -> some View {
        let initial = number(growth) + "% growth"
        let discount = number(rate) + "% discount"
        let finalRate = number(terminal) + "% terminal"
        return DisclosureGroup {
            ValueLine("Starting cash flow per share", figure(cash, "money", currency))
            control("Initial growth", $growth, -10...40)
            control("Discount rate", $rate, 6...25)
            control("Terminal growth", $terminal, 0...5)
            Caption("Growth reaches the terminal rate in ten years. Implied rates hold the other inputs fixed.")
            Button("Reset rates") { growth = 10; rate = 10; terminal = 3 }
                .font(.footnote.weight(.medium)).frame(minHeight: 44)
        } label: {
            VStack(alignment: .leading, spacing: 3) {
                Text("Edit rates").font(.subheadline.weight(.medium)).foregroundStyle(Paint.violet)
                Text([initial, discount, finalRate].joined(separator: " · "))
                    .font(.footnote.monospacedDigit()).foregroundStyle(Paint.muted)
            }
        }
    }
}

struct MethodComparison: View {
    let study: CompanyStudy
    var body: some View {
        let comparison = study.model["lenses"]
        let methods = comparison["lenses"].list
        if !methods.isEmpty {
            let currency = comparison["currency"].string ?? study.currency
            Surface(inset: 13, gap: 6) {
                Text("Compare methods").font(.headline.weight(.medium)).accessibilityAddTraits(.isHeader)
                ForEach(methods.indices, id: \.self) { index in
                    if index > 0 { Divider() }
                    methodRow(methods[index], currency: currency)
                }
            }
        }
    }

    private func methodRow(_ method: Datum, currency: String) -> some View {
        let track = method["track"]
        let date = method["asOf"].string.map { StudyDate.observation($0) }
        let dates = [method["horizon"].string, date].compactMap { $0 }
        return DisclosureGroup {
            if method["kind"].string == "analyst", method["bear"].missing, method["bull"].missing,
               let consensus = method["base"].numeric {
                ValueLine("Consensus target", money(consensus, currency, detail: consensus < 1))
            } else {
                prices(method, currency: currency)
            }
            if let note = method["note"].string, !note.isEmpty { Caption(note) }
            if track["available"].raw as? Bool == true {
                ValueLine("Inside range", track["inside"].text + " / " + track["tests"].text)
                ValueLine("Coverage", figure(track["hitRate"].numeric, "%"))
                if let verdict = track["verdict"].string { Caption(human(verdict)) }
            }
        } label: {
            VStack(alignment: .leading, spacing: 3) {
                Text(method["label"].text).font(.subheadline.weight(.medium))
                if !dates.isEmpty { Caption(dates.joined(separator: " · ")) }
            }
        }
    }

    private func prices(_ method: Datum, currency: String) -> some View {
        let analyst = method["kind"].string == "analyst"
        let names = analyst ? ["Low target", "Consensus", "High target"] : ["Bear", "Base", "Bull"]
        let colors = [Paint.loss, Paint.violet, Paint.green]
        let values = ["bear", "base", "bull"].map { key in
            method[key].numeric.map { money($0, currency, detail: $0 > 0 && $0 < 1) } ?? "—"
        }
        return ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) {
                ForEach(names.indices, id: \.self) { i in
                    Readout(name: names[i], value: values[i], color: colors[i])
                        .fixedSize().frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            VStack(spacing: 4) {
                ForEach(names.indices, id: \.self) { i in ValueLine(names[i], values[i]) }
            }
        }
    }
}

struct FilingBridge: View {
    let study: CompanyStudy
    let scope: String
    @State private var picked = ""
    @State private var previousYear = true
    @Environment(\.dynamicTypeSize) private var type
    private func comparisonTable(_ current: Datum, prior: Datum?, currency: String) -> some View {
        let headings = prior == nil ? ["Measure", "Selected"] : ["Measure", "Prior", "Selected", "Change"]
        let fields = [("revenue","Revenue"), ("operatingIncome","Operating profit"),
                      ("netIncome","Net income"), ("fcf","Free cash flow"),
                      ("margin","Operating margin"), ("fcfMargin","FCF margin")]
        let rows: [[String]] = fields.compactMap { key, label in
            guard let value = current[key].numeric else { return nil }
            let isMargin = key == "margin" || key == "fcfMargin"
            let unit = isMargin ? "%" : "money"
            let selected = figure(value, unit, currency)
            guard let prior else { return [label, selected] }
            guard let base = prior[key].numeric else { return [label, "—", selected, "—"] }
            let delta = value - base
            let difference = isMargin ? number(delta) + " pp" : figure(delta, unit, currency)
            return [label, figure(base, unit, currency), selected, (delta > 0 ? "+" : "") + difference]
        }
        return MetricTable(headers: headings, rows: rows)
    }

    private func comparison(_ current: Datum, in entries: [Datum]) -> Datum? {
        guard let date = parseStamp(current["end"].string) else { return nil }
        let days: ClosedRange<Double> = scope == "annual" || previousYear ? 345...385 : 72...111
        return entries.last { item in
            guard let day = parseStamp(item["end"].string),
                  let currency = item["currency"].string, currency == current["currency"].string,
                  item["basis"].text == current["basis"].text else { return false }
            return days.contains(date.timeIntervalSince(day)/86400)
        }
    }
    var body: some View {
        let rows = study.model[scope].list
        if let current = rows.first(where: { $0["end"].text == picked }) ?? rows.last {
            let prior = comparison(current, in: rows)
            let ccy = current["currency"].string ?? study.currency
            Surface {
                let layout = type >= .xxLarge ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout())
                layout {
                    Kicker(title: "Statement comparison", color: Paint.green)
                    if type < .xxLarge { Spacer(minLength: 4) }
                    Picker("Period end", selection: Binding(get: { current["end"].text }, set: { picked = $0 })) {
                        ForEach(rows.indices.reversed(),id: \.self) { index in
                            Text(StudyDate.session(rows[index]["end"].string)).tag(rows[index]["end"].text)
                        }
                    }.pickerStyle(.menu).labelsHidden().frame(minHeight: 44)
                }
                if scope != "annual" {
                    Picker("Compare with",selection: $previousYear) {
                        Text("Prior quarter").tag(false)
                        Text("Year ago").tag(true)
                    }.aurynChoice(minimum: 219)
                }
                if let prior {
                    Caption("Compared with " + StudyDate.session(prior["end"].string) + " · " + ccy)
                } else { Caption("No prior period with matching dates, currency and accounting basis.") }
                comparisonTable(current, prior: prior, currency: ccy)
                if prior != nil { Caption("Margin changes are in percentage points (pp).") }
            }
        }
    }
}


// Keep price requirements on the report's observation clock, including historical demos.
struct EarningsRequirement: View {
    let study: CompanyStudy
    @State private var forecast: Datum?
    @State private var fiscal: [Datum] = []
    @State private var sharedReference = false
    @State private var editing = false
    @State private var horizon = "years:3"
    @State private var desired = 8.0
    @State private var multiple = 25.0
    @State private var output: (key: Inputs, result: Datum)?
    @State private var lastSubmission: Date?
    @Environment(\.dynamicTypeSize) private var type
    private struct Inputs: Equatable {
        let price: Double
        let id: String
        let years: Double
        let estimate: Double?
        let annualReturn: Double
        let multiple: Double
    }
    private var inputs: Inputs? {
        guard let price = forecast?["price"].numeric else { return nil }
        let selected = fiscal.first { $0["id"].string == horizon }
        let years = selected?["years"].numeric ?? Double(horizon.split(separator: ":").last ?? "3") ?? 3
        return Inputs(price: price, id: horizon, years: years, estimate: selected?["eps"].numeric,
                      annualReturn: desired, multiple: multiple)
    }
    private func cash(_ n: Double?) -> String {
        guard let n else { return "—" }
        return money(n,study.currency,detail: n < 1)
    }
    var body: some View {
        let key = inputs
        VStack(alignment: .leading, spacing: 10) {
            if let forecast {
                if forecast["usable"].raw as? Bool == true, let key {
                    if !sharedReference { reference(forecast) }
                    assumptions(key)
                    if let output, let eps = output.result["requiredEps"].numeric {
                        // Preserve the measured height through rapid stepper changes.
                        // Never present the previous estimate for different inputs.
                        let updating = output.key != key
                        VStack(alignment: .leading, spacing: 6) {
                            outcomes(output.result, eps: eps, key: output.key)
                        }
                        .opacity(updating ? 0 : 1)
                        .accessibilityHidden(updating).allowsHitTesting(!updating)
                        .overlay {
                            if updating { WaitingLine("Updating earnings") }
                        }
                    } else if output?.key == key {
                        Caption("Choose a positive earnings multiple and a horizon of ten years or less.")
                    } else {
                        WaitingLine("Calculating earnings").frame(minHeight: 90)
                    }
                } else { Caption("This model needs a recent stock price in the listing currency.") }
            } else { WaitingLine("Reading forecast dates") }
        }
        .task(id: study.created) {
            // Lazy stacks can remount an offscreen panel. Keep the user's
            // selected date while this report stays in the viewport.
            guard forecast?.missing != false else { return }
            let value = try? await study.result(.horizons)
            guard !Task.isCancelled else { return }
            // Only fold the price into the calculation details when the next
            // card shows the same amount, currency and observation time.
            let cases = StudyCases(study)
            sharedReference = cases.currency == study.currency && cases.reference == value?["price"].numeric
                && StudyDate.matches(value?["date"].string, cases.referenceDate, settled: cases.settled)
            forecast = value ?? .empty
            fiscal = value?["horizons"].list ?? []
            horizon = value?["initial"].string ?? "years:3"
        }
        .task(id: key) {
            guard let key, output?.key != key else { return }
            // A single tap runs immediately. Coalesce repeated edits before
            // they queue more work on the shared calculation actor.
            if let lastSubmission, Date().timeIntervalSince(lastSubmission) < 0.09 {
                do { try await Task.sleep(for: .milliseconds(40)) } catch { return }
            }
            guard !Task.isCancelled else { return }
            lastSubmission = Date()
            var args = ["price": key.price, "years": key.years, "multiple": key.multiple, "annualReturn": key.annualReturn]
            if let eps = key.estimate { args["eps"] = eps }
            let result = try? await Calculations.shared.call(Datum(["mode":"eps","input":args] as [String:Any]))
            guard !Task.isCancelled else { return }
            output = (key, result ?? .empty)
        }
    }
    private func reference(_ info: Datum) -> some View {
        let settled = study.atlas["decision"]["reference"]["basis"].string == "settled-close"
        let date = StudyDate.observation(info["date"].string, settled: settled)
        return Caption("Reference " + cash(info["price"].numeric) + " · " + date)
    }
    private func assumptions(_ key: Inputs) -> some View {
        let term = key.id.hasPrefix("years:") ? (key.years == 1 ? "1 year" : number(key.years) + " years") : StudyDate.session(key.id)
        let summary = term + " · " + number(key.annualReturn) + "% per year · " + number(key.multiple) + "× P/E"
        return DisclosureGroup(isExpanded: $editing) {
            controls
            Button("Reset assumptions") {
                desired = 8
                multiple = 25
                horizon = forecast?["initial"].string ?? "years:3"
            }.font(.footnote.weight(.medium)).frame(minHeight: 44)
        } label: {
            VStack(alignment: .leading, spacing: 3) {
                Text("Edit assumptions").font(.subheadline.weight(.medium)).foregroundStyle(Paint.violet)
                if !editing { Text(summary).font(.footnote.monospacedDigit()).foregroundStyle(Paint.muted) }
            }.frame(minHeight: 44)
        }
    }
    @ViewBuilder private var controls: some View {
        let axis = type >= .xxLarge ? AnyLayout(VStackLayout(alignment:.leading)) : AnyLayout(HStackLayout())
        axis {
            Text("Target date").font(.subheadline.weight(.medium))
            if type < .xxLarge { Spacer(minLength: 0) }
            Picker("Target date", selection: $horizon) {
                ForEach(fiscal.indices, id: \.self) { i in
                    let id = fiscal[i]["id"].text
                    Text(StudyDate.session(id)).tag(id)
                }
                ForEach([1,3,5], id: \.self) { n in
                    Text(n == 1 ? "1 year" : "\(n) years").tag("years:\(n)")
                }
            }.pickerStyle(.menu).labelsHidden().frame(minHeight: 44)
        }
        adjustment("Annual return", $desired, in: -99...100, unit: "%")
        adjustment("Future P/E", $multiple, in: 1...200, unit: "×")
    }

    private func adjustment(_ title: String, _ value: Binding<Double>, in bounds: ClosedRange<Double>,
                            unit: String) -> some View {
        let label = title + "  " + number(value.wrappedValue) + unit
        let layout = type >= .xxLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2))
                                     : AnyLayout(HStackLayout(spacing: 6))
        return layout {
            Text(label).font(.subheadline.weight(.medium)).monospacedDigit().accessibilityHidden(true)
            if type < .xxLarge { Spacer(minLength: 0) }
            Stepper(title, value: value, in: bounds, step: 0.5)
                .labelsHidden().frame(minHeight: 44)
                .accessibilityLabel(title).accessibilityValue(number(value.wrappedValue) + unit)
        }
    }

    @ViewBuilder private func outcomes(_ result: Datum, eps: Double, key: Inputs) -> some View {
        let layout = type >= .xxLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
                                     : AnyLayout(HStackLayout(alignment: .top, spacing: 10))
        layout {
            Readout(name: "Required EPS", value: cash(eps), color: Paint.violet)
            Readout(name: "Target price", value: cash(result["requiredPrice"].numeric))
        }
        .padding(.vertical, 4)
        if let estimate = key.estimate, estimate > 0, let gap = result["gapPercent"].numeric {
            DisclosureGroup {
                let peak = max(eps, estimate)
                bar("Required EPS",eps,peak,Paint.violet)
                bar("Analyst estimate",estimate,peak,Paint.green)
                ValueLine("Price at estimated EPS",cash(result["consensusPrice"].numeric))
                ValueLine("Implied annual return",pct(result["consensusAnnualReturn"].numeric))
            } label: {
                Text(pct(gap) + " vs analyst EPS of " + cash(estimate)).font(.footnote.monospacedDigit())
            }
        } else if !key.id.hasPrefix("years:") {
            Caption("No comparable positive EPS estimate for this date.")
        } else if !fiscal.isEmpty {
            Caption("Choose a fiscal date to compare analyst estimates.")
        } else {
            Caption("No matching analyst estimates.")
        }
        DisclosureGroup("How this is calculated") {
            if sharedReference, let forecast { reference(forecast) }
            Caption("The target applies your annual return to the reference price. Required EPS equals the target divided by your P/E. Excludes dividends, fees and taxes.")
        }.font(.footnote.weight(.medium))
    }
    private func bar(_ title:String, _ amount:Double, _ peak:Double, _ tint:Color) -> some View {
        VStack(alignment:.leading, spacing:5) {
            ValueLine(title,cash(amount))
            ProgressView(value:amount,total:peak).tint(tint)
        }.accessibilityElement(children:.combine)
    }
}

// The account stores one custom operating-company case per symbol. This model
// is independent of the reference Atlas cases and the cash flow sensitivity.
private struct EarningsCaseLink: View {
    let study: CompanyStudy
    @EnvironmentObject private var store: Store
    private struct Opening: Identifiable { let id: UUID }
    @State private var opening: Opening?
    var body: some View {
        Button { opening = Opening(id: store.generation) } label: {
            HStack(spacing: 12) {
                Glyph(name: "chart.xyaxis.line", color: Paint.violet)
                VStack(alignment: .leading, spacing: 4) {
                    Text("Your earnings case").font(.headline.weight(.medium)).foregroundStyle(Paint.ink)
                    Caption("Adjust growth, margins and exit P/E over 1, 3 or 5 years.")
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").font(.caption.weight(.medium)).foregroundStyle(Paint.violet)
            }
            .padding(13).background(Paint.violet.opacity(0.08), in: RoundedRectangle(cornerRadius: 16))
            .multilineTextAlignment(.leading).contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityIdentifier("valuation.custom")
            .sheet(item: $opening) { item in
                EarningsCasePage(study: study, account: item.id)
            }
    }
}

private struct EarningsDraft: Equatable {
    var years = 3
    var selected = "Base"
    var input: [String: Double] = [:]
    // The engine returns all three cases in one calculation. Selecting a
    // different line only changes its emphasis and the selection we save.
    struct Projection: Equatable {
        let years: Int
        let input: [String: Double]
    }
    var projection: Projection { Projection(years: years, input: input) }
    var payload: [String: Any] { ["input": input, "years": years, "selected": selected] }
    init() {}
    init?(_ record: Datum) {
        guard let n = record["years"].numeric, let y = Int(exactly: n), [1,3,5].contains(y),
              let name = record["selected"].string, ["Bear","Base","Bull"].contains(name),
              let values = record["input"].decode([String: Double].self), values.count == 7 else { return nil }
        input = values
        years = y
        selected = name
    }
}

private struct EarningsCasePage: View {
    let study: CompanyStudy
    let account: UUID
    @EnvironmentObject private var store: Store
    @State private var base: Datum?
    @State private var edit = EarningsDraft()
    @State private var output: Datum?
    @State private var confirmed: EarningsDraft.Projection?
    @State private var saved: Datum?
    @State private var ready = false
    @State private var saving = false
    @State private var loadFailed = false
    @State private var incompatible = false
    @State private var invalid = false
    @State private var feedback: String?
    @State private var revision: String?
    private var key: String { "scenario:" + study.symbol }
    private var calculated: Bool {
        !invalid && confirmed == edit.projection && output != nil
    }
    private var canSync: Bool {
        guard store.generation == account, store.signedIn, let session = store.snapshot,
              session.marketEnabled, !session.demo, session.access.preview == nil,
              session.access.features.value == true, study.source["demo"].raw as? Bool != true,
              study.source["isPreview"].raw as? Bool != true else { return false }
        return true
    }
    var body: some View {
        NavigationStack {
            ContentPage {
                if store.generation != account {
                    Caption("Reopen this report in your current account.")
                } else if let base {
                    if base["input"].missing {
                        Caption("This case needs recent positive annual earnings, revenue and matching diluted shares in the quote currency. Sector-specific models and foreign listings are excluded.")
                    } else {
                        controls(base)
                        if invalid { Caption("Check your assumptions and try again.") }
                        else if let output {
                            EarningsPaths(report: output, study: study, selected: $edit.selected)
                                .opacity(calculated ? 1 : 0).disabled(saving || !calculated)
                                .accessibilityHidden(!calculated)
                                .overlay { if !calculated { WaitingLine("Updating cases") } }
                        } else { WaitingLine("Calculating cases") }
                        syncControls
                    }
                } else if loadFailed {
                    RetryLine(message: "Couldn’t read the current reporting period.") { Task { await start() } }
                } else { WaitingLine("Checking financials") }
            }
            .navigationTitle(study.symbol + " · Your case").navigationBarTitleDisplayMode(.inline)
            .toolbar { CloseButton() }
        }
        .interactiveDismissDisabled(saving)
        .task { await start() }
        .task(id: edit.projection) { await recalculate() }
        .onChange(of: edit) { _, _ in
            if feedback == "Saved to your account." { feedback = nil }
        }
    }

    private func controls(_ base: Datum) -> some View {
        Surface {
            Text("Custom earnings projection").font(.headline.weight(.medium))
            Caption(StudyDate.session(base["baselineDate"].string) + " · " + base["currency"].text + " · Annual financials")
            Picker("Projection horizon", selection: $edit.years) {
                ForEach([1, 3, 5], id: \.self) { n in Text(n == 1 ? "1 year" : "\(n) years").tag(n) }
            }.aurynChoice(minimum: 215)
            DisclosureGroup("Adjust base assumptions") {
                slider("Annual revenue growth", "growth", -50...70)
                slider("Net margin", "margin", 0.5...100)
                slider("Exit P/E", "multiple", 0.5...100)
                slider("Annual dilution", "dilution", 0...30)
                slider("Required return", "discount", 0.5...30)
                Button("Reset to baseline") {
                    if var initial = EarningsDraft(base) {
                        initial.years = edit.years
                        edit = initial
                        feedback = nil
                    }
                }.frame(minHeight: 44)
                Caption("Bear lowers growth by 10 points, margin by 20% and P/E by 25%, and adds 2 points of dilution. Bull raises growth by 10 points, margin by 10% and P/E by 25%, capped at 100% margin and 100× P/E.")
            }
            Caption("The initial 0% growth and 20× P/E are examples. These scenarios have no assigned probabilities.")
        }.disabled(saving)
    }
    private func slider(_ label: String, _ field: String, _ range: ClosedRange<Double>) -> some View {
        let value = edit.input[field] ?? range.lowerBound
        let control = Binding<Double>(get: { min(range.upperBound, max(range.lowerBound, value)) },
                                      set: { edit.input[field] = $0; feedback = nil })
        return VStack(spacing: 3) {
            ValueLine(label, number(value) + (field == "multiple" ? "×" : "%"))
            Slider(value: control, in: range, step: 0.5).accessibilityLabel(label)
        }
    }

    @ViewBuilder private var syncControls: some View {
        if canSync {
            Surface {
                if loadFailed {
                    RetryLine(message: "Couldn’t verify your saved case.") { Task { await loadRecord() } }
                } else if incompatible {
                    Caption("The saved case uses a different currency or unsupported assumptions. It was left unchanged.")
                } else if ready {
                    if let saved {
                        let date = stampText(saved["savedAt"].string)
                        let years = saved["years"].text
                        let selected = saved["selected"].text
                        Caption("Saved \(date) · \(years)Y \(selected)")
                        Caption("Original baseline " + StudyDate.session(saved["baselineDate"].string) + ". Restoring uses this report’s current revenue and shares.")
                        Button("Restore saved assumptions") {
                            if let restored = EarningsDraft(saved) {
                                edit = restored
                                feedback = "Applied to the current financials."
                            }
                        }.frame(minHeight: 44).disabled(saving)
                        .accessibilityIdentifier("valuation.restore")
                    }
                    Button(saving ? "Saving…" : (saved == nil ? "Save custom case" : "Replace saved custom case")) {
                        Task { await save() }
                    }.buttonStyle(SolidAction())
                        .disabled(saving || store.writing || store.busy || !calculated)
                        .accessibilityIdentifier("valuation.save")
                } else if output != nil || invalid { WaitingLine("Checking saved case") }
                if let feedback { Caption(feedback) }
            }
        } else {
            Caption("Saving is available with a signed-in account outside preview mode.")
        }
    }
    private func start() async {
        loadFailed = false
        do {
            let source = Datum(["mode":"earningsPlan", "r": study.source.raw])
            let result = try await Calculations.shared.call(source)
            try Task.checkCancellation()
            base = result
            guard let initial = EarningsDraft(result) else { return }
            edit = initial
            if canSync { await loadRecord() }
        } catch { if !Task.isCancelled { loadFailed = true } }
    }
    private func recalculate() async {
        guard let base, !edit.input.isEmpty else { return }
        invalid = false
        let requested = edit.projection
        guard confirmed != requested || output == nil else { return }
        do {
            try await Task.sleep(for: .milliseconds(90))
            guard requested == edit.projection else { return }
            let request = Datum(["mode":"earningsPlan", "base": base.raw, "edit": edit.payload])
            let result = try await Calculations.shared.call(request)
            try Task.checkCancellation()
            guard requested == edit.projection else { return }
            if result["cases"].list.count == 3, EarningsDraft(result["draft"])?.projection == requested {
                confirmed = requested
                output = result
            } else { invalid = true }
        } catch { if !Task.isCancelled { invalid = true } }
    }
    private func currentRecord() async throws -> Datum? {
        guard canSync else { throw CancellationError() }
        let response: Datum = try await store.request("documents", ["kind":"view"])
        guard canSync, response["documents"].raw is [Any] else { throw RequestFailure(code: 409) }
        let rows = response["documents"].list
        let matches = rows.filter { $0["key"].string == key }
        guard matches.count <= 1, !matches.isEmpty || rows.count < 200 else { throw RequestFailure(code: 409) }
        return matches.first
    }
    private func loadRecord() async {
        guard let base, canSync else { return }
        loadFailed = false
        ready = false
        incompatible = false
        saved = nil
        revision = nil
        do {
            if let doc = try await currentRecord() {
                let body = doc["body"]
                guard let stamp = doc["updated_at"].string, body["symbols"].list.map(\.text) == [study.symbol],
                      body["scenarioCase"].isGroup else { throw RequestFailure(code: 409) }
                let request = Datum(["mode":"earningsPlan","base":base.raw,"restore":body["scenarioCase"].raw])
                let restored = try await Calculations.shared.call(request)
                guard EarningsDraft(restored) != nil else {
                    incompatible = true
                    return
                }
                revision = stamp
                saved = restored
            }
            try Task.checkCancellation()
            ready = canSync
        } catch { if !Task.isCancelled { loadFailed = true } }
    }
    private func save() async {
        guard canSync, ready, !saving, let base, calculated else { return }
        saving = true
        defer { saving = false }
        feedback = nil
        let request = Datum(["mode":"earningsPlan","base":base.raw,"edit":edit.payload,
                             "savedAt":Date().ISO8601Format()])
        do {
            let result = try await Calculations.shared.call(request)
            let clean = result["draft"]
            guard let checked = EarningsDraft(clean), checked == edit else { throw RequestFailure(code: 422) }
            let current = try await currentRecord()
            guard canSync, current?["updated_at"].string == revision, (current != nil) == (saved != nil) else {
                await loadRecord()
                feedback = "The saved case changed elsewhere. Review it before replacing it."
                return
            }
            let body: [String:Any] = ["name":study.symbol + " custom earnings case",
                                      "symbols":[study.symbol], "scenarioCase":clean.raw]
            try await store.save("documents", values: ["kind":"view","key":key,"body":body])
            guard canSync else { return }
            feedback = "Saved to your account."
            await loadRecord()
        } catch { if canSync { feedback = "Couldn’t save. Check your connection and try again." } }
    }
}

private struct EarningsPaths: View {
    let report: Datum
    let study: CompanyStudy
    @Binding var selected: String
    @Environment(\.dynamicTypeSize) private var type
    private var cases: [Datum] { report["cases"].list }
    private var quote: Double? { study.source["quote"]["price"].numeric.flatMap { $0 > 0 ? $0 : nil } }
    private var years: String { report["draft"]["years"].text }
    private func ink(_ name: String) -> Color {
        if name == "Bear" { return Paint.loss }
        return name == "Bull" ? Paint.green : Paint.violet
    }
    var body: some View {
        Surface {
            Text("Illustrative price in year " + years).font(.headline.weight(.medium))
            if let quote {
                Caption("Total price change from " + money(quote, study.currency) + " · " + StudyDate.observation(study.source["quote"]["asOf"].string))
            }
            ForEach(cases.indices, id: \.self) { index in line(cases[index]) }
            paths
            let rows = cases.first { $0["name"].string == selected }?["rows"].list ?? []
            if let discounted = rows.last?["presentValue"].numeric {
                ValueLine("Discounted terminal price", money(discounted, study.currency))
            }
            if !rows.isEmpty {
                DisclosureGroup(selected + " by year") {
                    yearTable(rows)
                }
            }
            Caption("Values exclude dividends, interim cash flows, fees and taxes. The discount applies only to the terminal price.")
        }
    }

    private func yearTable(_ rows: [Datum]) -> some View {
        let values: [[String]] = rows.map { row in
            [row["year"].text, figure(row["revenue"].numeric, "money", study.currency),
             figure(row["earnings"].numeric, "money", study.currency), figure(row["shares"].numeric),
             figure(row["eps"].numeric, "money", study.currency), figure(row["price"].numeric, "money", study.currency)]
        }
        return MetricTable(headers: ["Year", "Revenue", "Earnings", "Shares", "EPS", "Price"], rows: values)
    }

    private func line(_ item: Datum) -> some View {
        let name = item["name"].text
        let color = ink(name)
        let price = item["rows"].list.last?["price"].numeric
        let active = name == selected
        let stacked = type > .xLarge
        let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
                             : AnyLayout(HStackLayout(spacing: 8))
        return Button { selected = name } label: {
            layout {
                Label(name, systemImage: active ? "checkmark.circle.fill" : "circle")
                    .font(.subheadline.weight(.medium))
                if !stacked { Spacer(minLength: 0) }
                if let price {
                    VStack(alignment: stacked ? .leading : .trailing, spacing: 2) {
                        ReadingValue(value: money(price, study.currency, detail: price < 1))
                            .font(.subheadline.weight(.medium))
                        if let quote { ReadingValue(value: pct((price / quote - 1) * 100)).font(.caption) }
                    }.monospacedDigit()
                }
            }
            .foregroundStyle(color).padding(.horizontal, 11).padding(.vertical, 4)
            .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
            .background(color.opacity(active ? 0.12 : 0.04),
                                              in: RoundedRectangle(cornerRadius: 12))
            .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityAddTraits(active ? .isSelected : [])
    }

    private var paths: some View {
        let prices: [[Double]] = cases.map { item in item["rows"].list.compactMap { $0["price"].numeric } }
        let values: [Double] = prices.flatMap { $0 } + [quote].compactMap { $0 }
        let upper = max(1, values.max() ?? 0)
        let lower = min(upper * 0.9, (values.min() ?? 0) * 0.95)
        let origin = quote
        let colors = cases.map { ink($0["name"].text) }
        let focus = cases.firstIndex { $0["name"].string == selected }
        return VStack(spacing: 5) {
            Canvas { context, size in
                for index in prices.indices {
                    let points = [origin].compactMap { $0 } + prices[index]
                    guard !points.isEmpty else { continue }
                    var path = Path()
                    for i in points.indices {
                        let x = size.width * CGFloat(i) / CGFloat(max(1, points.count - 1))
                        let y = size.height * CGFloat((upper - points[i]) / (upper - lower))
                        let point = CGPoint(x: x, y: y)
                        if i == 0 { path.move(to: point) } else { path.addLine(to: point) }
                        context.fill(Path(ellipseIn: CGRect(x: x - 3, y: y - 3, width: 6, height: 6)),
                                     with: .color(colors[index]))
                    }
                    context.stroke(path, with: .color(colors[index]), lineWidth: index == focus ? 3 : 1.5)
                }
            }.frame(height: 115).padding(5)
            HStack {
                Text(origin == nil ? "Year 1" : "Quote")
                Spacer()
                Text("Year " + years)
            }.font(.caption).foregroundStyle(Paint.muted)
        }.accessibilityHidden(true)
    }
}
