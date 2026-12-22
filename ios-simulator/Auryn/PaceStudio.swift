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
            VStack(alignment: .leading, spacing: 3) {
                Text("Open saved companies in").font(.footnote.weight(.medium)).foregroundStyle(Paint.muted)
                    .padding(.leading, 6)
                let labels = options.map { $0 == .technicals ? "Trend" : $0.rawValue }
                let active = Lens.landing(data, "APP", preference: preference.isEmpty ? nil : preference)
                AurynTabs(items: labels, selection: Binding(get: {
                    active == .technicals ? "Trend" : active.rawValue
                }, set: { value in
                    preference = value == "Trend" ? Lens.technicals.rawValue : value
                }))
                if !data.demo && data.access.limits.research >= 0 {
                    Caption("Views other than Chart use your monthly research allowance.")
                }
            }
            .padding(.vertical, 4)
        }
    }
}

// Signed-in Pace colors. The zone is distinct from the decision and daily return.
private enum PacePalette {
    static let ink = [
        Paint.adaptive(0xB6274C, 0xFFA8B8), Paint.adaptive(0x975007, 0xFFCC74),
        Paint.adaptive(0x5734C4, 0xCBB8FF), Paint.adaptive(0x1753BB, 0x9FCBFF),
        Paint.adaptive(0x006A57, 0x63EBC8)
    ]
    static let fill = [
        Paint.adaptive(0xFFE4EC, 0x502436), Paint.adaptive(0xFFEAC3, 0x49311D),
        Paint.adaptive(0xEBE4FF, 0x3E2B64), Paint.adaptive(0xDEEAFF, 0x1E3865),
        Paint.adaptive(0xCBF6EA, 0x0F443F)
    ]
}

func zoneInk(_ level: String) -> Color {
    guard let i = Int(level), PacePalette.ink.indices.contains(i) else { return Paint.muted }
    return PacePalette.ink[i]
}

struct ResearchColumns<Content: View>: View {
    @Environment(\.dynamicTypeSize) private var type
    var minimum: CGFloat = 135
    @ViewBuilder let content: () -> Content
    var body: some View {
        let size: GridItem.Size = type >= .xxLarge ? .flexible(minimum: 0) : .adaptive(minimum: minimum)
        LazyVGrid(columns: [GridItem(size, spacing: 9, alignment: .topLeading)], spacing: 9) {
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
            Text(title).font(.caption.weight(.medium)).foregroundStyle(Paint.muted)
            Text(value).font(.system(.headline, design: .rounded, weight: .medium))
                .monospacedDigit().foregroundStyle(ink).minimumScaleFactor(0.78)
            if let detail { Text(detail).font(.caption).foregroundStyle(Paint.muted) }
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

// The six faces and central highlight follow the artwork in pace-diamond.svg.
private struct PaceCrystal: View {
    var body: some View {
        Canvas { context, size in
            func point(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
                CGPoint(x: size.width * x / 120, y: size.height * y / 128)
            }
            func polygon(_ points: CGPoint...) -> Path {
                var path = Path()
                path.addLines(points)
                path.closeSubpath()
                return path
            }
            let top = point(60, 4), bottom = point(60, 124)
            let left = point(4, 64), right = point(116, 64)
            let a = point(36, 64), b = point(92, 62)
            let outline = polygon(top, right, bottom, left)
            context.fill(outline, with: .color(Color(red: 0.51, green: 0.81, blue: 0.65)))
            context.fill(polygon(top, a, left), with: .color(Color(red: 0.86, green: 0.96, blue: 0.31)))
            let light = Gradient(colors: [Color(red: 0.96, green: 1, blue: 0.68),
                                          Color(red: 0.46, green: 0.83, blue: 0.68)])
            context.fill(polygon(top, b, a), with: .linearGradient(light, startPoint: top, endPoint: b))
            context.fill(polygon(top, right, b), with: .color(Color(red: 0.64, green: 0.91, blue: 0.78)))
            context.fill(polygon(left, a, bottom), with: .color(Color(red: 0.62, green: 0.81, blue: 0.25)))
            context.fill(polygon(a, b, bottom), with: .color(Color(red: 0.17, green: 0.67, blue: 0.55)))
            context.fill(polygon(b, right, bottom), with: .color(Color(red: 0.31, green: 0.79, blue: 0.72)))
            context.fill(polygon(a, point(60, 63), bottom), with: .color(Color(red: 0.72, green: 0.9, blue: 0.56)))
            context.stroke(polygon(top, b, bottom, a), with: .color(.white.opacity(0.55)), lineWidth: 0.6)
            var ridge = Path()
            ridge.addLines([left, b, right])
            context.stroke(ridge, with: .color(.white.opacity(0.7)), lineWidth: 0.6)
        }
        .shadow(color: Paint.green.opacity(0.2), radius: 9, y: 5)
        .accessibilityHidden(true)
    }
}

enum MonthlyZone {
    static let names = ["Price pause", "Watch zone", "Initial zone", "Deeper zone", "Deep zone"]

    private static func checked(_ item: Datum) -> Int? {
        guard let value = item.numeric, let index = Int(exactly: value),
              names.indices.contains(index) else { return nil }
        return index
    }

    static func level(_ reading: Datum) -> Int? { checked(reading["level"]) }

    static func history(_ row: Datum) -> (level: Int, forming: Bool)? {
        if let value = checked(row["confirmed"]) { return (value, false) }
        if let value = checked(row["forming"]) { return (value, true) }
        return nil
    }
}

// A level may span several disjoint ranges. Select the closest valid
// boundary on each side of the reference once, independently of focus.
private struct PaceBoundaries {
    struct Edge {
        let level: Int
        let price: Double
    }
    private(set) var higher: Edge?
    private(set) var lower: Edge?

    mutating func include(level: Int, low: Double, high: Double, reference: Double, current: Int) {
        guard MonthlyZone.names.indices.contains(level), level != current,
              low.isFinite, high.isFinite, low >= 0, high >= low,
              reference.isFinite, reference > 0 else { return }
        if low >= reference, low < (higher?.price ?? .infinity) {
            higher = Edge(level: level, price: low)
        }
        if high <= reference, high > (lower?.price ?? -.infinity) {
            lower = Edge(level: level, price: high)
        }
    }
}

// The headline is the qualified plan for this position. An underlying
// technical action can say Add when the contribution decision is Hold.
// Never infer the plan from that raw action, a ticker or the price zone.
struct StudyDirection {
    let action: String
    let context: String?
    let alternate: (title: String, action: String)?

    init(_ decision: Datum) {
        func clean(_ value: Datum) -> String? {
            guard let string = value.string?.trimmingCharacters(in: .whitespacesAndNewlines),
                  !["", "-", "—", "null", "undefined"].contains(string.lowercased()) else { return nil }
            return ResearchCopy.guidance(string)
        }
        context = clean(decision["contextLabel"])
        let selected = clean(decision["actionLabel"])
        action = selected ?? "Decision pending"
        let labels = decision["actionLabels"]
        if let entry = clean(labels["entry"]), let held = clean(labels["holding"]), entry != held,
           context != nil, let selected, selected == entry || selected == held {
            alternate = selected == held ? ("New position", entry) : ("Already held", held)
        } else {
            alternate = nil
        }
    }
}

struct PaceStudio: View {
    @EnvironmentObject private var store: Store
    let study: CompanyStudy
    var visible: [Lens] = []
    var openView: ((Lens) -> Void)? = nil
    private var openModel: (() -> Void)? {
        guard visible.contains(.valuation), let openView else { return nil }
        return { openView(.valuation) }
    }
    private var showRange: Bool {
        study.source["company"]["assetType"].string == "stock" &&
        store.preferences.visibleMetrics.contains("valuation") &&
        (visible.isEmpty || visible.contains(.atlas) || visible.contains(.valuation))
    }
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.horizontalSizeClass) private var width
    private var edge: Datum { study.atlas["edge"] }
    private var decision: Datum { study.atlas["decision"] }
    private var wide: Bool { width == .regular && type <= .large }

    // The current price zone and permitted contribution are separate readings.
    // Neither changes when someone explores a different month or price band.
    private var pace: Datum { decision["pace"] }
    private var hasRisk: Bool { edge["riskReview"].raw as? Bool == true }
    private var growthReview: Bool { decision["explanation"]["code"].string == "growthReview" }
    private var plan: String {
        if hasRisk || growthReview { return "Contributions paused" }
        let contribution = study.model["contribution"]
        guard let multiple = contribution["multiple"].numeric else { return "Contribution pending" }
        if multiple > 0, let label = contribution["label"].string {
            return ResearchCopy.guidance(label)
        }
        if pace["eligibleLevel"].numeric == 0 { return "Contributions paused" }
        if pace["awaitingClose"].raw as? Bool == true { return "Waiting for month-end" }
        if decision["action"].string == "Review" { return "Review the business before adding" }
        return "No scheduled addition"
    }

    // Keep today's plan independent of comparisons to the prior month.
    // The period controls supply the dates when both readings are available.
    private var headline: some View {
        let reading = StudyDirection(decision)
        return HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                if let level = MonthlyZone.level(pace), let date = pace["date"].string {
                    let period = pace["provisional"].raw as? Bool == true ? "Forming" : "Last completed"
                    let zone = (pace["provisional"].raw as? Bool == true ? "Forming " : "") + "P\(level) · " + MonthlyZone.names[level]
                    let context = reading.context ?? "Monthly Pace"
                    ViewThatFits(in: .horizontal) {
                        Text(context + "   ·   " + zone).fixedSize()
                        VStack(alignment: .leading, spacing: 3) { Text(context); Text(zone) }
                    }.font(.footnote.weight(.medium)).foregroundStyle(Paint.green)
                    Text(reading.action)
                        .font(.system(.title, design: .rounded, weight: .bold))
                        .foregroundStyle(hasRisk || growthReview ? Paint.amber : Paint.ink)
                        .accessibilityAddTraits(.isHeader)
                        .accessibilityIdentifier("pace.dashboard")
                        .accessibilityLabel("Current monthly Pace, " + reading.action)
                        .accessibilityValue(period + ", " + StudyDate.session(date))
                    if decision["explanation"]["code"].string == "steady" {
                        Text(decision["headline"].string ?? "Deep drawdown. Check the recovery conditions.").font(.subheadline).foregroundStyle(Paint.muted).fixedSize(horizontal:false,vertical:true)
                    } else if plan != reading.action { Text(plan).font(.subheadline).foregroundStyle(Paint.muted) }
                    if !edge["pacePeriods"].list.contains(where: {
                        $0["date"].string == date && MonthlyZone.level($0) == level
                    }) {
                        Text(period + " · " + StudyDate.session(date)).font(.caption).foregroundStyle(Paint.green)
                    }
                } else {
                    Text("Monthly Pace pending").font(.headline.weight(.medium))
                        .accessibilityAddTraits(.isHeader).accessibilityIdentifier("pace.dashboard")
                    if hasRisk || growthReview { Text(plan).font(.footnote).foregroundStyle(Paint.amber) }
                }
            }.fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            if type <= .xLarge {
                PaceCrystal().frame(width: 43, height: 46).accessibilityHidden(true)
            }
        }
    }

    @ViewBuilder private var businessNote: some View {
        let review = StudyReview(decision)
        if hasRisk || review.title != nil || review.detail != nil {
            let title = ResearchCopy.guidance(review.title ?? decision["context"]["title"].string ?? "Business review")
            let raw = review.detail ?? decision["context"]["why"].string ?? decision["headline"].string
            let reason = raw.map(ResearchCopy.guidance)
            let label = Label(title, systemImage: hasRisk ? "exclamationmark.triangle" : "chart.line.uptrend.xyaxis")
                .font(.footnote.weight(.medium)).foregroundStyle(hasRisk ? Paint.amber : Paint.ink)
            Group {
                if let reason, !reason.isEmpty, reason != title, reason != plan {
                    if hasRisk || growthReview {
                        // Keep active warnings visible even in compact layouts.
                        HStack(alignment: .firstTextBaseline, spacing: 7) {
                            Image(systemName: "exclamationmark.triangle").foregroundStyle(Paint.amber)
                                .accessibilityHidden(true)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(title).fontWeight(.medium).foregroundStyle(Paint.amber)
                                Text(reason).foregroundStyle(Paint.ink)
                            }
                        }.font(.footnote).accessibilityElement(children: .combine)
                    } else {
                        DisclosureGroup {
                            Text(reason).font(.footnote).foregroundStyle(Paint.ink)
                        } label: { label }
                    }
                } else {
                    label
                }
            }
            .padding(.horizontal, 3)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityIdentifier("pace.businessReview")
        }
    }

    private var dashboard: some View {
        ResearchPanel(inset: 12, gap: 7) {
            headline
        } details: {
            if !hasRisk, !growthReview, pace["awaitingClose"].raw as? Bool == true,
               let eligible = pace["eligibleLevel"].numeric, let level = Int(exactly: eligible),
               MonthlyZone.names.indices.contains(level) {
                Text("P\(level) sets the current limit until the month closes.")
                    .font(.footnote).foregroundStyle(Paint.amber)
                    .fixedSize(horizontal: false, vertical: true)
            }
            businessNote
            PaceBands(study: study).id(study.created)
        }
    }

    private struct Factor: Identifiable {
        let title: String
        let text: String
        let color: Color
        let id: Lens
    }

    private var factors: [Factor] {
        let prefs = store.preferences
        let business = edge["business"].string
        let ink = business == "strong" ? Paint.green : (business == "weak" ? Paint.loss : Paint.ink)
        var rows: [Factor] = []
        if prefs.visibleMetrics.contains("business"), let label = edge["businessLabel"].string {
            rows.append(Factor(title: "Business", text: label, color: ink, id: .financials))
        }
        if prefs.visibleMetrics.contains("valuation"), let label = edge["valueLabel"].string {
            let color = edge["value"].string == "supported" ? Paint.green : Paint.amber
            rows.append(Factor(title: "Valuation", text: label, color: color, id: .valuation))
        }
        if prefs.visibleMetrics.contains("price"), !prefs.hiddenSignals.contains("technicals"),
           let label = edge["timingLabel"].string {
            rows.append(Factor(title: "Timing", text: label, color: Paint.violet, id: .technicals))
        }
        return rows
    }

    private func factorLabel(_ item: Factor, linked: Bool) -> some View {
        let layout = type >= .xxLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
                                     : AnyLayout(HStackLayout(spacing: 10))
        return layout {
            Label(item.title, systemImage: item.id.glyph).font(.subheadline.weight(.medium))
                .foregroundStyle(Paint.muted)
            if type < .xxLarge { Spacer(minLength: 0) }
            HStack(spacing: 7) {
                Text(ResearchCopy.guidance(item.text)).font(.subheadline.weight(.medium)).fixedSize(horizontal: false, vertical: true)
                if linked { Image(systemName: "arrow.up.right").font(.caption.weight(.medium)).accessibilityHidden(true) }
            }.foregroundStyle(item.color)
        }
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        .contentShape(Rectangle()).accessibilityElement(children: .combine)
    }

    private var assessment: some View {
        let items = factors
        return Surface(inset: 11, gap: 0) {
            ForEach(items) { item in
                if visible.contains(item.id), let openView {
                    Button { openView(item.id) } label: { factorLabel(item, linked: true) }
                        .buttonStyle(.plain).accessibilityHint("Open " + item.id.rawValue)
                } else { factorLabel(item, linked: false) }
                Divider()
            }
            if wide { review }
            DisclosureGroup(wide ? "Decision details" : "What could change?") {
                VStack(alignment: .leading, spacing: 10) {
                    if !hasRisk && !growthReview, let headline = decision["headline"].string ?? edge["reason"].string {
                        Text(ResearchCopy.guidance(headline)).font(.subheadline)
                    }
                    if !wide { review }
                    // Compare both positions using the same full business
                    // assessment. A separate price scan can lack these inputs.
                    if let alternative = StudyDirection(decision).alternate {
                        ValueLine(alternative.title, alternative.action)
                    }
                    if StudyReview(decision).detail == nil, let detail = edge["pacePresentation"]["detail"].string { Caption(ResearchCopy.guidance(detail)) }
                    if let meaning = edge["pacePresentation"]["explanation"].string {
                        DisclosureGroup("What does P mean?") { Caption(ResearchCopy.guidance(meaning)) }
                    }
                }.padding(.top, 8)
            }.font(.subheadline.weight(.medium)).frame(minHeight: 44)
        }
    }

    @ViewBuilder private var review: some View {
        if let change = edge["turningPoint"].string {
            Label("Next check", systemImage: "scope").font(.footnote.weight(.medium)).foregroundStyle(Paint.green)
            Text(ResearchCopy.guidance(change)).font(.subheadline).fixedSize(horizontal: false, vertical: true)
        }
        if let risk = edge["risk"].string {
            Label("Key risk", systemImage: "shield.lefthalf.filled").font(.footnote.weight(.medium)).foregroundStyle(Paint.amber)
            Text(ResearchCopy.guidance(risk)).font(.subheadline).fixedSize(horizontal: false, vertical: true)
        }
    }

    var body: some View {
        let layout = wide ? AnyLayout(HStackLayout(alignment: .top, spacing: 18))
                          : AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
        layout {
            dashboard
            if wide {
                VStack(alignment: .leading, spacing: 12) {
                    if showRange { CaseBand(study: study, openModel: openModel) }
                    if !edge.missing { assessment }
                }.frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        if !wide {
            if showRange { CaseBand(study: study, openModel: openModel) }
            if !edge.missing { assessment }
        }
    }
}

// Selection IDs are absolute offsets into the report. The chart shows only
// the requested suffix, so including zero can leave most of the plot blank.
private func visiblePaceDomain(first: Int, last: Int) -> ClosedRange<Int> {
    first < last ? first...last : (first - 1)...(first + 1)
}

struct PacePath: View {
    let rows: [Datum]
    let study: CompanyStudy
    @Binding var month: String
    @Binding var zone: Int
    @Environment(\.dynamicTypeSize) private var type
    @State private var timeline: [Close?]?
    @State private var preparedFor: Date?

    private struct Close: Identifiable, Sendable {
        let id: Int
        let month: String
        let day: String
        let value: Double
        let amount: String
        let level: String
        let forming: Bool
    }

    // The picker always selects a suffix. Keep missing closes in the index so
    // a gap cannot pull an older month into the selected date range.
    private var points: [Close] {
        guard let timeline else { return [] }
        return timeline.suffix(rows.count).compactMap { $0 }
    }

    private func graph(_ list: [Close], focus: Close) -> some View {
        let domain = visiblePaceDomain(first: list.first?.id ?? focus.id, last: list.last?.id ?? focus.id)
        let values = list.map(\.value)
        let low = values.min() ?? 0, high = values.max() ?? 1
        let pad = max(0.00000001, high * 0.005, (high - low) * 0.14)
        let floor = max(0, low - pad)
        let fill = LinearGradient(colors: [Paint.green.opacity(0.22), Paint.green.opacity(0.015)],
                                  startPoint: .top, endPoint: .bottom)
        return Chart {
            ForEach(list) { p in
                AreaMark(x: .value("Month", p.id), yStart: .value("Baseline", floor), yEnd: .value("Close", p.value))
                    .foregroundStyle(fill)
                LineMark(x: .value("Month", p.id), y: .value("Close", p.value))
                    .foregroundStyle(Paint.green).lineStyle(.init(lineWidth: 2))
            }
            RuleMark(x: .value("Selection", focus.id)).foregroundStyle(Paint.muted.opacity(0.70))
                .lineStyle(.init(lineWidth: 1, dash: [3, 3]))
            ForEach(list) { p in
                PointMark(x: .value("Month", p.id), y: .value("Close", p.value))
                    .symbol(.diamond).symbolSize(p.id == focus.id ? 100 : (list.count > 36 ? 10 : 28))
                    .foregroundStyle(zoneInk(p.level))
                    .accessibilityLabel(Text(p.day))
                    .accessibilityValue(Text((p.level == "—" ? "Unrated" : "P" + p.level) + ", " + p.amount))
            }
        }
        .chartXScale(domain: domain, range: .plotDimension(startPadding: 7, endPadding: 7))
        .chartYScale(domain: floor...(high + pad))
        .chartXAxis(.hidden)
        .chartYAxis {
            AxisMarks(position: .trailing, values: .automatic(desiredCount: 3)) { _ in
                AxisGridLine(stroke: StrokeStyle(lineWidth: 1, dash: [3, 3])).foregroundStyle(Paint.hairline)
                AxisValueLabel().foregroundStyle(Paint.muted)
            }
        }
        .frame(height: 130)
        .chartXSelection(value: Binding<Int?>(get: { focus.id }, set: { index in
            guard let index, let timeline, timeline.indices.contains(index),
                  index >= timeline.count - rows.count, let p = timeline[index] else { return }
            if month != p.month { month = p.month }
            if let n = Int(p.level), n != zone { zone = n }
        }))
    }

    private func axisMonth(_ value: String?) -> String {
        guard let value, let date = parseStamp(value + "-15") else { return value ?? "" }
        return date.formatted(.dateTime.month(.abbreviated).year())
    }

    var body: some View {
        let list = points
        VStack(alignment: .leading, spacing: 10) {
            if let focus = list.first(where: { $0.month == month }) ?? (month.isEmpty ? list.last : nil) {
                let layout = type.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6))
                                                      : AnyLayout(HStackLayout(spacing: 8))
                layout {
                    Readout(name: focus.day, value: focus.amount)
                    if focus.level != "—" {
                        HStack(spacing: 6) {
                            PaceGem(color: zoneInk(focus.level)).frame(width: 16, height: 16)
                            Text(focus.forming ? "Forming" : "Completed")
                            Text("P" + focus.level).fontWeight(.medium)
                        }.font(.footnote).foregroundStyle(zoneInk(focus.level)).fixedSize(horizontal: !type.isAccessibilitySize, vertical: true)
                    }
                }
                graph(list, focus: focus)
                HStack {
                    Text(axisMonth(list.first?.month))
                    if list.count > 1 {
                        Spacer()
                        Text(axisMonth(list.last?.month))
                    }
                }.font(.caption.monospacedDigit()).foregroundStyle(Paint.muted)
            } else if timeline == nil {
                WaitingLine("Matching monthly closes")
            } else {
                Caption("No matching close for the selected month.")
            }
        }
        .task(id: study.created) {
            // Join monthly observations and prepare their labels once per
            // report. No provider traversal or price formatting while dragging.
            guard timeline == nil || preparedFor != study.created else { return }
            timeline = nil
            let source = study.source
            let monthly = study.model["pace"]["rows"]
            let currency = study.currency
            let lookup = await Task.detached(priority: .userInitiated) {
                var matches: [String: Double] = [:]
                for day in source["history"].list {
                    if let date = day["time"].string, let price = day["close"].numeric, price > 0 {
                        matches[String(date.prefix(10))] = price
                    }
                }
                return monthly.list.enumerated().map { i, row -> Close? in
                    guard let day = row["date"].string, let month = row["month"].string,
                          let price = matches[String(day.prefix(10))] else { return nil }
                    let zone = MonthlyZone.history(row)
                    let forming = zone?.forming ?? false
                    let level = zone.map { String($0.level) } ?? "—"
                    return Close(id: i, month: month, day: StudyDate.session(day), value: price,
                                 amount: money(price, currency, detail: price < 1),
                                 level: level, forming: forming)
                }
            }.value
            if !Task.isCancelled { timeline = lookup; preparedFor = study.created }
        }
    }
}

struct PaceOutcomes: View {
    let summary: Datum
    let zone: Int
    @State private var expanded: String?
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private var outcomes: [Datum] { summary["outcomes"].list }

    private var statistics: some View {
        let durations = summary["durationRange"].list
        let median = summary["medianDuration"].numeric
        let last = median.map { number($0) + " mo" } ?? summary["completedVisits"].text
        let title = median == nil ? "Full stays" : "Median stay"
        return VStack(alignment: .leading, spacing: 6) {
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .top, spacing: 6) {
                    statistic("Visits", summary["visits"].text)
                    Spacer(minLength: 0)
                    statistic("Months in zone", summary["months"].text)
                    Spacer(minLength: 0)
                    statistic(title, last)
                }
                VStack(spacing: 0) {
                    ValueLine("Visits", summary["visits"].text)
                    ValueLine("Months in zone", summary["months"].text)
                    ValueLine(title, last)
                }
            }
            if durations.count == 2 {
                let range = durations[0].text == durations[1].text ? durations[0].text : durations[0].text + "–" + durations[1].text
                let count = summary["completedVisits"].text
                Caption(count + (count == "1" ? " complete stay · " : " complete stays · ") + range + (range == "1" ? " month" : " months"))
            }
        }
    }

    private func statistic(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(.caption.weight(.medium)).foregroundStyle(Paint.muted)
            Text(value).font(.body.weight(.medium).monospacedDigit()).foregroundStyle(Paint.ink)
        }.fixedSize().accessibilityElement(children: .combine)
    }

    // A single enormous return made every downside bar look flat. Compare
    // signed percentages directly and reflow when the values are wide.
    private func measure(_ value: Double?, label: String) -> some View {
        let tone: Color = value == nil ? Paint.muted : Paint.direction(value)
        return Text(pct(value)).font(.subheadline.weight(.medium)).monospacedDigit()
            .foregroundStyle(tone).fixedSize()
            .frame(maxWidth: .infinity, alignment: .trailing)
            .accessibilityLabel(label).accessibilityValue(pct(value))
    }

    private func samples(_ row: Datum, open: Bool) -> some View {
        let events = row["events"].list
        let horizon = row["months"].text
        let count = row["count"].numeric ?? Double(events.count)
        let label = number(count, digits: 0) + (count == 1 ? " sample" : " samples")
        return Button {
            withAnimation(reduceMotion ? nil : .smooth(duration: 0.18)) {
                expanded = open ? nil : horizon
            }
        } label: {
            VStack(alignment: .leading, spacing: 3) {
                Text(horizon + " months").font(.subheadline.weight(.medium))
                    .foregroundStyle(Paint.ink)
                HStack(spacing: 4) {
                    Text(label)
                    if !events.isEmpty {
                        Image(systemName: "chevron.down").font(.caption2.weight(.medium))
                            .rotationEffect(.degrees(open ? 180 : 0))
                    }
                }.font(.caption.weight(.medium))
                    .foregroundStyle(events.isEmpty ? Paint.muted : Paint.violet)
            }.monospacedDigit().multilineTextAlignment(.leading)
                .frame(minHeight: 44, alignment: .leading)
                .padding(.vertical, 4).contentShape(Rectangle())
        }
        .buttonStyle(.plain).disabled(events.isEmpty)
        .accessibilityLabel(horizon + " months, " + label)
        .accessibilityValue(events.isEmpty ? "" : (open ? "Expanded" : "Collapsed"))
        .accessibilityHint(events.isEmpty ? "" : (open ? "Hide visits" : "Show dated visits"))
        .accessibilityIdentifier("pace.samples." + horizon)
    }

    private func result(_ label: String, value: Double?) -> some View {
        let tone: Color = value == nil ? Paint.muted : Paint.direction(value)
        return ViewThatFits(in: .horizontal) {
            HStack(spacing: 10) {
                Text(label).foregroundStyle(Paint.muted).fixedSize()
                Spacer(minLength: 0)
                Text(pct(value)).foregroundStyle(tone).fixedSize()
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(label).foregroundStyle(Paint.muted)
                Text(pct(value)).foregroundStyle(tone)
                    .lineLimit(1).minimumScaleFactor(0.72)
            }.frame(maxWidth: .infinity, alignment: .leading)
        }.font(.subheadline).monospacedDigit().accessibilityElement(children: .combine)
    }

    private func visits(_ row: Datum) -> some View {
        let list = row["events"].list
        return VStack(alignment: .leading, spacing: 10) {
            ForEach(list.indices, id: \.self) { i in
                let event = list[i]
                if i > 0 { Divider() }
                VStack(alignment: .leading, spacing: 5) {
                    Text(StudyDate.session(event["startDate"].string) + " – " + StudyDate.session(event["endDate"].string))
                        .font(.footnote.weight(.medium)).foregroundStyle(Paint.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    result("Return", value: event["returnPct"].numeric)
                    result("Worst drop", value: event["downsidePct"].numeric)
                }.accessibilityElement(children: .combine)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(12)
        .background(Paint.soft, in: RoundedRectangle(cornerRadius: 14))
    }

    private func table(_ rows: [Datum]) -> some View {
        Grid(alignment: .trailing, horizontalSpacing: 12, verticalSpacing: 0) {
            GridRow {
                Text("Horizon").fixedSize().padding(.vertical, 8).gridColumnAlignment(.leading)
                Text("Median return").fixedSize()
                Text("Worst drop").fixedSize()
            }.font(.caption.weight(.medium)).foregroundStyle(Paint.muted)
            ForEach(rows.indices, id: \.self) { i in
                let row = rows[i]
                let isOpen = expanded == row["months"].text
                Divider().gridCellUnsizedAxes(.horizontal)
                GridRow {
                    samples(row, open: isOpen).fixedSize()
                    measure(row["medianReturn"].numeric, label: "Median return")
                    measure(row["worstDownside"].numeric, label: "Worst drop")
                }
                if isOpen { visits(row).padding(.bottom, 8).gridCellUnsizedAxes(.horizontal) }
            }
        }
    }

    private func stacked(_ rows: [Datum]) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            ForEach(rows.indices, id: \.self) { i in
                let row = rows[i]
                let isOpen = expanded == row["months"].text
                Divider()
                samples(row, open: isOpen)
                result("Median return", value: row["medianReturn"].numeric)
                result("Worst drop", value: row["worstDownside"].numeric)
                if isOpen { visits(row) }
            }
        }
    }

    @ViewBuilder private func comparison(_ rows: [Datum]) -> some View {
        if type.isAccessibilitySize { stacked(rows) }
        else {
            ViewThatFits(in: .horizontal) {
                table(rows)
                stacked(rows)
            }
        }
    }

    var body: some View {
        let rows = outcomes
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 7) {
                PaceGem(color: zoneInk(String(zone))).frame(width: 15, height: 15).accessibilityHidden(true)
                Text("P\(zone) history").font(.subheadline.weight(.medium)).foregroundStyle(Paint.ink)
            }.accessibilityAddTraits(.isHeader)
            statistics
            if rows.contains(where: { !$0["events"].list.isEmpty }) {
                comparison(rows)
                Caption("Tap a period for dated visits. Small samples can mislead. Past returns don’t predict future results.")
            } else {
                Text("No complete 6-, 12- or 24-month return samples for P\(zone).")
                    .font(.footnote).fixedSize(horizontal: false, vertical: true)
            }
            DisclosureGroup("How visits are counted") {
                VStack(alignment: .leading, spacing: 8) {
                    Caption("A visit is a run of consecutive month-end closes in one zone. Duration counts only visits with both a known start and end.")
                    Caption("Returns start at the first confirmed close. Each horizon skips overlapping visits and needs every month-end. The worst drop uses the lowest later daily price relative to that entry. Dividends and fees are excluded.")
                }.padding(.top, 6)
            }.font(.footnote.weight(.medium)).frame(minHeight: 44)
        }
        .padding(14).aurynSurface(cornerRadius: 22)
        .onChange(of: zone) { _, _ in expanded = nil }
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
    private func periodRow(_ item: Datum) -> some View {
        let title = item["key"].string == "forming" ? "Forming" : "Last completed"
        let color = zoneInk(item["level"].text)
        let code = item["code"].string ?? "—"
        return VStack(alignment: .leading, spacing: 2) {
            HStack(alignment: .firstTextBaseline, spacing: 3) {
                Text(title).font(.caption2).foregroundStyle(Paint.muted)
                Spacer(minLength: 0)
                Text(code == "Pending" ? "—" : code).font(.caption.weight(.medium)).foregroundStyle(color)
            }
            if let date = item["date"].string {
                Text(StudyDate.session(date)).font(.caption2).monospacedDigit().foregroundStyle(Paint.muted)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func tile(_ symbol: String, held: Bool) -> some View {
        let row = store.paceRows[symbol]?.1[held ? "signal" : "entrySignal"] ?? .empty
        let ink = zoneInk(row["view"]["rawLevel"].text)
        let periods = row["periods"].list
        return NavigationLink(value: Ticker(symbol: symbol, view: .pace)) {
            VStack(alignment: .leading, spacing: 7) {
                HStack(spacing: 5) {
                    Text(symbol).font(.subheadline.weight(.medium))
                    Spacer(minLength: 1)
                    if !row.missing {
                        PaceGem(color: ink).frame(width: 12, height: 12)
                        Text(row["view"]["code"].text).font(.subheadline.weight(.medium)).foregroundStyle(ink)
                    }
                }
                if row.missing {
                    Caption(failures.contains(symbol) ? "Unavailable" : "Checking…")
                } else {
                    ForEach(periods.indices, id: \.self) { i in periodRow(periods[i]) }
                    if row["action"].string != nil {
                        Text(store.scanGuidance(symbol, signal: row)).font(.footnote).foregroundStyle(Paint.ink)
                    }
                }
            }
            .multilineTextAlignment(.leading)
            .padding(11).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(ink.opacity(0.065), in: RoundedRectangle(cornerRadius: 15, style: .continuous))
            .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityIdentifier("pace." + symbol)
    }

    var body: some View {
        let list = eligible
        if (data.demo || data.marketEnabled) && data.access.features.technicals == true && !list.isEmpty {
            let visible = Array(list.prefix(limit))
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Label("Monthly Pace", systemImage: "diamond.inset.filled")
                        .font(.subheadline.weight(.medium)).foregroundStyle(Paint.violet)
                    Spacer()
                    if loading { ActivityMark() }
                    Button(limit == 0 ? "Show first \(min(list.count, 4))" : "Hide") {
                        limit = limit == 0 ? min(4, list.count) : 0
                    }.font(.footnote.weight(.medium)).frame(minHeight: 44)
                }
                if limit == 0 && !data.demo && data.access.limits.research >= 0 {
                    Caption("Scanning uses your monthly company allowance.")
                }
                if !visible.isEmpty {
                    let count = gridCount(visible.count)
                    let holdings = Set(data.workspace.positions.filter { $0.assetType != "cash" }.map(\.symbol))
                    LazyVGrid(columns:Array(repeating:GridItem(.flexible(minimum:0),spacing:9,alignment:.top),count:count),spacing:9) {
                        ForEach(visible, id: \.self) { symbol in tile(symbol, held: holdings.contains(symbol)) }
                    }
                    if !loading {
                        if !failures.isEmpty { Button("Retry unavailable readings") { attempt += 1 } }
                        if limit < list.count { Button("Check next \(min(4, list.count-limit))") { limit += 4 }.frame(minHeight: 44) }
                    }
                }
            }.padding(.horizontal, 12).padding(.vertical, 4)
                .aurynSurface(cornerRadius: 20)
                .onAppear {
                    guard !started, data.automaticReports else { return }
                    started = true
                    limit = min(featured ? 4 : 2, list.count)
                }
                .task(id: visible.joined(separator: ",") + "-\(attempt)") {
                    if visible.isEmpty { loading = false }
                    else { await read(visible) }
                }
        }
    }

    @MainActor private func read(_ names: [String]) async {
        loading = true
        let missing = await store.scanPace(names, sample: data.demo)
        if !Task.isCancelled { failures = missing; loading = false }
    }
}

// One scan per dated reading. The period picker, rail, and expanded bands all
// use the same result, including separate price intervals for a single stage.
private struct PaceBands: View {
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityDifferentiateWithoutColor) private var differentiate
    @Namespace private var periodSelection
    @Namespace private var zoneSelection
    @Environment(\.colorSchemeContrast) private var contrast
    let study: CompanyStudy
    private struct StepLabel {
        let full: String
        let compact: String
    }
    private struct Bands {
        let model: Datum
        var ranges: [Int: [String]]
        var steps: [Int: StepLabel]
        var boundaries = PaceBoundaries()
    }
    @State private var results: [String: Bands] = [:]
    @State private var picked = ""
    @State private var focus: Int?
    @State private var expanded = false

    private let names = MonthlyZone.names
    private let periods: [Datum]
    private let readings: [Datum]
    private let latest: Datum

    init(study: CompanyStudy) {
        self.study = study
        let options = study.atlas["edge"]["pacePeriods"].list.filter {
            $0["key"].string == "forming" || $0["key"].string == "confirmed"
        }
        let dated = options.filter { MonthlyZone.level($0) != nil && $0["date"].string != nil }
        let currentDate = study.atlas["decision"]["pace"]["date"].string
        periods = options
        readings = dated
        latest = dated.first { $0["date"].string == currentDate } ?? dated.first ?? .empty
    }
    private func level(_ row: Datum) -> Int? { MonthlyZone.level(row) }
    private var active: Datum {
        picked.isEmpty ? latest : (readings.first { $0["key"].string == picked } ?? latest)
    }
    private var period: String { active["key"].text }
    private var model: Datum { results[period]?.model ?? .empty }
    private var current: Int? { level(active) }
    private var selected: Int? { focus ?? current }
    private var loading: Bool { current != nil && results[period] == nil }

    private func price(_ n: Double) -> String {
        guard n > 0, n < 1 else { return money(n, study.currency) }
        let digits = min(10, max(2, Int(ceil(-log10(n))) + 3))
        return n.formatted(.currency(code: study.currency).precision(.fractionLength(2...digits)))
    }
    private func threshold(_ row: Datum, compact: Bool) -> String {
        guard let n = row["price"].numeric else { return "—" }
        let prefix = ["at-or-above": "≥", "at-or-below": "≤"][row["relation"].text] ?? ""
        if compact && n >= 100_000 {
            let divisor: Double = n >= 1_000_000 ? 1_000_000 : 1_000
            let suffix = divisor == 1_000 ? "K" : "M"
            let amount = (n / divisor).formatted(.currency(code: study.currency).precision(.fractionLength(0...1)))
            return prefix + amount + suffix
        }
        return prefix + price(n)
    }
    private func prepared(_ model: Datum) -> Bands {
        var bands = Bands(model: model, ranges: [:], steps: [:])
        for row in model["ladder"].list {
            guard let i = level(row), let amount = row["price"].numeric, bands.steps[i] == nil else { continue }
            let full = threshold(row, compact: false)
            let compact = amount >= 100_000 ? threshold(row, compact: true) : full
            bands.steps[i] = StepLabel(full: full, compact: compact)
        }
        let reference = model["reference"].numeric
        let activeLevel = current
        for row in model["ranges"].list {
            guard let i = level(row), let low = row["low"].numeric, let high = row["high"].numeric,
                  low >= 0, high >= low else { continue }
            if let reference, let activeLevel {
                bands.boundaries.include(level: i, low: low, high: high, reference: reference, current: activeLevel)
            }
            let label = price(low) + " – " + price(high)
            if bands.ranges[i]?.contains(label) != true { bands.ranges[i, default: []].append(label) }
        }
        return bands
    }
    private func ranges(_ i: Int) -> [String] {
        results[period]?.ranges[i] ?? []
    }
    @ViewBuilder private func cutoff(above: Bool, reference: Double) -> some View {
        let bounds = results[period]?.boundaries
        if let match = (above ? bounds?.higher : bounds?.lower) {
            let index = match.level
            let value = match.price
            let color = zoneInk(String(index))
            let title = (above ? "Higher · P" : "Lower · P") + String(index)
            let spoken = (above ? "Next higher price, P" : "Next lower price, P") + String(index)
            let delta = pct((value / reference - 1) * 100)
            Button { focus = index } label: {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 8) {
                        Text(title).foregroundStyle(color).fixedSize()
                        Spacer(minLength: 0)
                        Text(price(value)).foregroundStyle(Paint.ink).fixedSize()
                        Text(delta).foregroundStyle(Paint.muted).fixedSize().frame(minWidth: 65, alignment: .trailing)
                        Image(systemName: focus == index ? "checkmark" : "chevron.right")
                            .font(.caption).foregroundStyle(color).frame(width: 14)
                    }
                    VStack(alignment: .leading, spacing: 3) {
                        Text(title).foregroundStyle(color)
                        ReadingValue(value: price(value)).foregroundStyle(Paint.ink)
                        Text(delta).foregroundStyle(Paint.muted)
                    }
                }
                .font(.footnote.weight(.medium)).monospacedDigit()
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                .contentShape(Rectangle())
            }.buttonStyle(.plain)
                .accessibilityLabel(spoken)
                .accessibilityValue(price(value) + ", " + delta)
                .accessibilityAddTraits(focus == index ? .isSelected : [])
                .accessibilityHint("Show ranges for P\(index)")
        }
    }

    // Each level gets one row, even when the scan finds several ranges.
    // Keep currency amounts intact, moving them below the name if needed.
    @ViewBuilder private func bandRow(_ i: Int) -> some View {
        let matches = ranges(i)
        if !matches.isEmpty {
            let label = "P\(i) · " + names[i]
            let color = PacePalette.ink[i]
            let amounts = matches.joined(separator: "\n")
            Divider()
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(label).foregroundStyle(color).fixedSize()
                    Spacer(minLength: 0)
                    Text(amounts).monospacedDigit().multilineTextAlignment(.trailing).fixedSize()
                }
                VStack(alignment: .leading, spacing: 3) {
                    Text(label).foregroundStyle(color)
                    ForEach(matches.indices, id: \.self) { j in
                        ReadingValue(value: matches[j]).monospacedDigit()
                    }
                }
            }
            .font(.footnote.weight(.medium)).foregroundStyle(Paint.ink)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(label + (i == current ? ", reference zone" : ""))
            .accessibilityValue(matches.joined(separator: ", "))
        }
    }
    private func periodButton(_ row: Datum) -> some View {
        let key = row["key"].text
        let chosen = period == key
        let valid = level(row) != nil && row["date"].string != nil
        let title = key == "forming" ? "Forming" : "Last completed"
        let date = valid ? StudyDate.session(row["date"].string) : "No reading"
        let code = valid ? (row["code"].string ?? "P" + row["level"].text) : "—"
        let spoken: String = "\(title), \(code), \(date)"
        return Button {
            guard !chosen, valid else { return }
            focus = nil
            picked = key
        } label: {
            VStack(alignment: .leading, spacing: 3) {
                HStack(alignment: .firstTextBaseline, spacing: 3) {
                    if differentiate && chosen {
                        Image(systemName: "checkmark").font(.caption2.weight(.medium)).accessibilityHidden(true)
                    }
                    Text(title).fontWeight(chosen ? .medium : .regular)
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 1)
                    Text(code).fontWeight(.medium).foregroundStyle(zoneInk(row["level"].text)).fixedSize()
                }.font(.footnote)
                Text(date).font(.caption).monospacedDigit().foregroundStyle(Paint.muted)
            }
            .foregroundStyle(Paint.ink).minimumScaleFactor(0.85)
            .padding(.horizontal, 7).padding(.vertical, 4)
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .background {
                if chosen {
                    let plate = RoundedRectangle(cornerRadius: 11, style: .continuous)
                    plate.fill(Paint.violet.opacity(0.105))
                        .overlay(plate.strokeBorder(Paint.violet.opacity(contrast == .increased ? 1 : 0)))
                        .matchedGeometryEffect(id: "active", in: periodSelection)
                        .allowsHitTesting(false)
                }
            }.contentShape(Rectangle())
        }
        .buttonStyle(.plain).disabled(!valid)
        .accessibilityIdentifier("period." + key)
        .accessibilityLabel(Text(verbatim: spoken))
        .accessibilityAddTraits(chosen ? .isSelected : [])
    }

    private var picker: some View {
        let layout = type > .xLarge ? AnyLayout(VStackLayout(spacing: 3)) : AnyLayout(HStackLayout(spacing: 3))
        return layout {
            ForEach(periods.indices, id: \.self) { i in periodButton(periods[i]) }
        }
        .animation(reduceMotion ? nil : .smooth(duration: 0.17), value: period)
        .sensoryFeedback(.selection, trigger: picked)
    }

    private func stage(_ i: Int, row: StepLabel?) -> some View {
        let reference = current == i
        let chosen = selected == i
        let color = current == nil ? Paint.muted : PacePalette.ink[i]
        let size: CGFloat = reference ? 23 : (chosen ? 19 : 14)
        let value = row?.full ?? ""
        let shortValue = row?.compact ?? "—"
        let description = reference ? "P\(i), \(names[i]), reference zone" : "P\(i), \(names[i])"
        return Button {
            focus = i == focus ? nil : i
        } label: {
            VStack(spacing: 3) {
                HStack(spacing: 2) {
                    Rectangle().fill(i == 0 ? Color.clear : color.opacity(0.28)).frame(height: 1.5)
                    PaceGem(color: color, filled: reference).frame(width: size, height: size)
                    Rectangle().fill(i == 4 ? Color.clear : color.opacity(0.28)).frame(height: 1.5)
                }.frame(height: 24)
                Text("P\(i)").font(.footnote.weight(chosen ? .semibold : .medium)).foregroundStyle(color)
                if current != nil {
                    ViewThatFits(in: .horizontal) {
                        Text(shortValue).font(.caption.weight(chosen ? .medium : .regular)).fixedSize()
                        Text(shortValue).font(.caption2.weight(.medium)).fixedSize()
                        Text("Details").font(.caption2).fixedSize()
                    }.foregroundStyle(Paint.ink).monospacedDigit()
                }
            }
            .padding(.vertical, 4)
            .frame(maxWidth: .infinity, minHeight: 44)
            .background {
                if chosen {
                    RoundedRectangle(cornerRadius: 13, style: .continuous)
                        .fill(PacePalette.fill[i])
                        .matchedGeometryEffect(id: "zone", in: zoneSelection)
                        .allowsHitTesting(false)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(current == nil)
        .accessibilityLabel(Text(verbatim: description))
        .accessibilityValue(value)
        .accessibilityAddTraits(chosen ? .isSelected : [])
        .accessibilityIdentifier("pace.zone.\(i)")
    }

    // Readable prices and the same five controls at large accessibility sizes.
    private func stageLine(_ i: Int, row: StepLabel?) -> some View {
        let reference = current == i
        let chosen = selected == i
        let color = PacePalette.ink[i]
        let label = "P\(i), " + names[i] + (reference ? ", reference zone" : "")
        return Button {
            focus = i == focus ? nil : i
        } label: {
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    PaceGem(color: color, filled: reference).frame(width: 16, height: 16)
                    Text("P\(i) · " + names[i]).font(.subheadline.weight(.medium))
                        .foregroundStyle(color)
                    if chosen { Image(systemName: "checkmark").font(.caption).foregroundStyle(color) }
                }
                if let amount = row?.full {
                    ReadingValue(value: amount).font(.footnote).monospacedDigit()
                }
            }
            .padding(8).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .background(chosen ? PacePalette.fill[i] : .clear, in: RoundedRectangle(cornerRadius: 10))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain).multilineTextAlignment(.leading)
        .accessibilityLabel(Text(verbatim: label))
        .accessibilityValue(row?.full ?? "")
        .accessibilityAddTraits(chosen ? .isSelected : [])
        .accessibilityIdentifier("pace.zone.\(i)")
    }

    private var rail: some View {
        let steps = results[period]?.steps ?? [:]
        let stacked = type > .xLarge
        let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2))
                             : AnyLayout(HStackLayout(alignment: .top, spacing: 0))
        return layout {
            ForEach(0..<5, id: \.self) { index in
                let row = steps[index]
                if stacked { stageLine(index, row: row) }
                else { stage(index, row: row) }
            }
        }
        .animation(reduceMotion ? nil : .smooth(duration: 0.17), value: selected)
        .sensoryFeedback(.selection, trigger: focus)
    }

    private func bandSummary(_ i: Int) -> String {
        let matches = ranges(i)
        if matches.count == 1, let first = matches.first { return "≈ " + first }
        return matches.isEmpty ? "No band in scan" : "\(matches.count) price bands"
    }

    @ViewBuilder private func details(_ index: Int) -> some View {
        let matchesPlan = index == current && active["date"].string == study.atlas["decision"]["pace"]["date"].string
        let heading = matchesPlan ? "Price range" : "P\(index) · " + names[index]
        DisclosureGroup(isExpanded: $expanded) {
            VStack(alignment: .leading, spacing: 6) {
                if let reference = model["reference"].numeric {
                    let name = current.map { "Settled close · P\($0)" } ?? "Settled close"
                    ValueLine(name, price(reference))
                    if reference > 0 {
                        VStack(spacing: 0) {
                            cutoff(above: false, reference: reference)
                            cutoff(above: true, reference: reference)
                        }
                    }
                }
                ForEach(names.indices, id: \.self) { i in bandRow(i) }
                let missing = names.indices.filter { ranges($0).isEmpty }.map { "P\($0)" }
                if !missing.isEmpty {
                    Caption("No sampled range for " + missing.joined(separator: ", ") + ".")
                }
                Caption("The filled diamond marks the settled close. ≤ and ≥ show the nearest estimated boundary. New prices can shift or split these ranges. Business checks still apply.")
                if let policy = model["policy"].string { Caption("Model · " + policy) }
                if let reason = active["reason"].string { Caption(ResearchCopy.guidance(reason)) }
            }.frame(maxWidth: .infinity, alignment: .leading)
        } label: {
            let summary = bandSummary(index)
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 6) {
                    Text(heading).fontWeight(.medium).foregroundStyle(matchesPlan ? Paint.muted : PacePalette.ink[index]).fixedSize()
                    Spacer(minLength: 0)
                    Text(summary).monospacedDigit().fixedSize()
                }
                VStack(alignment: .leading, spacing: 4) {
                    Text(heading).fontWeight(.medium).foregroundStyle(matchesPlan ? Paint.muted : PacePalette.ink[index])
                    ReadingValue(value: summary).monospacedDigit()
                }
            }
            .font(.footnote).foregroundStyle(Paint.ink).frame(minHeight: 44)
            .accessibilityHint("Show the price ranges for all five zones")
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if let index = selected {
                picker
                if loading || !model.missing { rail }
                if loading {
                    WaitingLine("Calculating price bands").frame(minHeight: 44)
                } else if model.missing {
                    Caption("This reading has no matching price bands.")
                    if let reason = active["reason"].string { Caption(ResearchCopy.guidance(reason)) }
                } else {
                    details(index)
                }
                if study.atlas["decision"]["pace"]["level"].missing {
                    Caption("Historical reading only. Refresh settled prices for a current zone.")
                } else if let planDate = study.atlas["decision"]["pace"]["date"].string,
                          active["date"].string != planDate {
                    Caption("Comparing an earlier month. The plan above uses " + StudyDate.session(planDate) + ".")
                }
            } else {
                let reason = periods.compactMap { $0["reason"].string }.first
                Caption(ResearchCopy.guidance(reason ?? "More settled prices are needed to assign a zone."))
            }
        }
        .task(id: period) {
            let key = period
            guard let date = active["date"].string, results[key] == nil else { return }
            let result = try? await study.result(.bands(key))
            guard !Task.isCancelled else { return }
            let ladder = result?["ladder"].list ?? []
            if let result, result["date"].string == date, ladder.count == names.count,
               ladder.contains(where: { $0["current"].raw as? Bool == true && level($0) == current }) {
                results[key] = prepared(result)
            } else {
                results[key] = prepared(.empty)
            }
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
    private func check(_ record: Datum) -> some View {
        let ok = record["status"].text == "available"
        let canInspect = record["detail"].string?.isEmpty == false
        return Button { detail = CheckDetail(record: record) } label: {
            HStack(spacing: 8) {
                Image(systemName: ok ? "checkmark.circle.fill" : "info.circle")
                    .foregroundStyle(ok ? Paint.green : Paint.amber).accessibilityHidden(true)
                ValueLine(record["label"].text, human(record["status"].text))
                    .foregroundStyle(Paint.ink).frame(maxWidth: .infinity, alignment: .leading)
                if canInspect {
                    Image(systemName: "chevron.right").font(.caption2.weight(.medium))
                        .foregroundStyle(Paint.muted).accessibilityHidden(true)
                }
            }.frame(minHeight: 44).contentShape(Rectangle())
        }.buttonStyle(.plain).multilineTextAlignment(.leading).disabled(!canInspect)
    }

    var body: some View {
        let edge = study.atlas["edge"]
        let brief = edge["brief"]
        let records = brief["checks"].list.filter { $0["label"].string != nil }
        let available = records.filter { $0["status"].string == "available" }.count
        let changes = edge["decision"]["changeConditions"].list.compactMap { $0.string }
            .filter { !$0.isEmpty && $0 != edge["turningPoint"].string }
        let contribution = study.model["contribution"]
        let assumptions = brief["accumulation"]
        let meaning = contribution["meaning"].string
        let action = contribution["label"].string
        Group {
            if !records.isEmpty || !changes.isEmpty || meaning != nil || action != nil || ResearchCopy.hasContent(assumptions) {
                Surface(gap: 3) {
                    if !records.isEmpty {
                        DisclosureGroup {
                            VStack(spacing: 0) {
                                ForEach(records.indices, id: \.self) { i in
                                    if i > 0 { Divider() }
                                    check(records[i])
                                }
                            }
                        } label: {
                            ValueLine("Model checks", "\(available) of \(records.count) available")
                                .foregroundStyle(available == records.count ? Paint.ink : Paint.amber)
                                .frame(minHeight: 44)
                        }
                    }
                    if let meaning, !meaning.isEmpty {
                        DisclosureGroup("How contributions work") {
                            VStack(alignment: .leading, spacing: 4) {
                                if let action, !meaning.hasPrefix(action) {
                                    Text(ResearchCopy.guidance(action)).font(.subheadline.weight(.medium))
                                }
                                Caption(ResearchCopy.guidance(meaning))
                            }.frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 6)
                        }.font(.subheadline.weight(.medium)).frame(minHeight: 44)
                    } else if let action { Caption(ResearchCopy.guidance(action)) }
                    if !changes.isEmpty {
                        DisclosureGroup("Other changes to monitor") {
                            ForEach(changes.indices, id: \.self) { index in
                                Text(ResearchCopy.guidance(changes[index])).font(.footnote).padding(.vertical, 5)
                            }
                        }.font(.subheadline.weight(.medium)).frame(minHeight: 44)
                    }
                    Branch(title: "Model inputs & assumptions", value: assumptions)
                }
            }
        }.sheet(item: $detail) { item in
            NavigationStack {
                ContentPage {
                    Kicker(title: human(item.record["status"].text), color: Paint.violet)
                    Text(ResearchCopy.guidance(item.record["detail"].text)).font(.body)
                }.navigationTitle(item.record["label"].text).navigationBarTitleDisplayMode(.inline)
                    .toolbar { CloseButton() }
            }.presentationDetents([.medium, .large])
        }
    }
}
