import SwiftUI
import Charts

struct ScoreBoard: View {
    let study: CompanyStudy
    @EnvironmentObject private var store: Store
    @State private var chosenStyle: String?
    private var style: String { chosenStyle ?? store.preferences.style }
    @State private var override: Datum?
    @State private var selected: ScoreItem?
    @State private var failed = false
    private struct ScoreItem: Identifiable {
        let record: Datum
        var id: String { record["id"].text }
    }
    private func ink(_ score: Double?) -> Color {
        guard let score else { return .secondary }
        return score >= 7 ? Paint.green : score < 4 ? Paint.amber : Paint.violet
    }
    private func display(_ score: Double?) -> String {
        score.map { number($0, digits: 1) } ?? "—"
    }
    var body: some View {
        let base = study.model["decision"]
        if !base["lenses"].list.isEmpty {
            let result = style == "Balanced" ? base : (override?["style"].text == style ? override ?? .empty : .empty)
            let overall = result["overall"].numeric
            let rows = result["lenses"].list
            Surface {
                HStack {
                    Kicker(title: "Decision Atlas", color: Paint.green)
                    Spacer()
                    Picker("Scoring style", selection: Binding(get: { style }, set: { chosenStyle = $0 })) {
                        ForEach(["Balanced","Value","Growth","Quality","Income"], id: \.self) { s in Text(s).tag(s) }
                    }.pickerStyle(.menu)
                }
                if failed { Caption("This style couldn’t be calculated. Select another style.") }
                else if result.missing { ProgressView("Updating weights") }
                else {
                    HStack(spacing: 15) {
                        ZStack {
                            Circle().stroke(Paint.soft, lineWidth: 7)
                            Circle().trim(from: 0, to: CGFloat(min(1,max(0,(overall ?? 0)/10))))
                                .stroke(ink(overall), style: .init(lineWidth: 7,lineCap: .round)).rotationEffect(.degrees(-90))
                            Text(display(overall)).font(.system(.title2, design: .rounded, weight: .bold)).minimumScaleFactor(0.6)
                        }.frame(width: 68,height: 68).accessibilityLabel(display(overall) + " out of ten")
                        VStack(alignment: .leading, spacing: 4) {
                            Text(style + " score").font(.headline)
                            Caption(result["scoredLenses"].text + " of \(rows.count) categories scored")
                            if let date = result["period"].string { Caption(stampText(date)) }
                        }
                    }.padding(.bottom, 6)
                    ResearchColumns(minimum: 129) {
                        ForEach(rows.indices, id: \.self) { i in
                            let entry = rows[i]
                            let value = entry["score"].numeric
                            Button { selected = ScoreItem(record: entry) } label: {
                                VStack(alignment: .leading, spacing: 7) {
                                    Text(entry["name"].text).font(.subheadline.weight(.medium))
                                        .multilineTextAlignment(.leading).frame(minHeight: 36, alignment: .topLeading)
                                    HStack {
                                        Text(value == nil ? "Unrated" : display(value) + " / 10")
                                            .font(.subheadline.bold()).monospacedDigit()
                                        Spacer(minLength: 0)
                                        Image(systemName: "chevron.right").font(.caption2)
                                    }.foregroundStyle(ink(value))
                                    ProgressView(value: min(10,max(0,value ?? 0)), total: 10).tint(ink(value))
                                }.padding(10).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                                    .background(ink(value).opacity(0.065), in: RoundedRectangle(cornerRadius: 12))
                            }.buttonStyle(.plain)
                        }
                    }
                    Caption("Each category opens the supporting figures. The style changes the weights in the overall score.")
                }
            }
            .task(id: style) {
                failed = false
                guard style != "Balanced" else { return }
                do {
                    let model = try await Calculations.shared.call(Datum(["mode":"score","r":study.source.raw,"style":style]))
                    try Task.checkCancellation()
                    override = model
                } catch { if !Task.isCancelled { failed = true } }
            }
            .sheet(item: $selected) { item in
                NavigationStack {
                    ContentPage {
                        let record = item.record
                        let metrics = record["metrics"].list
                        AuroraPanel(tint: ink(record["score"].numeric)) {
                            Readout(name: record["name"].text, value: display(record["score"].numeric) + " / 10")
                            if let note = record["note"].string { Caption(note) }
                        }
                        ForEach(metrics.indices, id: \.self) { i in
                            let metric = metrics[i]
                            let amount = figure(metric["value"].numeric, metric["unit"].text, result["currency"].string ?? study.currency)
                            Surface {
                                ValueLine(metric["label"].text, amount)
                                if let score = metric["score"].numeric {
                                    ProgressView(value: min(10,max(0,score)), total: 10).tint(ink(score))
                                    Caption(display(score) + " / 10")
                                }
                                if let reason = metric["reason"].string { Caption(reason) }
                            }
                        }
                    }.navigationTitle(study.symbol + " · " + style).navigationBarTitleDisplayMode(.inline)
                        .toolbar { CloseButton() }
                }.presentationDetents([.medium,.large])
            }
        }
    }
}

// The web model can deliberately suppress a forecast. Keep its reference
// range distinct, and never compare two prices denominated in different units.
private struct ScenarioRange {
    let title: String
    let method: String
    let notes: String?
    let date: String?
    let currency: String
    let reference: Double?
    let cases: [Datum]

    init(_ study: CompanyStudy) {
        let report = study.model["reference"]
        let outcome = report["outcome"]
        let fallback = report["referenceRange"]
        let model = report["cases"].list
        let values = fallback["values"].list
        let labels = fallback["labels"].list
        let hasModel = model.count == 3 && model.allSatisfy { $0["value"].numeric != nil }
        let hasRange = !hasModel && values.count == 3 && labels.count == 3 &&
            values.allSatisfy { ($0.numeric ?? 0) > 0 }
        if report.missing {
            let atlas = study.atlas
            title = "Scenario range"
            method = atlas["scenarioBasis"].string ?? "Model estimates"
            notes = atlas["scenarioAssumptions"].string
            date = atlas["scenarioReferenceDate"].string
            currency = study.currency
            reference = atlas["scenarioReference"].numeric
            cases = atlas["cases"].list
            return
        }
        let snapshot = report["reference"]
        let denomination = (hasRange ? fallback : outcome)["currency"].string
        let comparable = denomination != nil && snapshot["currency"].string == denomination
        let base = comparable ? snapshot["price"].numeric.flatMap { $0 > 0 ? $0 : nil } : nil
        reference = base
        currency = denomination ?? study.currency
        date = hasRange ? fallback["asOf"].string : outcome["asOf"].string
        if hasRange {
            title = fallback["source"].string == "analyst" ? "Analyst targets" : "Historical range"
            method = fallback["title"].string ?? "Reference only"
            notes = fallback["note"].string
        } else {
            title = "Scenario range"
            let horizon = report["horizon"].numeric.map { " · " + number($0) + "Y" } ?? ""
            method = (outcome["method"].string ?? "Modeled values") + horizon
            notes = outcome["caveat"].string
        }
        let defaults = ["Bear", "Base", "Bull"]
        cases = (hasModel || hasRange) ? defaults.indices.map { i -> Datum in
            let point = hasModel ? model[i] : values[i]
            let target = hasModel ? point["value"] : point
            let name = hasModel ? point["label"].string : labels[i].string
            var row: [String:Any] = ["name":name ?? defaults[i], "target":target.raw]
            if let base, let price = target.numeric { row["change"] = (price/base - 1)*100 }
            if hasModel { row["annual"] = point["annual"].numeric }
            return Datum(row)
        } : []
    }
}

struct ScenarioOverview: View {
    let study: CompanyStudy
    var openModel: (() -> Void)? = nil
    var body: some View {
        if study.source["company"]["assetType"].string == "stock" {
            let range = ScenarioRange(study)
            Surface(inset: 14, gap: 10) {
                HStack {
                    Text(range.title).font(.headline)
                    Spacer(minLength: 4)
                    if let openModel {
                        Button("Value", systemImage: "arrow.right.circle", action: openModel)
                            .font(.subheadline.bold()).frame(minHeight: 44)
                            .accessibilityLabel("Open valuation")
                    }
                }
                if range.cases.isEmpty {
                    Caption(ResearchCopy.prose(range.notes ?? "There isn’t enough comparable data to estimate bear, base and bull values."))
                } else {
                    Kicker(title: ResearchCopy.prose(range.method), color: Paint.violet)
                    CaseBand(cases: range.cases, reference: range.reference, currency: range.currency)
                    if let notes = range.notes, !notes.isEmpty {
                        DisclosureGroup("Basis and assumptions") {
                            VStack(alignment: .leading, spacing: 6) {
                                if let date = range.date { Caption("As of " + stampText(date)) }
                                if let date = study.model["reference"]["reference"]["asOf"].string, range.reference != nil {
                                    Caption("Reference price · " + stampText(date))
                                }
                                Caption(ResearchCopy.prose(notes))
                            }.frame(maxWidth: .infinity, alignment: .leading)
                        }.font(.footnote.weight(.semibold))
                    }
                }
            }.accessibilityIdentifier("scenario.range")
        }
    }
}

struct CaseBand: View {
    let cases: [Datum]
    let reference: Double?
    let currency: String
    @Environment(\.dynamicTypeSize) private var type
    @State private var selected: Int = 1
    private let palette = [Paint.amber,Paint.violet,Paint.green]
    var body: some View {
        if !cases.isEmpty {
            let targets = cases.compactMap { $0["target"].numeric }
            let marks = targets + [reference].compactMap { $0 }
            let low = marks.min() ?? 0, high = marks.max() ?? 0
            VStack(alignment: .leading, spacing: 8) {
                if let reference { ValueLine("Reference price",money(reference,currency)) }
                if high > low {
                    GeometryReader { proxy in
                        let size = max(0,proxy.size.width - 20)
                        ZStack(alignment: .leading) {
                            Capsule().fill(LinearGradient(colors: palette,startPoint: .leading,endPoint: .trailing)).frame(height: 5)
                            if let reference {
                                Rectangle().fill(Color.primary).frame(width: 2,height: 23)
                                    .offset(x: 9+size*CGFloat((reference-low)/(high-low)))
                            }
                            ForEach(cases.indices,id: \.self) { i in
                                if let n = cases[i]["target"].numeric {
                                    Circle().fill(palette[i%3]).frame(width: 14,height: 14)
                                        .overlay(Circle().stroke(Paint.paper,lineWidth: 2))
                                        .scaleEffect(i == selected ? 1.28 : 0.9)
                                        .offset(x: 3+size*CGFloat((n-low)/(high-low)))
                                }
                            }
                        }.frame(height: 26)
                    }.frame(height: 26).accessibilityHidden(true)
                }
                let layout = type >= .xxLarge ? AnyLayout(VStackLayout(spacing: 6)) : AnyLayout(HStackLayout(alignment: .top, spacing: 6))
                layout {
                    ForEach(cases.indices, id: \.self) { i in
                        let row = cases[i]
                        let ink = palette[i%3]
                        let change = row["change"].numeric
                        Button { selected = i } label: {
                            VStack(alignment: .leading, spacing: 5) {
                                Text(row["name"].text).font(.caption.weight(.semibold)).foregroundStyle(ink)
                                Text(figure(row["target"].numeric,"money",currency)).font(.subheadline.bold()).lineLimit(1).minimumScaleFactor(0.68)
                                if change != nil { Change(value: change).font(.caption.bold()) }
                            }.monospacedDigit().padding(8).frame(maxWidth: .infinity,maxHeight: .infinity,alignment: .leading)
                                .background(ink.opacity(0.07), in: RoundedRectangle(cornerRadius: 11))
                                .overlay(RoundedRectangle(cornerRadius: 11).strokeBorder(i == selected ? ink : .clear))
                        }.buttonStyle(.plain).accessibilityIdentifier("scenario." + row["name"].text).accessibilityAddTraits(i == selected ? .isSelected : [])
                    }
                }
                .sensoryFeedback(.selection, trigger: selected)
                if cases.indices.contains(selected), let annual = cases[selected]["annual"].numeric {
                    Caption(cases[selected]["name"].text + " · " + pct(annual) + " annualized")
                } else if cases.indices.contains(selected), let reference, let value = cases[selected]["target"].numeric {
                    let diff = value-reference
                    Caption(cases[selected]["name"].text + " · " + money(abs(diff),currency) + (diff == 0 ? " from reference" : diff < 0 ? " below reference" : " above reference") + " per share")
                }
            }
        }
    }
}

struct CashModel: View {
    let study: CompanyStudy
    @State private var growth = 10.0
    @State private var rate = 10.0
    @State private var terminal = 3.0
    @State private var output: Datum?
    @State private var issue = false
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
        SectionTitle("What does the price assume?")
        if decision["modelEligible"].text == "Yes", let cash = decision["modelCashFlowPerShare"].numeric, cash > 0,
           currency == study.currency, let spot, spot > 0 {
            AuroraPanel(tint: Paint.green) {
                HStack {
                    Kicker(title: "10-year cash flow", color: Paint.green)
                    Spacer()
                    Button("Reset") { growth = 10; rate = 10; terminal = 3 }.font(.footnote.weight(.semibold)).frame(minHeight: 44)
                }
                ResearchColumns(minimum: 125) {
                    Readout(name: "Model per share", value: figure(output?["value"].numeric,"money",currency), color: Paint.green)
                    Readout(name: "Price", value: money(spot,currency))
                }
                ValueLine("Starting cash flow per share",money(cash,currency))
                control("Initial growth", $growth, -10...40)
                control("Discount rate", $rate, 6...25)
                control("Terminal growth", $terminal, 0...5)
                Divider()
                if issue { Caption("The cash flow model is unavailable for these assumptions.") }
                else {
                    ResearchColumns(minimum: 128) {
                        Readout(name: "Implied growth", value: figure(output?["growth"].numeric,"%"))
                        Readout(name: "Implied return", value: figure(output?["rate"].numeric,"%"))
                    }
                    Caption("Growth fades to the terminal rate over ten years. Each implied rate solves for today’s quote with other inputs held fixed. A dash means no solution in range.")
                }
            }.task(id: [growth,rate,terminal,spot,cash]) {
                do {
                    try await Task.sleep(for: .milliseconds(80))
                    let input = ["cashFlow":cash,"growth":growth,"discount":rate,"terminal":terminal]
                    let result = try await Calculations.shared.call(Datum(["mode":"cash","input":input,"price":spot]))
                    try Task.checkCancellation()
                    output = result
                    issue = false
                } catch { if !Task.isCancelled { issue = true; output = nil } }
            }
        } else {
            Caption("The cash flow model needs an eligible business, positive cash flow per share and a matching quote currency.")
        }
    }
}

struct MethodComparison: View {
    @Environment(\.dynamicTypeSize) private var type
    let study: CompanyStudy
    var body: some View {
        let methods = study.model["lenses"]["lenses"].list
        if !methods.isEmpty {
            SectionTitle("Compare methods")
            ForEach(0..<methods.count,id: \.self) { i in
                let method = methods[i]
                Surface {
                    Text(method["label"].text).font(.subheadline.bold())
                    Caption(method["horizon"].text + " · " + stampText(method["asOf"].string))
                    let layout = type >= .xxLarge ? AnyLayout(VStackLayout(spacing: 6)) : AnyLayout(HStackLayout(alignment: .top, spacing: 6))
                layout {
                        ForEach(["bear","base","bull"], id: \.self) { key in
                            Readout(name: human(key), value: figure(method[key].numeric,"money",study.currency),
                                    color: key == "bear" ? Paint.amber : key == "base" ? Paint.violet : Paint.green)
                        }
                    }
                    DisclosureGroup("Basis and past coverage") {
                        let track = method["track"]
                        if let note = method["note"].string { Caption(note) }
                        if track["available"].text == "Yes" {
                            ValueLine("Inside range",track["inside"].text + " / " + track["tests"].text)
                            ValueLine("Coverage",figure(track["hitRate"].numeric,"%"))
                            Caption(human(track["verdict"].text))
                        }
                    }.font(.footnote.bold())
                }
            }
        }
    }
}

struct FilingBridge: View {
    let study: CompanyStudy
    let scope: String
    @State private var picked = ""
    @State private var previousYear = true
    private var entries: [Datum] { study.model[scope].list }
    private func comparison(_ current: Datum) -> Datum? {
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
        let rows = entries
        if let current = rows.first(where: { $0["end"].text == picked }) ?? rows.last {
            let prior = comparison(current)
            let ccy = current["currency"].string ?? study.currency
            Surface {
                HStack {
                    Kicker(title: "Financial bridge", color: Paint.green)
                    Spacer()
                    Picker("Period end", selection: Binding(get: { current["end"].text }, set: { picked = $0 })) {
                        ForEach(rows.indices.reversed(),id: \.self) { index in
                            Text(stampText(rows[index]["end"].string)).tag(rows[index]["end"].text)
                        }
                    }
                }
                if scope != "annual" {
                    Picker("Compare with",selection: $previousYear) {
                        Text("Prior quarter").tag(false)
                        Text("Year ago").tag(true)
                    }.pickerStyle(.segmented)
                }
                if let prior {
                    Caption("Compared with " + stampText(prior["end"].string) + " · " + ccy)
                } else { Caption("No prior period with matching dates, currency and accounting basis.") }
                let keys = ["revenue","operatingIncome","netIncome","fcf","margin","fcfMargin"]
                let labels = ["Revenue","Operating profit","Net income","Free cash flow","Operating margin","FCF margin"]
                ResearchColumns(minimum: 128) {
                    ForEach(keys.indices, id: \.self) { i in
                        let key = keys[i]
                        if let value = current[key].numeric {
                            let isMargin = key == "margin" || key == "fcfMargin"
                            let base = prior?[key].numeric
                            let change = base.map { value-$0 }
                            StudyTile(title: labels[i], value: figure(value,isMargin ? "%" : "money",ccy),
                                      ink: isMargin ? Paint.violet : Paint.green,
                                      detail: change.map { difference in
                                        (difference > 0 ? "+" : "") + (isMargin ? number(difference) + " pp" : figure(difference,"money",ccy))
                                      })
                        }
                    }
                }
                Caption("Changes are absolute amounts or percentage points (pp).")
            }
        }
    }
}


// Keep price requirements on the report's observation clock, including historical demos.
struct EarningsRequirement: View {
    let study: CompanyStudy
    @State private var forecast: Datum?
    @State private var horizon = "years:3"
    @State private var desired = 8.0
    @State private var multiple = 25.0
    @State private var output: Datum?
    @Environment(\.dynamicTypeSize) private var type
    private var fiscal: [Datum] { forecast?["horizons"].list ?? [] }
    private var selected: Datum? { fiscal.first { $0["id"].text == horizon } }
    private var years: Double { selected?["years"].numeric ?? Double(horizon.split(separator: ":").last ?? "3") ?? 3 }
    private var clock: String { "\(horizon)/\(desired)/\(multiple)/\(forecast?["date"].text ?? "")" }
    private func cash(_ n: Double?) -> String {
        guard let n else { return "—" }
        return money(n,study.currency,detail: n < 1)
    }
    var body: some View {
        AuroraPanel(tint: Paint.green) {
            HStack {
                Text("What the price needs").font(.headline)
                Spacer()
                Button("Reset") {
                    desired = 8
                    multiple = 25
                    horizon = forecast?["initial"].string ?? "years:3"
                }.font(.footnote.bold()).frame(minHeight: 44)
            }
            if let forecast {
                if forecast["usable"].raw as? Bool == true {
                    inputs(forecast)
                    if let output {
                        if let eps = output["requiredEps"].numeric {
                            outcomes(output, eps: eps)
                        } else {
                            Caption("Choose a positive earnings multiple and a horizon of ten years or less.")
                        }
                    } else { ProgressView("Updating earnings requirement") }
                } else { Caption("This model needs a recent stock price in the listing currency.") }
            } else { ProgressView("Reading forecast dates") }
        }
        .task(id: study.created) {
            let payload = Datum(["mode":"horizons", "r":study.source.raw, "reference":study.atlas["decision"]["reference"].raw])
            let value = try? await Calculations.shared.call(payload)
            guard !Task.isCancelled else { return }
            forecast = value ?? .empty
            horizon = value?["initial"].string ?? "years:3"
        }
        .task(id: clock) {
            guard let price = forecast?["price"].numeric else { return }
            output = nil
            var inputs = ["price":price, "years":years, "multiple":multiple, "annualReturn":desired]
            if let eps = selected?["eps"].numeric { inputs["eps"] = eps }
            let result = try? await Calculations.shared.call(Datum(["mode":"eps","input":inputs] as [String:Any]))
            guard !Task.isCancelled else { return }
            output = result ?? .empty
        }
    }
    @ViewBuilder private func inputs(_ info: Datum) -> some View {
        Caption("Reference " + cash(info["price"].numeric) + " · " + stampText(info["date"].string))
        let axis = type >= .xxLarge ? AnyLayout(VStackLayout(alignment:.leading)) : AnyLayout(HStackLayout())
        axis {
            Text("Target date").font(.subheadline.weight(.medium))
            Spacer(minLength: 0)
            Picker("Target date", selection: $horizon) {
                ForEach(fiscal.indices, id: \.self) { i in
                    let id = fiscal[i]["id"].text
                    Text(stampText(id)).tag(id)
                }
                ForEach([1,3,5], id: \.self) { n in
                    Text(n == 1 ? "1 year" : "\(n) years").tag("years:\(n)")
                }
            }.pickerStyle(.menu).labelsHidden()
        }
        Stepper(value:$desired, in: -99...100, step:0.5) {
            Text("Annual return  " + number(desired) + "%").font(.subheadline.weight(.medium)).monospacedDigit()
        }
        Stepper(value:$multiple, in: 1...200, step:0.5) {
            Text("Future P/E  " + number(multiple) + "×").font(.subheadline.weight(.medium)).monospacedDigit()
        }
    }
    @ViewBuilder private func outcomes(_ result: Datum, eps: Double) -> some View {
        let target = cash(result["requiredPrice"].numeric)
        let requirement = "At \(number(multiple))× earnings, \(study.symbol) would need \(cash(eps)) in earnings per share to reach \(target)."
        Text(requirement)
            .font(.headline).fixedSize(horizontal:false,vertical:true)
        if let estimate = selected?["eps"].numeric, estimate > 0, let gap = result["gapPercent"].numeric {
            let peak = max(eps,estimate)
            bar("Required EPS",eps,peak,Paint.violet)
            bar("Analyst estimate",estimate,peak,Paint.green)
            Caption(pct(gap) + " versus the estimate for " + stampText(selected?["id"].string))
            ValueLine("Price at estimated EPS",cash(result["consensusPrice"].numeric))
            ValueLine("Implied annual return",pct(result["consensusAnnualReturn"].numeric))
        } else if selected != nil {
            Caption("A positive EPS forecast on a comparable listing basis is unavailable.")
        } else {
            Caption(fiscal.isEmpty ? "No matching fiscal estimates. This scenario uses your assumptions." : "Select a fiscal date to compare against the analyst estimate.")
        }
        DisclosureGroup("How this is calculated") {
            Caption("The reference price grows at the annual rate for the chosen period. Dividing that future price by the assumed P/E gives required EPS. This illustration excludes dividends, fees and taxes.")
        }.font(.footnote.bold())
    }
    private func bar(_ title:String, _ amount:Double, _ peak:Double, _ tint:Color) -> some View {
        VStack(alignment:.leading, spacing:5) {
            ValueLine(title,cash(amount))
            ProgressView(value:amount,total:peak).tint(tint)
        }.accessibilityElement(children:.combine)
    }
}
