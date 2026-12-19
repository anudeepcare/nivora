import SwiftUI
import Charts

extension Lens {
    var scope: String {
        switch self {
        case .pace: return "Monthly zones & history"
        case .atlas: return "Decision & scorecard"
        case .chart: return "Price & volume"
        case .financials: return "Statements & margins"
        case .valuation: return "Scenarios & cash flow"
        case .technicals: return "Trend & key levels"
        case .analysts: return "Targets & earnings"
        case .ownership: return "Funds & insiders"
        case .news: return "Stories & sources"
        case .indicators: return "Signals & risk"
        case .options: return "Chain & payoff"
        case .notes: return "Thesis & milestones"
        case .ask: return "Questions & evidence"
        }
    }
    static func landing(_ data: Snapshot, _ symbol: String, preference: String? = nil) -> Lens {
        let choice = preference ?? UserDefaults.standard.string(forKey: "firstResearchView")
        // Opening a report may count against the member's monthly limit.
        let initial: Lens = data.automaticReports ? .pace : .chart
        let requested = choice.flatMap { Lens(rawValue: $0) } ?? initial
        return requested.allowed(data, symbol) ? requested : .chart
    }
}

struct LandingSelector: View {
    let data: Snapshot
    @AppStorage("firstResearchView") private var preference = ""
    private var options: [Lens] {
        [Lens.pace, .atlas, .chart, .technicals].filter { $0.allowed(data, "APP") }
    }
    var body: some View {
        if options.count > 1 {
            VStack(alignment: .leading, spacing: 6) {
                Kicker(title: "Open companies in", color: Paint.violet)
                Picker("Open companies in", selection: Binding(get: {
                    Lens.landing(data, "APP", preference: preference.isEmpty ? nil : preference)
                }, set: { preference = $0.rawValue })) {
                    ForEach(options, id: \.self) { item in
                        Text(item == .technicals ? "Trend" : item.rawValue).tag(item)
                    }
                }.pickerStyle(.segmented)
                if !data.demo && data.access.limits.research >= 0 {
                    Caption("Views other than Chart use your monthly research allowance.")
                }
            }
        }
    }
}

func zoneInk(_ level: String) -> Color {
    switch level {
    case "0": return Paint.amber
    case "1": return Color(uiColor: UIColor { t in t.userInterfaceStyle == .dark ? .lightGray : UIColor(red: 0.34, green: 0.40, blue: 0.49, alpha: 1) })
    case "2": return Paint.green
    case "3": return .blue
    case "4": return Paint.violet
    default: return .secondary
    }
}

struct ResearchColumns<Content: View>: View {
    @Environment(\.dynamicTypeSize) private var type
    var minimum: CGFloat = 135
    @ViewBuilder let content: () -> Content
    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: type.isAccessibilitySize ? 280 : minimum), spacing: 9, alignment: .topLeading)], spacing: 9) {
            content()
        }
    }
}

struct StudyTile: View {
    let title: String
    let value: String
    let ink: Color
    var detail: String? = nil
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title).font(.caption.weight(.medium)).foregroundStyle(.secondary)
            Text(value).font(.system(.headline, design: .rounded, weight: .bold))
                .monospacedDigit().foregroundStyle(ink).minimumScaleFactor(0.78)
            if let detail { Text(detail).font(.caption).foregroundStyle(.secondary) }
        }.padding(11).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(ink.opacity(0.075), in: RoundedRectangle(cornerRadius: 13))
            .accessibilityElement(children: .combine)
    }
}

// One vector shape across the dashboard, ladders and saved-company views.
struct PaceGem: View {
    let color: Color
    var filled = true
    var body: some View {
        Canvas { ctx, size in
            let w = size.width, h = size.height
            let vertices = [CGPoint(x:w*0.5,y:h*0.03),CGPoint(x:w*0.97,y:h*0.5),
                            CGPoint(x:w*0.5,y:h*0.97),CGPoint(x:w*0.03,y:h*0.5)]
            let center = CGPoint(x:w*0.45,y:h*0.40)
            let hues = [color, color.opacity(0.9), color, color.opacity(0.94)]
            var outline = Path()
            outline.addLines(vertices)
            outline.closeSubpath()
            if filled {
                for i in vertices.indices {
                    var face = Path()
                    face.addLines([vertices[i], vertices[(i+1)%4],center])
                    face.closeSubpath()
                    ctx.fill(face, with:.color(hues[i]))
                    let light: Color = [.white.opacity(0.18),.black.opacity(0.20),.black.opacity(0.07),.white.opacity(0.44)][i]
                    ctx.fill(face, with:.color(light))
                }
            }
            ctx.stroke(outline, with:.color(color), style:StrokeStyle(lineWidth:filled ? 0.7 : 1.4,lineJoin:.round))
        }.accessibilityHidden(true)
    }
}

struct PaceStudio: View {
    @EnvironmentObject private var store: Store
    let study: CompanyStudy
    var visible: [Lens] = []
    var openView: ((Lens) -> Void)? = nil
    @State private var picked = ""
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.horizontalSizeClass) private var width
    private var edge: Datum { study.atlas["edge"] }
    private var readings: [Datum] {
        edge["pacePeriods"].list.filter { $0["level"].numeric != nil && $0["date"].string != nil }
    }
    private var active: Datum { readings.first { $0["key"].text == picked } ?? readings.first ?? .empty }
    private var colors: [Color] {
        [Color(red: 1, green: 0.72, blue: 0.39),Color(red: 0.62, green: 0.74, blue: 1),
         Color(red: 0.29, green: 0.90, blue: 0.80), Color(red: 0.36, green: 0.78, blue: 1),
         Color(red: 0.80, green: 0.64, blue: 1)]
    }
    private var showRange: Bool {
        study.source["company"]["assetType"].string == "stock" &&
        store.preferences.visibleMetrics.contains("valuation") &&
        (visible.contains(.valuation) || visible.contains(.atlas))
    }
    private var openModel: (() -> Void)? {
        guard visible.contains(.valuation), let openView else { return nil }
        return { openView(.valuation) }
    }
    @ViewBuilder private func signal(_ title: String, _ key: String, _ color: Color, _ destination: Lens) -> some View {
        let tile = VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 2) {
                Text(title).font(.caption.weight(.medium)).foregroundStyle(.secondary)
                Spacer(minLength: 0)
                if visible.contains(destination), openView != nil {
                    Image(systemName: "arrow.up.right").font(.caption2.bold()).foregroundStyle(color)
                }
            }
            Text(edge[key].text).font(.system(.subheadline, design: .rounded, weight: .bold))
                .foregroundStyle(color).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
        }.padding(10).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(color.opacity(0.075), in: RoundedRectangle(cornerRadius: 13)).accessibilityElement(children: .combine)
        if visible.contains(destination), let openView {
            Button { openView(destination) } label: { tile }
                .buttonStyle(.plain).accessibilityHint("Open " + destination.rawValue)
        } else { tile }
    }
    private var context: some View {
        Surface {
            if let reason = edge["reason"].string ?? study.atlas["decision"]["headline"].string {
                Text(ResearchCopy.prose(reason)).font(.headline).fixedSize(horizontal: false, vertical: true)
            }
            if let change = edge["turningPoint"].string {
                Kicker(title: "What could change", color: Paint.green)
                Text(ResearchCopy.prose(change)).font(.subheadline).fixedSize(horizontal: false, vertical: true)
            }
            if let risk = edge["risk"].string {
                Label("Key risk",systemImage:"shield.lefthalf.filled").font(.subheadline.bold()).foregroundStyle(Paint.amber)
                Text(ResearchCopy.prose(risk)).font(.subheadline).fixedSize(horizontal:false, vertical:true)
            }
            if let explanation = edge["pacePresentation"]["explanation"].string {
                DisclosureGroup("What does P mean?") { Caption(ResearchCopy.prose(explanation)) }.font(.subheadline.weight(.medium))
            }
        }
    }
    var body: some View {
        if readings.isEmpty {
            DecisionHero(study: study)
            if showRange { ScenarioOverview(study: study, openModel: openModel) }
            if edge["pacePresentation"]["rawLevel"].missing {
                HStack {
                    ForEach(0..<5,id: \.self) { i in
                        VStack(spacing:5) {
                            PaceGem(color:.secondary,filled:false).frame(width:16,height:16)
                            Text("P\(i)").font(.caption.monospacedDigit())
                        }.frame(maxWidth:.infinity)
                    }
                }.foregroundStyle(.secondary).accessibilityHidden(true)
            }
        } else {
            let wide = width == .regular && type <= .large
            let layout = wide ? AnyLayout(HStackLayout(alignment: .top, spacing: 14)) : AnyLayout(VStackLayout(alignment: .leading, spacing: 12))
            layout {
                dashboard.frame(maxWidth: .infinity)
                if showRange {
                    ScenarioOverview(study: study, openModel: openModel).frame(maxWidth: .infinity)
                } else { context.frame(maxWidth: .infinity) }
            }
            let strip = type >= .xxLarge ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout(alignment: .top, spacing: 8))
            strip {
                if store.preferences.visibleMetrics.contains("business") {
                    signal("Business", "businessLabel", Paint.green, .financials)
                }
                if store.preferences.visibleMetrics.contains("valuation") {
                    signal("Value", "valueLabel", Paint.amber, .valuation)
                }
                if store.preferences.visibleMetrics.contains("price"), !store.preferences.hiddenSignals.contains("technicals") {
                    signal("Timing", "timingLabel", Paint.violet, .technicals)
                }
            }
            layout {
                PaceBands(study: study, period: active["key"].text, date: active["date"].text)
                    .id(study.created).frame(maxWidth: .infinity)
                if showRange { context.frame(maxWidth: .infinity) }
            }
        }
    }
    private var dashboard: some View {
        let level = active["level"].text
        let ink = colors.indices.contains(Int(level) ?? -1) ? colors[Int(level) ?? 0] : .white
        return VStack(alignment: .leading, spacing: 13) {
            HStack {
                Label("AURYN PACE", systemImage: "diamond.inset.filled").accessibilityIdentifier("pace.dashboard")
                    .font(.caption.weight(.bold)).tracking(1.2).foregroundStyle(ink)
                Spacer()
                Text(active["key"].text == "forming" ? "Forming" : "Completed").font(.caption.bold())
            }
            HStack(alignment: .center, spacing: 13) {
                PaceGem(color:ink).frame(width:40,height:40)
                    .shadow(color:ink.opacity(0.32),radius:12)
                VStack(alignment: .leading, spacing: 3) {
                    let latest = active["key"].text == readings.first?["key"].text
                    let action = edge["pacePresentation"]["actionLabel"].string ?? study.atlas["decision"]["actionLabel"].text
                    Text(latest ? action : active["name"].text)
                        .font(.system(.title, design: .rounded, weight: .bold))
                    Text(active["code"].text + " · " + (latest ? active["name"].text : active["label"].text))
                        .foregroundStyle(ink).font(.subheadline.weight(.medium))
                }
            }.accessibilityElement(children: .combine)
            let flow = type >= .xxLarge ? AnyLayout(VStackLayout(spacing: 6)) : AnyLayout(HStackLayout(spacing: 7))
            flow {
                ForEach(readings.indices, id: \.self) { i in
                    let item = readings[i]
                    let selected = item["key"].text == active["key"].text
                    Button { picked = item["key"].text } label: {
                        VStack(alignment: .leading, spacing: 4) {
                            HStack(spacing: 5) {
                                Text(item["key"].text == "forming" ? "Forming" : "Completed")
                                Spacer(minLength: 0)
                                Text(item["code"].text).bold()
                            }.font(.footnote)
                            Text(stampText(item["date"].string)).font(.caption).foregroundStyle(.white.opacity(0.85))
                        }.padding(10).frame(maxWidth: .infinity, alignment: .leading)
                            .background(.white.opacity(selected ? 0.15 : 0.06), in: RoundedRectangle(cornerRadius: 12))
                            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(selected ? ink : .clear, lineWidth: 1.3))
                    }.buttonStyle(.plain).accessibilityIdentifier("period." + item["key"].text).accessibilityAddTraits(selected ? .isSelected : [])
                }
            }.sensoryFeedback(.selection, trigger: picked)
            if let reason = active["reason"].string {
                Text(reason).font(.footnote).foregroundStyle(.white.opacity(0.93)).fixedSize(horizontal: false, vertical: true)
            }
            if let detail = edge["pacePresentation"]["detail"].string, active["key"].text == readings.first?["key"].text {
                Text(detail).font(.caption).foregroundStyle(.white.opacity(0.84))
            }
        }.foregroundStyle(.white).padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .background(LinearGradient(colors: [Color(red: 0.09, green: 0.12, blue: 0.26),
                                                 Color(red: 0.17, green: 0.14, blue: 0.41),
                                                 Color(red: 0.07, green: 0.26, blue: 0.31)],
                                       startPoint: .topLeading, endPoint: .bottomTrailing), in: RoundedRectangle(cornerRadius: 22))
    }
}

struct PacePath: View {
    let rows: [Datum]
    let study: CompanyStudy
    @Binding var month: String
    @Binding var zone: Int
    private struct Close: Identifiable {
        let id: Int
        let month: String
        let date: String
        let value: Double
        let level: String
    }
    private var points: [Close] {
        var prices: [String:Double] = [:]
        for day in study.source["history"].list {
            if let date = day["time"].string { prices[String(date.prefix(10))] = day["close"].numeric }
        }
        return rows.enumerated().compactMap { i, r in
            let date = r["date"].text
            guard let price = prices[String(date.prefix(10))] else { return nil }
            return Close(id: i, month: r["month"].text, date: date, value: price,
                         level: r["confirmed"].missing ? r["forming"].text : r["confirmed"].text)
        }
    }
    var body: some View {
        let list = points
        if let focus = list.first(where: { $0.month == month }) ?? (month.isEmpty ? list.last : nil) {
            let values = list.map(\.value)
            let low = values.min() ?? 0, high = values.max() ?? 1
            let pad = max(0.01, (high-low)*0.14)
            Surface {
                HStack {
                    Readout(name: stampText(focus.date), value: money(focus.value,study.currency,detail: focus.value < 1))
                    Spacer()
                    if focus.level != "—" {
                        Text("P" + focus.level).font(.title2.bold()).foregroundStyle(zoneInk(focus.level))
                    }
                }
                Chart {
                    ForEach(list) { p in
                        LineMark(x: .value("Month", p.id), y: .value("Close", p.value))
                            .foregroundStyle(Paint.violet).lineStyle(.init(lineWidth: 2.2))
                        PointMark(x: .value("Month", p.id), y: .value("Close", p.value))
                            .symbol(.diamond).symbolSize(p.id == focus.id ? 100 : 28).foregroundStyle(zoneInk(p.level))
                    }
                    RuleMark(x: .value("Selection", focus.id)).foregroundStyle(Paint.violet.opacity(0.45))
                        .lineStyle(.init(lineWidth: 1, dash: [3,3]))
                }.chartYScale(domain: (low-pad)...(high+pad)).chartXAxis(.hidden).frame(height: 116)
                    .chartXSelection(value: Binding<Int?>(get: { focus.id }, set: { index in
                        guard let index, let p = list.first(where: { $0.id == index }) else { return }
                        month = p.month
                        if let n = Int(p.level) { zone = n }
                    }))
                HStack {
                    Text(list.first?.month ?? "")
                    Spacer()
                    Text(list.last?.month ?? "")
                }.font(.caption.monospacedDigit()).foregroundStyle(.secondary)
            }
        } else if !month.isEmpty { Caption("No matching close for the selected month.") }
    }
}

struct PaceOutcomes: View {
    let summary: Datum
    let zone: Int
    @Environment(\.dynamicTypeSize) private var type
    var body: some View {
        let outcomes = summary["outcomes"].list
        let scale = max(1,outcomes.flatMap { [$0["medianReturn"].numeric,$0["worstDownside"].numeric].compactMap { $0 }.map { abs($0) } }.max() ?? 0)
        Surface(gap: 12) {
            Kicker(title: "P\(zone) · Historical outcomes", color: zoneInk(String(zone)))
            ResearchColumns(minimum: 88) {
                Readout(name: "Visits", value: summary["visits"].text)
                Readout(name: "Median stay", value: summary["medianDuration"].missing ? "—" : summary["medianDuration"].text + " mo")
                Readout(name: "Months in zone", value: summary["months"].text)
            }
            let durations = summary["durationRange"].list
            if durations.count == 2 {
                Caption(summary["completedVisits"].text + " complete stays · " + durations[0].text + "–" + durations[1].text + " months")
            }
            ForEach(outcomes.indices, id: \.self) { i in
                let row = outcomes[i]
                let events = row["events"].list
                let median = row["medianReturn"].numeric, downside = row["worstDownside"].numeric
                Divider()
                if events.isEmpty {
                    ValueLine(row["months"].text + " months", "No complete visits")
                } else {
                    DisclosureGroup {
                        ForEach(events.indices, id: \.self) { j in
                            let event = events[j]
                            VStack(alignment: .leading, spacing: 5) {
                                Caption(event["startDate"].text + " – " + event["endDate"].text)
                                ValueLine("Return", pct(event["returnPct"].numeric))
                                ValueLine("Worst drop", pct(event["downsidePct"].numeric))
                            }.padding(.vertical, 7)
                        }
                    } label: {
                        ResearchColumns(minimum: 80) {
                            Readout(name: "\(events.count) samples", value: row["months"].text + " mo")
                            Readout(name: "Median", value: pct(median), color: Paint.direction(median))
                            Readout(name: "Worst drop", value: pct(downside), color: Paint.direction(downside))
                        }.foregroundStyle(.primary).padding(.vertical, 4)
                    }
                    GeometryReader { proxy in
                        let half = proxy.size.width/2
                        ZStack {
                            Capsule().fill(Paint.soft).frame(height: 6)
                            if let loss = downside {
                                Capsule().fill(Paint.loss.opacity(0.48)).frame(width: CGFloat(abs(loss)/scale)*half,height: 6)
                                    .offset(x: CGFloat(loss/scale)*half/2)
                            }
                            if let middle = median {
                                Capsule().fill(Paint.direction(middle)).frame(width: CGFloat(abs(middle)/scale)*half,height: 4)
                                    .offset(x: CGFloat(middle/scale)*half/2)
                            }
                            Rectangle().fill(.secondary).frame(width: 1,height: 12)
                        }
                    }.frame(height: 12).accessibilityHidden(true)
                }
            }
            Caption("Each row follows separate entries. Small samples can be misleading. Past results don’t predict future returns.")
        }
    }
}


struct PaceShelf: View {
    @EnvironmentObject private var store: Store
    let data: Snapshot
    let symbols: [String]
    var featured = false
    @State private var started = false
    @State private var limit = 0
    @State private var loading = false
    @State private var failures = Set<String>()
    @State private var attempt = 0
    @Environment(\.horizontalSizeClass) private var width
    @Environment(\.dynamicTypeSize) private var textSize
    private func gridCount(_ count:Int) -> Int {
        if textSize > .xLarge { return 1 }
        if width == .regular && textSize <= .large { return min(4,max(1,count)) }
        return min(2,max(1,count))
    }
    private var eligible: [String] {
        var seen = Set<String>()
        return symbols.filter { validTicker($0) && seen.insert($0).inserted }
    }
    var body: some View {
        let list = eligible
        if (data.demo || data.marketEnabled) && data.access.features.technicals == true && !list.isEmpty {
            let visible = Array(list.prefix(limit))
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Label("Monthly Pace", systemImage: "diamond.inset.filled")
                        .font(.subheadline.bold()).foregroundStyle(Paint.violet)
                    Spacer()
                    if loading { ProgressView().controlSize(.small) }
                    Button(limit == 0 ? "Show first \(min(list.count, 4))" : "Hide") {
                        limit = limit == 0 ? min(4, list.count) : 0
                    }.font(.footnote.bold()).frame(minHeight: 44)
                }
                if limit == 0 && !data.demo && data.access.limits.research >= 0 {
                    Caption("Scanning uses your monthly company allowance.")
                }
                if !visible.isEmpty {
                    let count = gridCount(visible.count)
                    LazyVGrid(columns:Array(repeating:GridItem(.flexible(minimum:0),spacing:9,alignment:.top),count:count),spacing:9) {
                        ForEach(visible, id: \.self) { symbol in
                            let held = data.workspace.positions.contains { $0.symbol == symbol && $0.assetType != "cash" }
                            let row = store.paceRows[symbol]?.1[held ? "signal" : "entrySignal"] ?? .empty
                            let ink = zoneInk(row["view"]["rawLevel"].text)
                            NavigationLink(value: Ticker(symbol: symbol, view: .pace)) {
                                VStack(alignment: .leading, spacing: 6) {
                                    HStack {
                                        Text(symbol).font(.subheadline.bold())
                                        Spacer(minLength: 3)
                                        if !row.missing {
                                            PaceGem(color: ink).frame(width: 12, height: 12)
                                            Text(row["view"]["code"].text).font(.subheadline.bold()).foregroundStyle(ink)
                                        }
                                    }
                                    if row.missing {
                                        Caption(failures.contains(symbol) ? "Unavailable" : "Checking…")
                                    } else {
                                        Text(row["action"].text).font(.footnote.weight(.medium))
                                        ForEach(row["periods"].list.indices, id: \.self) { i in
                                            let item = row["periods"].list[i]
                                            HStack {
                                                Text(item["key"].text == "forming" ? "Forming" : "Completed")
                                                Spacer(minLength: 1)
                                                Text(item["code"].text).bold()
                                            }.font(.caption2).foregroundStyle(.secondary)
                                        }
                                        if let date = row["periods"].list.first?["date"].string { Caption(stampText(date)) }
                                    }
                                }.padding(11).frame(maxWidth: .infinity,maxHeight: .infinity,alignment: .topLeading)
                                    .background(ink.opacity(0.08), in: RoundedRectangle(cornerRadius: 13)).contentShape(Rectangle())
                            }.buttonStyle(.plain).accessibilityIdentifier("pace." + symbol)
                        }
                    }
                    if !loading {
                        if !failures.isEmpty { Button("Retry unavailable readings") { attempt += 1 } }
                        if limit < list.count { Button("Check next \(min(4, list.count-limit))") { limit += 4 }.frame(minHeight: 44) }
                    }
                }
            }.padding(.horizontal, 12).padding(.vertical, 4)
                .background(Paint.violet.opacity(0.04), in: RoundedRectangle(cornerRadius: 16))
                .onAppear {
                    guard !started, data.automaticReports else { return }
                    started = true
                    limit = min(featured ? 4 : 2, list.count)
                }
                .task(id: visible.joined(separator: ",") + "-\(attempt)") { await read(visible) }
        }
    }

    @MainActor private func read(_ names: [String]) async {
        let generation = store.generation
        let remaining = names.filter { symbol in
            guard let existing = store.paceRows[symbol] else { return true }
            return Date().timeIntervalSince(existing.0) > 300
        }
        loading = !remaining.isEmpty
        failures = []
        defer { if !Task.isCancelled { loading = false } }
        for index in stride(from: 0, to: remaining.count, by: 2) {
            let chunk = Array(remaining.dropFirst(index).prefix(2))
            do {
                try Task.checkCancellation()
                let response: Datum
                if data.demo {
                    var values: [String:Any] = [:]
                    for symbol in chunk {
                        let study = try await store.study(symbol)
                        let edge = study.atlas["edge"]
                        let result: [String:Any] = ["periods":edge["pacePeriods"].raw,"view":edge["pacePresentation"].raw,"action":edge["assessment"].raw]
                        values[symbol] = ["entrySignal":result,"signal":result]
                    }
                    response = Datum(values)
                } else {
                    response = try await store.readReport("pace-scan", ["symbols":chunk.joined(separator: ",")])
                }
                guard !Task.isCancelled, store.generation == generation else { return }
                for symbol in chunk {
                    if response[symbol]["signal"].missing { failures.insert(symbol); store.paceRows[symbol] = nil }
                    else { store.paceRows[symbol] = (Date(), response[symbol]) }
                }
            } catch {
                guard !Task.isCancelled, store.generation == generation else { return }
                for symbol in chunk { failures.insert(symbol); store.paceRows[symbol] = nil }
            }
        }
    }
}

// One scan per period on the local model actor. A period switch never reuses the other month's bands.
private struct PaceBands: View {
    let study: CompanyStudy
    let period: String
    let date: String
    @State private var results: [String:Datum] = [:]
    @State private var focus: Int?
    @Environment(\.dynamicTypeSize) private var type
    private let stages = ["Pause", "Watch / hold", "Start small", "Build gradually", "Deep accumulation"]
    private var model: Datum { results[period] ?? .empty }
    private var rows: [Datum] { model["ladder"].list }
    private var current: Int? { rows.firstIndex { $0["current"].text == "Yes" } }
    private func price(_ d: Datum) -> String {
        guard let n = d.numeric else { return "—" }
        return money(n, study.currency, detail: n < 1)
    }
    private func label(_ item: Datum) -> String {
        let prefix = ["at-or-above":"≥ ", "at-or-below":"≤ "][item["relation"].text] ?? ""
        return prefix + price(item["price"])
    }
    // The same zone may occur more than once. Find the nearest boundary
    // on each side of the actual close, independent of P-number order.
    private func nearest(above: Bool, reference: Double) -> Datum? {
        let edge = above ? "low" : "high"
        return model["ranges"].list.filter { item in
            guard let amount = item[edge].numeric, let level = item["level"].numeric,
                  (0...4).contains(level), let current, level != Double(current) else { return false }
            return above ? amount >= reference : amount <= reference
        }.min { abs(($0[edge].numeric ?? 0) - reference) < abs(($1[edge].numeric ?? 0) - reference) }
    }
    @ViewBuilder private func cutoff(above: Bool, reference: Double) -> some View {
        let title = above ? "Next higher" : "Next lower"
        let edge = above ? "low" : "high"
        if let match = nearest(above: above, reference: reference),
           let value = match[edge].numeric, let level = match["level"].numeric {
            let index = Int(level)
            let color = zoneInk(String(index))
            Button { focus = index } label: {
                VStack(alignment: .leading, spacing: 5) {
                    Text(title).font(.caption.weight(.medium)).foregroundStyle(.secondary)
                    Text(price(match[edge])).font(.system(.headline, design: .rounded, weight: .bold))
                        .lineLimit(1).minimumScaleFactor(0.7)
                    HStack(spacing: 4) {
                        PaceGem(color: color).frame(width: 12, height: 12)
                        Text("P\(index)")
                        Spacer(minLength: 2)
                        Text(pct((value / reference - 1) * 100))
                    }.font(.caption.bold()).foregroundStyle(color)
                }.monospacedDigit().padding(10).frame(maxWidth: .infinity, alignment: .leading)
                    .background(color.opacity(0.08), in: RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(focus == index ? color : .clear))
            }.buttonStyle(.plain).accessibilityHint("Show ranges for P\(index)")
        } else {
            VStack(alignment: .leading, spacing: 5) {
                Text(title).font(.caption.weight(.medium))
                Caption("No change in sampled prices")
            }.padding(10).frame(maxWidth: .infinity, alignment: .leading)
                .background(Paint.soft, in: RoundedRectangle(cornerRadius: 12))
        }
    }
    private func stage(_ i: Int, compact: Bool) -> some View {
        let step = rows[i]
        let color = zoneInk(String(i))
        let selected = (focus ?? current) == i
        let right = label(step)
        let layout = compact || type >= .xxLarge ? AnyLayout(VStackLayout(spacing: 5)) : AnyLayout(HStackLayout(spacing: 8))
        return Button { focus = i } label: {
            layout {
                ZStack {
                    if compact { Rectangle().fill(Paint.hairline).frame(height: 1) }
                    PaceGem(color:color,filled:i == current).frame(width: i == current ? 22 : 15, height: i == current ? 22 : 15)
                }.frame(height:24)
                Text("P\(i)").font(.footnote.bold())
                if !compact {
                    Text(stages[i]).font(.subheadline).foregroundStyle(Color.primary)
                    if type < .xxLarge { Spacer(minLength: 1) }
                }
                if !compact {
                    Text(right).font(.caption.weight(.semibold)).monospacedDigit()
                }
            }.padding(.horizontal,compact ? 2 : 9).padding(.vertical,7)
                .frame(maxWidth:.infinity,minHeight:44).foregroundStyle(color)
                .background(color.opacity(selected ? 0.13 : 0), in: RoundedRectangle(cornerRadius:10))
                .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityLabel("P\(i) " + stages[i] + ", " + right)
            .accessibilityAddTraits(selected ? .isSelected : [])
            .accessibilityValue(i == current ? "Reference zone" : "")
    }
    var body: some View {
        Surface(gap: 10) {
            HStack {
                Text("Pace price zones").font(.headline)
                Spacer()
                Text(period == "forming" ? "Forming" : "Completed")
                    .font(.caption.bold()).foregroundStyle(Paint.violet)
            }
            if results[period] == nil {
                ProgressView("Calculating price bands").font(.footnote)
            } else if rows.isEmpty {
                Caption("There isn’t enough settled history to map this reading.")
            } else {
                Caption(stampText(date) + " · Reference " + price(model["reference"]))
                if let close = model["reference"].numeric, close > 0, current != nil {
                    let pair = type >= .xxLarge ? AnyLayout(VStackLayout(spacing: 7)) : AnyLayout(HStackLayout(spacing: 7))
                    pair {
                        cutoff(above: false, reference: close)
                        cutoff(above: true, reference: close)
                    }
                }
                let compact = type < .xxLarge
                let layout = compact ? AnyLayout(HStackLayout(spacing: 2)) : AnyLayout(VStackLayout(spacing: 2))
                layout {
                    ForEach(rows.indices, id: \.self) { i in
                        stage(i, compact:compact)
                    }
                }
                if let selected = focus ?? current, stages.indices.contains(selected) {
                    let matches = model["ranges"].list.filter { $0["level"].numeric == Double(selected) }
                    Kicker(title: "P\(selected) · " + stages[selected] + " · Sampled bands", color: zoneInk(String(selected)))
                    if matches.isEmpty { Caption("This zone did not appear in the sampled price range.") }
                    ForEach(matches.indices, id: \.self) { i in
                        let item = matches[i]
                        Text(price(item["low"]) + " – " + price(item["high"])).font(.subheadline.bold()).monospacedDigit()
                    }
                }
                DisclosureGroup("How to read the bands") {
                    Caption("The filled diamond marks the reference. The two tiles show the nearest estimated zone changes if only the closing price moves. A zone may cover several separate ranges. The boundaries can shift next session.")
                    if let policy = model["policy"].string { Caption(ResearchCopy.prose(policy)) }
                }.font(.footnote.weight(.semibold))
            }
        }.sensoryFeedback(.selection, trigger: focus)
            .task(id: period) {
                focus = nil
                guard results[period] == nil else { return }
                let request = Datum(["mode":"bands","r":study.source.raw,"period":period])
                let result = try? await Calculations.shared.call(request)
                guard !Task.isCancelled else { return }
                results[period] = result?["date"].string == date ? (result ?? .empty) : .empty
            }
    }
}

private struct CheckDetail: Identifiable {
    let record: Datum
    var id: String { record["label"].text }
}
struct PaceEvidence: View {
    let study: CompanyStudy
    @State private var detail: CheckDetail?
    var body: some View {
        let edge = study.atlas["edge"]
        let brief = edge["brief"]
        let records = brief["checks"].list
        let changes = edge["decision"]["changeConditions"].list
        Surface {
            Label("Model checks", systemImage: "checklist").font(.headline)
            if !records.isEmpty {
                ResearchColumns {
                    ForEach(records.indices, id: \.self) { i in
                        let record = records[i]
                        let ok = record["status"].text == "available"
                        Button { detail = CheckDetail(record: record) } label: {
                            StudyTile(title: record["label"].text, value: human(record["status"].text),
                                      ink: ok ? Paint.green : Paint.amber)
                        }.buttonStyle(.plain).multilineTextAlignment(.leading)
                    }
                }
            }
            if let action = study.model["contribution"]["label"].string {
                Text(action).font(.headline).foregroundStyle(Paint.violet)
                Caption(study.model["contribution"]["meaning"].text)
            }
            if changes.count > 1 {
                DisclosureGroup("Other changes to monitor") {
                    ForEach(1..<changes.count, id: \.self) { index in
                        Text(changes[index].text).font(.footnote).padding(.vertical, 5)
                    }
                }
            }
            Branch(title: "Model inputs & assumptions", value: brief["accumulation"])
        }.sheet(item: $detail) { item in
            NavigationStack {
                ContentPage {
                    Kicker(title: human(item.record["status"].text), color: Paint.violet)
                    Text(item.record["detail"].text).font(.body)
                }.navigationTitle(item.record["label"].text).navigationBarTitleDisplayMode(.inline)
                    .toolbar { CloseButton() }
            }.presentationDetents([.medium, .large])
        }
    }
}

struct PaceSignals: View {
    @EnvironmentObject private var store: Store
    let symbol:String
    @State private var note:String?
    @State private var retry = 0
    var body: some View {
        if let data = store.snapshot, data.automaticReports {
            VStack(alignment:.leading,spacing:8) {
                if let row = store.paceRows[symbol]?.1 {
                    ResearchColumns {
                        ForEach(["entrySignal","signal"],id:\.self) { key in
                            let signal = row[key]
                            if !signal.missing {
                                StudyTile(title:key == "entrySignal" ? "New position" : "Already held",
                                          value:signal["view"]["code"].text + " · " + signal["action"].text,
                                          ink:zoneInk(signal["view"]["rawLevel"].text))
                            }
                        }
                    }
                } else if let note { RetryLine(message:note) { retry += 1 } }
                else { ProgressView("Checking Pace") }
            }.task(id:symbol + String(retry)) {
                if let hit = store.paceRows[symbol], Date().timeIntervalSince(hit.0) < 300 { return }
                do {
                    let result = try await store.readReport("pace-scan", ["symbols":symbol],refresh: retry > 0)
                    guard !result[symbol]["signal"].missing else { throw RequestFailure(code:503) }
                    store.paceRows[symbol] = (Date(),result[symbol])
                } catch { if !Task.isCancelled { note = failureText(error) } }
            }
        } else { SourceLane(title:"Entry and holding signals",path:"pace-scan",query:["symbols":symbol]) }
    }
}
