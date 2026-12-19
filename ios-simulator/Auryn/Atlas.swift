import SwiftUI
import Charts

enum Lens: String, CaseIterable {
    case chart = "Chart", atlas = "Atlas", pace = "Pace", financials = "Business", valuation = "Value"
    case technicals = "Technicals", analysts = "Analysts", ownership = "Ownership", news = "News"
    case indicators = "Indicators", options = "Options", notes = "Notes", ask = "Ask"
    init(route: String) {
        switch route {
        case "Snapshot": self = .atlas
        case "Financials": self = .financials
        case "Thesis": self = .ownership
        case "Valuation": self = .valuation
        case "Advanced": self = .indicators
        default: self = Lens(rawValue: route) ?? .chart
        }
    }
    func allowed(_ data: Snapshot, _ symbol: String) -> Bool {
        let f = data.access.features
        switch self {
        case .chart: return true
        case .atlas: return f.overview == true
        case .pace, .technicals: return f.technicals == true
        case .financials: return f.financials == true || f.business == true
        case .valuation: return f.value == true
        case .analysts: return f.analysts == true && !symbol.contains("/")
        case .ownership: return (f.business == true || f.advanced == true) && !symbol.contains("/")
        case .news: return (data.demo || f.news == true) && !symbol.contains("/")
        case .indicators: return f.advanced == true || f.technicals == true
        case .options: return !data.demo && f.options == true && !symbol.contains("/")
        case .notes: return !data.demo
        case .ask: return !data.demo && f.ai == true
        }
    }
}

extension Lens {
    var glyph: String {
        switch self {
        case .chart: return "chart.xyaxis.line"
        case .atlas: return "square.3.layers.3d"
        case .pace: return "metronome"
        case .financials: return "building.2"
        case .valuation: return "scale.3d"
        case .technicals: return "chart.bar.xaxis"
        case .analysts: return "person.2"
        case .ownership: return "person.3"
        case .news: return "newspaper"
        case .indicators: return "waveform.path.ecg"
        case .options: return "chart.line.uptrend.xyaxis"
        case .notes: return "note.text"
        case .ask: return "text.bubble"
        }
    }
    var accent: Color {
        switch self {
        case .atlas, .financials, .ownership: return Paint.green
        case .pace: return Paint.violet
        case .valuation, .notes: return Paint.amber
        default: return Paint.violet
        }
    }
}

struct LensBar: View {
    let list: [Lens]
    @Binding var selection: Lens
    private var ordered: [Lens] {
        let priority: [Lens] = [.pace,.atlas,.chart,.financials,.valuation,.technicals,.analysts,.ownership,.news,.indicators,.options,.notes,.ask]
        return priority.filter { list.contains($0) }
    }
    var body: some View {
        ScrollViewReader { reader in
            ScrollView(.horizontal) {
                HStack(spacing:4) {
                    ForEach(ordered,id:\.self) { lens in
                        Button { selection = lens } label: {
                            Text(lens.rawValue).font(.subheadline.weight(.semibold)).fixedSize()
                                .padding(.horizontal,14).frame(minHeight:44)
                                .foregroundStyle(selection == lens ? lens.accent : Color.primary)
                                .background(selection == lens ? Paint.paper : Color.clear,in:RoundedRectangle(cornerRadius:12))
                                .contentShape(Rectangle())
                        }.id(lens).accessibilityIdentifier("lens." + lens.rawValue).accessibilityAddTraits(selection == lens ? .isSelected : [])
                    }
                }.scrollTargetLayout()
            }.scrollTargetBehavior(.viewAligned).scrollIndicators(.hidden)
                .onChange(of:selection,initial:true) { _,item in reader.scrollTo(item,anchor:.center) }
        }.buttonStyle(.plain).padding(4).background(Paint.soft,in:RoundedRectangle(cornerRadius:16))
            .sensoryFeedback(.selection, trigger:selection)
    }
}

struct ResearchMenu: View {
    let list: [Lens]
    @Binding var selection: Lens
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            ContentPage {
                group("Overview", [.pace,.atlas,.chart])
                group("Company", [.financials,.valuation,.analysts,.ownership])
                group("Trading", [.technicals,.indicators,.options])
                group("Updates and notes", [.news,.notes,.ask])
            }.navigationTitle("Research").navigationBarTitleDisplayMode(.inline)
                .toolbar { CloseButton() }
        }
    }
    @ViewBuilder private func group(_ heading:String, _ items:[Lens]) -> some View {
        let visible = items.filter { list.contains($0) }
        if !visible.isEmpty {
            Kicker(title:heading)
            ResearchColumns(minimum:148) {
                ForEach(visible,id:\.self) { lens in
                    Button {
                        selection = lens
                        dismiss()
                    } label: {
                        VStack(alignment:.leading,spacing:4) {
                            Label(lens.rawValue,systemImage:lens.glyph).font(.subheadline.bold()).foregroundStyle(lens.accent)
                            Text(lens.scope).font(.caption).foregroundStyle(.secondary)
                        }.multilineTextAlignment(.leading).fixedSize(horizontal:false,vertical:true)
                            .padding(10).frame(maxWidth:.infinity,minHeight:68,alignment:.leading)
                            .background(lens.accent.opacity(selection == lens ? 0.14 : 0.055),in:RoundedRectangle(cornerRadius:14))
                    }.buttonStyle(.plain).accessibilityIdentifier("menu." + lens.rawValue).accessibilityAddTraits(selection == lens ? .isSelected : [])
                }
            }
        }
    }
}

struct DecisionHero: View {
    let study: CompanyStudy
    var body: some View {
        let decision = study.atlas["decision"]
        let pace = decision["pace"]
        let view = study.atlas["edge"]["pacePresentation"]
        let forming = pace["provisional"].text == "Yes"
        AuroraPanel(tint: Paint.violet) {
            HStack(alignment: .firstTextBaseline) {
                Text(decision["actionLabel"].string ?? "Reading unavailable")
                    .font(.system(.title2, design: .rounded, weight: .bold))
                Spacer(minLength: 6)
                Kicker(title: view["label"].string ?? "Pace", color: Paint.violet)
            }
            if let level = view["rawLevel"].numeric, (0...4).contains(level) {
                HStack(spacing: 4) {
                    ForEach(0..<5, id: \.self) { n in
                        let selected = level == Double(n)
                        let ink: Color = selected ? Paint.violet : .secondary
                        VStack(spacing: 5) {
                            ZStack {
                                Rectangle().fill(Paint.hairline).frame(height: 1)
                                PaceGem(color: zoneInk(String(n)), filled: selected)
                                    .frame(width:selected ? 20 : 12, height:selected ? 20 : 12)
                                    .frame(minHeight: 23)
                            }
                            Text("P\(n)").font(.footnote.weight(selected ? .bold : .regular)).foregroundStyle(ink)
                        }.frame(maxWidth: .infinity)
                    }
                }.accessibilityElement(children: .ignore).accessibilityLabel("Pace level " + view["code"].text)
            }
            Text(decision["headline"].string ?? decision["explanation"]["detail"].text)
                .font(.subheadline).fixedSize(horizontal: false, vertical: true)
            if let date = pace["date"].string {
                Divider()
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 132), alignment: .topLeading)], spacing: 10) {
                    Readout(name: forming ? "Forming · " + view["code"].text : "Settled · " + view["code"].text,
                            value: stampText(date), color: Paint.violet)
                    if forming, let historical = pace["historicalDate"].string, !pace["historicalLevel"].missing {
                        Readout(name: "Completed · P" + pace["historicalLevel"].text, value: stampText(historical))
                    }
                }
            }
            if let detail = view["detail"].string { Caption(detail) }
            if let explanation = view["explanation"].string {
                DisclosureGroup("How Pace works") { Caption(explanation) }.font(.footnote.weight(.semibold))
            }
        }
    }
}

struct ClosingRange: View {
    let study: CompanyStudy
    var body: some View {
        let c = study.model["closing"]
        if let low = c["low"].numeric, let high = c["high"].numeric, let last = c["last"].numeric {
            VStack(alignment: .leading, spacing: 7) {
                HStack { Caption(c["label"].text); Spacer(); Caption(c["to"].text) }
                GeometryReader { proxy in
                    let fraction = high > low ? min(1, max(0, (last-low)/(high-low))) : 0.5
                    Capsule().fill(Paint.soft).frame(height: 6)
                        .overlay(alignment: .leading) {
                            Capsule().fill(LinearGradient(colors: [Paint.green, Paint.violet], startPoint: .leading, endPoint: .trailing))
                                .frame(width: proxy.size.width * CGFloat(fraction))
                        }.overlay(alignment: .leading) {
                            Circle().fill(Paint.violet).frame(width: 11, height: 11)
                                .offset(x: max(0,proxy.size.width-11)*CGFloat(fraction))
                        }
                }.frame(height: 7).accessibilityHidden(true)
                HStack {
                    Text(money(low, study.currency))
                    Spacer()
                    Text("Close " + money(last, study.currency)).foregroundStyle(Paint.violet)
                    Spacer()
                    Text(money(high, study.currency))
                }.font(.caption.monospacedDigit())
            }.padding(.vertical, 6)
        }
    }
}

private struct AtlasSignals: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dynamicTypeSize) private var type
    let study: CompanyStudy
    let visible: [Lens]
    let openView: ((Lens) -> Void)?

    private var items: [Datum] {
        let prefs = store.preferences
        let categories = ["Business": "business", "Value": "valuation", "Momentum": "price", "Risk": "price", "Ownership": "ownership"]
        return study.model["reference"]["signals"].list.filter { signal in
            let label = signal["label"].text
            if label == "Momentum", prefs.hiddenSignals.contains("technicals") { return false }
            if label == "Ownership", prefs.hiddenSignals.contains("institutions") { return false }
            guard let key = categories[label] else { return true }
            return prefs.visibleMetrics.contains(key)
        }
    }

    private func tile(_ signal: Datum, destination: Lens, linked: Bool) -> some View {
        let category = signal["label"].text
        let names = ["Business":"Revenue growth", "Value":"Base case", "Momentum":"RSI · 14",
                     "Catalysts":"Next earnings", "Ownership":"Owner trend", "Risk":"Risk"]
        let label = signal["metricLabel"].string ?? names[category] ?? category
        let currency = study.model["reference"]["brief"]["businessNumbers"]["currency"].string ?? study.currency
        let amount = signal["valueLabel"].string ?? figure(signal["value"].numeric, signal["unit"].text, currency)
        let ink = destination.accent
        return VStack(alignment: .leading, spacing: 5) {
            HStack(spacing: 4) {
                Image(systemName: destination.glyph).accessibilityHidden(true)
                Text(category).fontWeight(.semibold)
                Spacer(minLength: 0)
                if linked { Image(systemName: "arrow.up.right").accessibilityHidden(true) }
            }.font(.caption).foregroundStyle(ink)
            Text(amount).font(.system(.title3, design: .rounded, weight: .bold))
                .monospacedDigit().minimumScaleFactor(0.8)
            Text(label).font(.caption).foregroundStyle(.secondary)
            if store.preferences.detail == "advanced", let detail = signal["detail"].string {
                Text(ResearchCopy.prose(detail)).font(.footnote)
            }
        }.multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
            .padding(12).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(ink.opacity(0.065), in: RoundedRectangle(cornerRadius: 14))
            .accessibilityElement(children: .combine)
    }

    var body: some View {
        let rows = items
        if !rows.isEmpty {
            ResearchColumns(minimum: type > .large ? 180 : 140) {
                ForEach(rows.indices, id: \.self) { i in
                    let item = rows[i]
                    let destination = Lens(route: item["target"].text)
                    if visible.contains(destination), destination != .atlas, let openView {
                        Button { openView(destination) } label: {
                            tile(item, destination: destination, linked: true)
                        }.buttonStyle(.plain).accessibilityHint("Open " + destination.rawValue)
                    } else {
                        tile(item, destination: destination, linked: false)
                    }
                }
            }
        }
    }
}

struct DecisionBody: View {
    let study: CompanyStudy
    var openModel: (() -> Void)? = nil
    var visible: [Lens] = []
    var openView: ((Lens) -> Void)? = nil
    @EnvironmentObject private var store: Store
    @State private var side = "all"
    @State private var term = ""
    var body: some View {
        let atlas = study.atlas
        let factors = atlas["factors"].list.filter { side == "all" || $0["side"].text == side }
        if store.preferences.visibleMetrics.contains("valuation") {
            ScenarioOverview(study: study, openModel: openModel)
        }
        AtlasSignals(study: study, visible: visible, openView: openView)
        ScoreBoard(study: study)
        SectionTitle("What drives the reading")
        Picker("Evidence", selection: $side) {
            Text("Both").tag("all")
            Text("Supports").tag("buy")
            Text("Risks").tag("wait")
        }.pickerStyle(.segmented)
        if factors.isEmpty { Caption("No factors reported for this side.") }
        ForEach(factors.indices, id: \.self) { i in
            let item = factors[i]
            let plus = item["side"].text == "buy"
            HStack(alignment: .top, spacing: 11) {
                Image(systemName: plus ? "plus.circle.fill" : "minus.circle.fill").foregroundStyle(plus ? Paint.green : Color.orange)
                VStack(alignment: .leading, spacing: 4) {
                    Text(item["text"].text).font(.subheadline).fixedSize(horizontal: false, vertical: true)
                    Caption(item["section"].text)
                }.frame(maxWidth: .infinity, alignment: .leading)
            }.padding(.vertical, 3)
        }
        let changes = atlas["decision"]["changeConditions"].list.compactMap(\.string)
        if !changes.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Label("What could change this reading", systemImage: "arrow.triangle.branch")
                    .font(.subheadline.bold()).foregroundStyle(Color.accentColor)
                ForEach(changes.indices, id: \.self) { index in
                    Text(changes[index]).font(.subheadline).fixedSize(horizontal: false, vertical: true)
                }
            }.padding(14).frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.accentColor.opacity(0.065), in: RoundedRectangle(cornerRadius: 16))
        }
        SectionTitle("Key measures")
        SearchField(term: $term, prompt: "Find a metric")
        let items = atlas["metrics"].list.filter { term.isEmpty || $0["label"].text.localizedCaseInsensitiveContains(term) }
        if items.isEmpty { Caption("No measures match this search.") }
        else { AtlasMeasureGrid(items: items, currency: study.currency) }
        DisclosureGroup("Additional evidence") {
            VStack(alignment: .leading, spacing: 10) {
                Branch(title: "Decision and review conditions", value: atlas["decision"])
                Branch(title: "Evidence by topic", value: atlas["evidence"])
                Branch(title: "Reference Atlas", value: study.model["reference"])
                Branch(title: "Research score and gaps", value: study.model["decision"])
                Branch(title: "Business and timing signals", value: atlas["edge"])
                Branch(title: "Supporting evidence", value: study.source["evidence"])
                Branch(title: "Source coverage", value: study.source["issues"])
            }
        }.font(.subheadline.weight(.semibold))
    }
}

private struct MeasureSelection: Identifiable {
    let id: Int
    let item: Datum
}

private struct AtlasMeasureGrid: View {
    let items: [Datum]
    let currency: String
    @Environment(\.dynamicTypeSize) private var type
    @State private var focused: MeasureSelection?

    private func value(_ item: Datum) -> String {
        figure(item["value"].numeric, item["unit"].text, item["currency"].string ?? currency)
    }
    private func cell(_ item: Datum) -> some View {
        let report = item["period"].string
        let color = report == nil ? Paint.violet : Paint.green
        return VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top, spacing: 4) {
                Text(item["label"].text).font(.subheadline.weight(.medium)).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                Image(systemName: "info.circle").font(.caption).foregroundStyle(color)
            }.frame(minHeight: 39, alignment: .topLeading)
            Text(value(item)).font(.system(.title3, design: .rounded, weight: .bold)).monospacedDigit()
                .minimumScaleFactor(0.8)
            Text(report.map { stampText($0) } ?? "Price history").font(.caption).foregroundStyle(color)
        }.padding(12).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(color.opacity(0.065), in: RoundedRectangle(cornerRadius: 15))
            .accessibilityElement(children: .combine)
    }
    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: type > .xLarge ? 255 : 136), spacing: 9, alignment: .topLeading)], spacing: 9) {
            ForEach(items.indices, id: \.self) { i in
                Button { focused = MeasureSelection(id: i, item: items[i]) } label: {
                    cell(items[i])
                }.buttonStyle(.plain)
            }
        }
        .sheet(item: $focused) { selection in
            let item = selection.item
            NavigationStack {
                ContentPage {
                    Kicker(title: item["label"].text, color: Paint.violet)
                    Text(value(item)).font(.largeTitle.bold()).monospacedDigit()
                    if let date = item["period"].string {
                        Caption([item["periodBasis"].string, stampText(date), item["basis"].string].compactMap { $0 }.joined(separator: " · "))
                    }
                    if let help = item["help"].string { Text(help).font(.body).textSelection(.enabled) }
                    Branch(title: "Sources", value: item["sourceUrls"])
                }.navigationTitle("Measure details").navigationBarTitleDisplayMode(.inline)
                    .toolbar { CloseButton() }
            }.presentationDetents([.medium, .large])
        }
    }
}

struct FinancialDesk: View {
    let study: CompanyStudy
    let full: Bool
    @State private var scope = "annual"
    @State private var filter = "All"
    @State private var term = ""
    private var measures: [Measure] {
        let periods = study.model[scope].list
        let priority = ["revenue", "margin", "netIncome", "eps", "fcf", "fcfMargin", "grossMargin", "netDebt"]
        let catalog = study.model["catalog"].list.sorted {
            (priority.firstIndex(of: $0["key"].text) ?? priority.count) < (priority.firstIndex(of: $1["key"].text) ?? priority.count)
        }
        return catalog.compactMap { metric -> Measure? in
            let key = metric["key"].text, label = metric["label"].text
            guard (filter == "All" || filter == metric["group"].text),
                  term.isEmpty || label.localizedCaseInsensitiveContains(term) else { return nil }
            let points: [StudyPoint] = periods.compactMap { period in
                guard let n = period[key].numeric else { return nil }
                return StudyPoint(date: period["end"].text, value: n)
            }
            return Measure(label: label, unit: metric["unit"].text, currency: periods.last?["currency"].string ?? study.currency,
                           help: metric["help"].text, series: points)
        }
    }
    var body: some View {
        if let description = study.source["company"]["description"].string {
            DisclosureGroup("How the company makes money") { Text(description).font(.subheadline) }
        }
        if full {
            Picker("Reporting period", selection: $scope) {
                Text("Annual").tag("annual")
                Text("Quarterly").tag("quarterly")
                Text("Trailing").tag("ttm")
            }.pickerStyle(.segmented)
            FilingBridge(study: study, scope: scope).id(scope)
            HStack {
                SearchField(term: $term, prompt: "Find a measure")
                Menu {
                    Picker("Statement", selection: $filter) {
                        ForEach(["All","Essentials","Profitability","Cash flow","Balance sheet"], id: \.self) { Text($0).tag($0) }
                    }
                } label: { Label(filter, systemImage: "line.3.horizontal.decrease.circle").font(.subheadline).frame(minHeight: 44) }
            }
            let available = measures
            MeasureGrid(metrics: available.filter { !$0.series.isEmpty })
            let missing = available.filter { $0.series.isEmpty }
            if !missing.isEmpty {
                DisclosureGroup("\(missing.count) unavailable measures") {
                    ForEach(missing) { m in ValueLine(m.label, "—") }
                }
            }
            Branch(title: "Statement periods and sources", value: study.model[scope])
            Branch(title: "Filed values", value: study.source["facts"])
        }
        Branch(title: "Business history", value: study.model["history"])
        Branch(title: "Company profile", value: study.source["company"])
        Branch(title: "Filings", value: study.source["filings"])
    }
}

struct IndicatorDesk: View {
    let overview: Bool
    let study: CompanyStudy
    let advanced: Bool
    var body: some View {
        let m = study.model
        let measures = m["indicators"].list.map { d in
            Measure(label: d["label"].text, unit: d["unit"].text, currency: study.currency, help: d["note"].text,
                    series: d["points"].list.compactMap { p in
                        guard let n = p["value"].numeric else { return nil }
                        return StudyPoint(date: p["date"].text, value: n)
                    })
        }
        if overview {
            TechnicalLevels(study: study, advanced: advanced)
            TrendLog(study: study)
        } else {
            SignalStudio(study: study, expanded: advanced)
            SectionTitle("Indicator history")
            MeasureGrid(metrics: measures)
        }
        Branch(title: "Moving averages and channels", value: m["technical"])
        Branch(title: "Momentum and bands", value: m["price"])
        Branch(title: "Trend markers", value: m["markers"])
        if advanced {
            Branch(title: "Liquidity, gaps and ranges", value: m["advanced"])
            Branch(title: "Risk and trend statistics", value: m["professional"])
            Branch(title: "Directional studies and volume", value: m["expanded"])
        }
    }
}

struct PaceDesk: View {
    let study: CompanyStudy
    @State private var chosen = ""
    @Environment(\.horizontalSizeClass) private var width
    @Environment(\.dynamicTypeSize) private var type
    @State private var initialized = false
    @State private var zone = 1
    @State private var months = 12
    @State private var backtest: Datum?
    @State private var issue: String?
    @State private var pending = false
    @State private var fees = 10.0
    @State private var policy = "current-v7"
    var body: some View {
        let pace = study.model["pace"]
        let rows = Array(pace["rows"].list.suffix(months))
        HStack {
            Text("Monthly Pace").font(.headline)
            Spacer()
            Picker("History", selection: $months) {
                Text("12 months").tag(12)
                Text("36 months").tag(36)
                Text("All dates").tag(600)
            }
        }
        .onAppear {
            if !initialized, let latest = rows.last {
                zone = Int(latest["confirmed"].numeric ?? latest["forming"].numeric ?? 1)
                initialized = true
            }
        }
        if rows.isEmpty { Caption(pace["reason"].string ?? "Insufficient completed history.") }
        else {
            PacePath(rows: rows, study: study, month: $chosen, zone: $zone)
                .onChange(of: months) { _,_ in
                    chosen = ""
                    if let row = rows.last, let n = row["confirmed"].numeric ?? row["forming"].numeric { zone = Int(n) }
                }
            let count = type.isAccessibilitySize ? 2 : (width == .regular ? 6 : (type > .large ? 3 : 4))
            let selected = rows.firstIndex { $0["month"].text == chosen } ?? rows.count - 1
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 6), count: count), spacing: 7) {
                ForEach(rows.indices, id: \.self) { i in
                    let row = rows[i]
                    let level = row["confirmed"].missing ? row["forming"].text : row["confirmed"].text
                    let active = selected == i
                    Button {
                        chosen = row["month"].text
                        if let v = Int(level) { zone = v }
                    } label: {
                        VStack(spacing: 6) {
                            if let day = parseStamp(row["month"].text + "-15") {
                                Text(day, format: .dateTime.month(.abbreviated).year(.twoDigits)).font(.caption.monospacedDigit())
                            } else { Text(row["month"].text).font(.caption) }
                            Capsule().fill(zoneInk(level)).frame(height: 5)
                            Text(level == "—" ? "—" : "P" + level + (row["confirmed"].missing ? "*" : "")).font(.subheadline.bold())
                        }.padding(6).background(zoneInk(level).opacity(active ? 0.15 : 0.045), in: RoundedRectangle(cornerRadius: 10))
                            .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(active ? zoneInk(level) : .clear, lineWidth: 1.3))
                    }.buttonStyle(.plain).accessibilityAddTraits(active ? .isSelected : [])
                }
            }.sensoryFeedback(.selection, trigger: chosen)
            if let current = rows.first(where: { $0["month"].text == chosen }) ?? rows.last {
                Caption(current["date"].text + " · " + current["observations"].text + " sessions · * Forming month")
                Branch(title: "Monthly observation", value: current)
            }
        }
        SectionTitle("After entering a zone")
        Picker("Zone", selection: $zone) {
            ForEach(0..<5, id: \.self) { n in Text("P\(n)").tag(n) }
        }.pickerStyle(.segmented)
        if let summary = pace["zones"].list.first(where: { $0["zone"].numeric == Double(zone) }) {
            PaceOutcomes(summary: summary, zone: zone)
            Branch(title: "Stays and observations", value: summary)
        }
        SectionTitle("Business & timing")
        AtlasMeasureGrid(items: study.atlas["metrics"].list.filter {
            ["revenueGrowth","operatingMargin","fcfMargin","cashConversion","ma50","ma200","rsi","momentum"].contains($0["key"].text)
        }, currency: study.currency)
        PaceEvidence(study: study)
        SectionTitle("Monthly purchase simulation")
        Caption("Compare a fixed $100 per month with the selected model. Past results exclude taxes.")
        Picker("Model", selection: $policy) {
            Text("Pace v7").tag("current-v7")
            Text("Pace v6").tag("current-v6")
            Text("Legacy").tag("legacy")
        }.pickerStyle(.segmented)
        .disabled(pending).onChange(of: policy) { _,_ in backtest = nil }
        Stepper("Trading cost · \(Int(fees)) bps", value: $fees, in: 0...200)
            .disabled(pending).onChange(of: fees) { _,_ in backtest = nil }
        Button(pending ? "Calculating…" : "Run comparison") {
            pending = true
            Task {
                defer { pending = false }
                issue = nil
                do {
                    backtest = try await Calculations.shared.call(Datum(["mode":"backtest", "r": study.source.raw, "fee": fees, "policy":policy]))
                } catch { issue = "This history cannot support the selected model." }
            }
        }.buttonStyle(SolidAction())
        .disabled(pending)
        if let issue { Caption(issue) }
        if let backtest { SimulationResult(result: backtest) }
    }
}
