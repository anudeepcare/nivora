import SwiftUI

// Shared by the account forms and device unlock screen.
struct ArrivalBackground: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.accessibilityReduceTransparency) private var opaque

    var body: some View {
        ZStack {
            Paint.canvas
            if contrast == .standard && !opaque {
                let dark = scheme == .dark
                let cool = Color(red: 0.22, green: 0.72, blue: 0.74)
                let lilac = Color(red: 0.46, green: 0.32, blue: 0.98)
                RadialGradient(colors: [cool.opacity(dark ? 0.15 : 0.075), .clear],
                               center: UnitPoint(x: 1, y: 0.13), startRadius: 0, endRadius: 345)
                RadialGradient(colors: [lilac.opacity(dark ? 0.18 : 0.085), .clear],
                               center: UnitPoint(x: 0, y: 0.26), startRadius: 0, endRadius: 380)
            }
        }.ignoresSafeArea().allowsHitTesting(false).accessibilityHidden(true)
    }
}

struct ArrivalAction: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: ButtonStyleConfiguration) -> some View {
        let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
        return configuration.label.font(.body.weight(.semibold))
            .foregroundStyle(.white).multilineTextAlignment(.center)
            .padding(.horizontal, 18).padding(.vertical, 10)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(Paint.action, in: shape)
            .overlay(shape.strokeBorder(.white.opacity(0.20), lineWidth: 1).allowsHitTesting(false))
            .contentShape(shape)
            .opacity(enabled ? (configuration.isPressed ? 0.86 : 1) : 0.84)
            .scaleEffect(configuration.isPressed && !reduced ? 0.987 : 1)
            .animation(reduced ? nil : .easeOut(duration: 0.11), value: configuration.isPressed)
    }
}

// Local illustrative prices only. Sample charts and the full research demo read
// the same source. Never substitute a live quotation for a missing example.
struct SampleMonth: Identifiable, Sendable {
    struct Close: Sendable {
        let day: String
        let price: Double
    }
    let id: String
    let company: String
    let points: [Close]
    let start: Close
    let finish: Close
    let bottom: Double
    let top: Double

    struct Annual: Sendable {
        let year: Int
        let value: Double
    }
    let revenue: [Annual]
    let income: [Annual]

    // Only the dated local examples are eligible. If two facts disagree for a
    // year, skip that year and do not invent a year-over-year comparison.
    private static func annual(_ report: Datum, key: String, through: String) -> [Annual] {
        var amounts = [Int: Set<Double>]()
        for fact in report["facts"].list {
            guard fact["scope"].string == "annual", fact["metric"].string == key,
                  fact["currency"].string == "USD", fact["unit"].string == "USD",
                  let period = fact["end"].string, let filed = fact["filed"].string,
                  period <= filed, filed <= through,
                  let year = Int(period.prefix(4)), let value = fact["value"].numeric else { continue }
            amounts[year, default: []].insert(value)
        }
        return amounts.keys.sorted().compactMap { year -> Annual? in
            guard let values = amounts[year], values.count == 1, let value = values.first else { return nil }
            return Annual(year: year, value: value)
        }
    }

    init?(_ symbol: String, source: Datum) {
        let report = source[symbol]
        let history = report["history"].list
        guard report["demo"].raw as? Bool == true, report["company"]["symbol"].string == symbol,
              let name = report["company"]["name"].string,
              let end = history.last?["time"].string, let date = parseStamp(end) else { return nil }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0) ?? calendar.timeZone
        guard let cutoff = calendar.date(byAdding: .month, value: -1, to: date) else { return nil }
        var reversed: [Close] = []
        for row in history.reversed() {
            guard let day = row["time"].string, let stamp = parseStamp(day),
                  let price = row["close"].numeric, price > 0 else { continue }
            if stamp < cutoff { break }
            guard reversed.last.map({ day < $0.day }) ?? true else { continue }
            reversed.append(Close(day: day, price: price))
        }
        guard reversed.count >= 2, let first = reversed.last, let last = reversed.first else { return nil }
        id = symbol
        company = name
        points = Array(reversed.reversed())
        start = first
        finish = last
        revenue = Self.annual(report, key: "revenue", through: last.day)
        income = Self.annual(report, key: "netIncome", through: last.day)
        top = reversed.map(\.price).max() ?? last.price
        bottom = reversed.map(\.price).min() ?? first.price
    }

    static let catalog: [SampleMonth] = {
        let source = Datum.examples
        return ["NVDA","AAPL","MSFT","APP","IREN","ASTS"].compactMap { SampleMonth($0, source: source) }
    }()
}

private enum HomeMetric: String, CaseIterable {
    case price = "Price", revenue = "Revenue", profit = "Profit"
    var id: String {
        switch self {
        case .price: return "home.price"
        case .revenue: return "home.revenue"
        case .profit: return "home.profit"
        }
    }
}

struct FrontDoor: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.colorSchemeContrast) private var contrast
    @ScaledMetric(relativeTo: .largeTitle) private var titleSize: CGFloat = 36
    let begin: (Bool) -> Void
    @State private var page: Module?
    @State private var showingSamples = false
    @State private var chartSelection: String?
    @State private var openWorkspace = false

    @State private var guide = false
    @State private var nextGuide: Module?
    @State private var samplesRequested = false
    @State private var lens = 0
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        GeometryReader { proxy in
            let wide = proxy.size.width >= 750 && type <= .xLarge
            let short = proxy.size.height < 700
            ScrollView {
                VStack(alignment: .leading, spacing: short ? 12 : 22) {
                    masthead
                    if wide {
                        HStack(spacing: 42) {
                            VStack(alignment: .leading, spacing: 28) {
                                introduction
                                actions
                            }.frame(maxWidth: .infinity)
                            showcase(height: 200).frame(maxWidth: .infinity)
                        }.padding(.top, 44)
                    } else {
                        introduction
                        showcase(height: short ? 100 : min(184, proxy.size.height * 0.21))
                        actions
                    }
                }
                .padding(.horizontal, proxy.size.width < 360 ? 16 : 22)
                .padding(.top, 8).padding(.bottom, 24)
                .frame(maxWidth: wide ? 1050 : 510)
                .frame(maxWidth: .infinity)
            }.scrollBounceBehavior(.basedOnSize)
        }
        .background {
            ZStack {
                Paint.canvas
                if contrast == .standard {
                    RadialGradient(colors: [Color.teal.opacity(scheme == .dark ? 0.14 : 0.13), .clear],
                                   center: .topTrailing, startRadius: 0, endRadius: 410)
                    RadialGradient(colors: [Color.indigo.opacity(0.09), .clear],
                                   center: .bottomLeading, startRadius: 0, endRadius: 370)
                }
            }.ignoresSafeArea()
        }
        .sheet(isPresented: $guide, onDismiss: {
            if samplesRequested { samplesRequested = false; showingSamples = true }
            else if let selected = nextGuide { nextGuide = nil
                switch selected.path {
                case "local-pace": store.exploreExample("NVDA", lens: .pace)
                case "local-atlas": store.exploreExample("NVDA", lens: .atlas)
                default: page = selected
                } }
        }) { directory }
        .sheet(item: $page) { NativeDestination(module: $0) }
        .sheet(isPresented: $showingSamples, onDismiss: finishChartSelection) {
            SampleCharts(selection: $chartSelection, openWorkspace: $openWorkspace)
        }
    }

    private func finishChartSelection() {
        if let symbol = chartSelection {
            chartSelection = nil
            store.exploreExample(symbol)
        } else if openWorkspace {
            openWorkspace = false
            store.sample()
        }
    }

    private var masthead: some View {
        HStack {
            Brand().dynamicTypeSize(...DynamicTypeSize.xLarge)
            Spacer()
            Button { guide = true } label: {
                Image(systemName: "line.3.horizontal").font(.title3.weight(.medium))
                    .foregroundStyle(Paint.ink).frame(width: 46, height: 46)
                    .background(.regularMaterial, in: Circle())
            }.accessibilityLabel("Explore AURYN and get help").accessibilityIdentifier("home.more")
        }
    }

    private var introduction: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 0) {
                Text("Stock research,").foregroundStyle(Paint.ink)
                Text("at your pace.").foregroundStyle(Paint.green)
            }.font(.system(size: titleSize * 1.14, weight: .bold))
                .tracking(-1.35).fixedSize(horizontal: false, vertical: true)
                .accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
                .accessibilityLabel("Stock research, at your pace.").accessibilityIdentifier("home.purpose")
            Text("See what changed, what a stock’s price implies, and how it fits your portfolio.")
                .font(.body).lineSpacing(2).foregroundStyle(Paint.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var actions: some View {
        VStack(spacing: 4) {
            if store.configured {
                Button("Sign in") { begin(false) }.buttonStyle(ArrivalAction())
                    .accessibilityIdentifier("home.login")
                Button("Create account") { begin(true) }
                    .font(.body.weight(.semibold)).foregroundStyle(Paint.violet)
                    .frame(minHeight: 48).accessibilityIdentifier("home.signup")
                Button("Explore sample charts",systemImage:"chart.xyaxis.line") { showingSamples = true }.font(.subheadline.weight(.medium)).foregroundStyle(Paint.green).frame(minHeight:44)
            } else {
                Button("Open full demo") { store.sample() }.buttonStyle(ArrivalAction())
            }
        }
    }

    private var choices: [String] { ["Pace", "Atlas", "Portfolio"] }
    private func option(_ i: Int) -> some View {
        Button {
            withAnimation(reduced ? nil : .easeInOut(duration: 0.24)) { lens = i }
        } label: {
            Text(choices[i]).font(.subheadline.weight(.semibold))
                .foregroundStyle(lens == i ? Color.black : Color.white)
                .padding(.horizontal, 6).frame(maxWidth: .infinity, minHeight: 44)
                .background(lens == i ? Color.white : Color.clear, in: Capsule())
                .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityIdentifier("welcome.lens." + choices[i]).accessibilityAddTraits(lens == i ? .isSelected : [])
    }

    private func showcase(height: CGFloat) -> some View {
        let destination = [Module("Pace guide", "/pace"), Module("Decision Atlas", "/sample"),
                           Module("Portfolio check", "/portfolio-check")][lens]
        let titles = ["Set a monthly rhythm", "Read the price", "Spot your biggest risks"]
        let details = ["Compare a stock’s current price with your monthly investment plan.",
                       "Compare earnings and cash flow with the expectations built into a stock.",
                       "See which holdings carry the most weight and drive the day’s moves."]
        return VStack(alignment: .leading, spacing: 0) {
            Group {
                if type > .xLarge {
                    VStack(spacing: 2) { ForEach(0..<3, id: \.self) { option($0) } }
                } else {
                    HStack(spacing: 2) { ForEach(0..<3, id: \.self) { option($0) } }
                }
            }.padding(4).background(.white.opacity(0.10), in: RoundedRectangle(cornerRadius: 26))
                .padding(.horizontal, 13).padding(.top, 13)
            WelcomeOrbit(lens: lens).frame(height: height).id(lens).transition(.opacity)
            Button { page = destination } label: {
                VStack(alignment: .leading, spacing: 7) {
                    HStack {
                        Text(titles[lens]).font(.title3.bold())
                        Spacer(minLength: 4)
                        Image(systemName: "arrow.up.right").font(.body.bold())
                    }.foregroundStyle(.white)
                    Text(details[lens]).font(.subheadline).lineSpacing(2)
                        .foregroundStyle(Color(white: 0.91))
                }.multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 21).padding(.bottom, 22).contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityIdentifier("welcome.guide." + choices[lens]).accessibilityHint("Open guide")
        }
        .background(Color(red: 0.045, green: 0.075, blue: 0.16))
        .clipShape(RoundedRectangle(cornerRadius: 29, style: .continuous))
        .shadow(color: .black.opacity(0.13), radius: 14, y: 8)
    }

    private func link(_ title: String, _ path: String, _ icon: String) -> some View {
        Button { nextGuide = Module(title, path); guide = false } label: {
            Label(title, systemImage: icon).foregroundStyle(Paint.ink).frame(minHeight: 38)
        }
    }
    private var directory: some View {
        NavigationStack {
            List {
                Section("Explore") {
                    link("Pace guide", "/pace", "metronome")
                    link("Decision Atlas", "/sample", "map")
                    link("Portfolio check", "/portfolio-check", "chart.pie")
                        .accessibilityIdentifier("welcome.exposure")
                    Group {
                        Button("Sample charts") { samplesRequested = true; guide = false }
                            .accessibilityIdentifier("home.samples")
                        Button("Pace sample") { nextGuide = Module("Pace", "local-pace"); guide = false }
                            .accessibilityIdentifier("home.pace")
                        Button("Atlas sample") { nextGuide = Module("Atlas", "local-atlas"); guide = false }
                            .accessibilityIdentifier("home.atlas")
                    }
                }
                Section("About AURYN") {
                    link("How AURYN works", "/about", "info.circle")
                    link("Track record", "/track-record", "clock")
                    link("Plans", "/pricing", "square.stack")
                    link("Help", "/help", "questionmark.circle")
                }
                Section("Legal") {
                    link("Terms", "/terms", "doc.text")
                    link("Privacy", "/privacy", "lock")
                    link("Risk disclosure", "/risk", "shield")
                }
            }.navigationTitle("Explore AURYN").navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { guide = false } } }
        }.presentationDragIndicator(.visible)
    }
}

private struct WelcomeOrbit: View {
    let lens: Int
    var body: some View {
        Canvas { context, size in
            let w = size.width, h = size.height
            let center = CGPoint(x: w/2, y: h/2)
            let palette: [Color] = [.mint, Color(red: 0.71, green: 0.59, blue: 1), .orange]
            let light = palette[lens]
            let glow = GraphicsContext.Shading.radialGradient(Gradient(colors: [light.opacity(0.34), .clear]), center: center, startRadius: 0, endRadius: h * 0.51)
            context.fill(Path(CGRect(origin: .zero, size: size)), with: glow)
            for i in 0..<32 {
                let t = CGFloat(i)/31
                var path = Path()
                path.move(to: CGPoint(x: 0, y: h * (0.3 + t * 0.5)))
                let a = lens == 1 ? t : 1 - t
                path.addCurve(to: center, control1: CGPoint(x: w * 0.23, y: h * (1.18 - a)),
                              control2: CGPoint(x: w * 0.29, y: h * (t * 0.78 + 0.03)))
                path.addCurve(to: CGPoint(x: w, y: h * (0.16 + t * 0.5)),
                              control1: CGPoint(x: w * 0.69, y: h * (1.06 - t * 0.84)),
                              control2: CGPoint(x: w * 0.78, y: h * (a - 0.06)))
                context.stroke(path, with: .color(light.opacity(i % 8 == 0 ? 0.74 : 0.24)), lineWidth: 0.85)
            }
            let r = min(h * 0.32, w * 0.17)
            let points = [CGPoint(x: center.x, y: center.y-r), CGPoint(x: center.x+r, y: center.y),
                          CGPoint(x: center.x, y: center.y+r), CGPoint(x: center.x-r, y: center.y)]
            for i in 0..<4 {
                var face = Path()
                face.move(to: center); face.addLine(to: points[i]); face.addLine(to: points[(i+1)%4]); face.closeSubpath()
                context.fill(face, with: .color(light))
                context.fill(face, with: .color(i == 3 ? .white.opacity(0.57) : .black.opacity(Double(i)*0.17)))
            }
        }.accessibilityHidden(true)
    }
}

private struct SampleCharts: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Binding var selection: String?
    @Binding var openWorkspace: Bool
    @State private var selected = "NVDA"
    @State private var months: [SampleMonth] = []
    @State private var metric: HomeMetric = .price
    @State private var ready = false
    @Namespace private var underline

    var body: some View {
        NavigationStack {
            ScrollView {
                preview(height: 152)
                    .frame(maxWidth: 480).padding(18)
                    .frame(maxWidth: .infinity)
            }
            .background { ArrivalBackground() }
            .navigationTitle("Sample charts")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }.accessibilityIdentifier("home.samples.close")
                }
            }
        }
        .task {
            guard !ready else { return }
            let values = await Task.detached(priority: .userInitiated) { SampleMonth.catalog }.value
            guard !Task.isCancelled else { return }
            months = values
            if let first = values.first { selected = first.id }
            ready = true
        }
    }

    @ViewBuilder private func preview(height: CGFloat) -> some View {
        if let month = months.first(where: { $0.id == selected }) ?? months.first {
            VStack(alignment: .leading, spacing: 0) {
                stockMenu(month)
                metricPicker
                if metric == .price {
                    SampleTrace(month: month, height: height).id(month.id)
                } else {
                    SampleFundamentals(month: month, metric: metric, height: height)
                        .id(month.id + metric.rawValue)
                }
                Divider().padding(.top, 14)
                Button {
                    selection = month.id
                    dismiss()
                } label: {
                    HStack(spacing: 8) {
                        Text("Explore sample report").fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 2)
                        Image(systemName: "arrow.right").accessibilityHidden(true)
                    }
                    .font(.subheadline.weight(.medium)).multilineTextAlignment(.leading)
                    .foregroundStyle(Paint.violet)
                    .frame(minHeight: 48).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityHint("Open the full report for " + month.company + " in the demo.")
                .accessibilityIdentifier("home.demo")
            }
            .padding(.horizontal, 17).padding(.top, 11).padding(.bottom, 3)
            .aurynSurface(cornerRadius: 24)
        } else if ready {
            Button("Open sample workspace") { openWorkspace = true; dismiss() }.frame(minHeight: 44)
                .accessibilityIdentifier("home.demo")
        } else {
            WaitingLine("Preparing sample report").frame(maxWidth: .infinity, minHeight: height + 245)
        }
    }

    private var metricPicker: some View {
        let layout = type > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2))
                                              : AnyLayout(HStackLayout(spacing: 4))
        return layout {
            ForEach(HomeMetric.allCases, id: \.self) { item in
                let active = metric == item
                Button {
                    if !active { metric = item }
                } label: {
                    Text(item.rawValue).font(.subheadline.weight(.medium))
                        .foregroundStyle(active ? Paint.violet : Paint.muted)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .contentShape(Rectangle())
                        .overlay(alignment: .bottom) {
                            if active {
                                Capsule().fill(Paint.violet).frame(height: 2)
                                    .matchedGeometryEffect(id: "home.selected", in: underline)
                            }
                        }
                }.buttonStyle(.plain)
                    .accessibilityIdentifier(item.id)
                    .accessibilityAddTraits(active ? .isSelected : [])
            }
        }
        .animation(reduced ? nil : .easeOut(duration: 0.16), value: metric)
        .background(alignment: .bottom) { Divider() }
        .padding(.bottom, 14)
    }

    private func stockMenu(_ month: SampleMonth) -> some View {
        let layout = type > .large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2)) : AnyLayout(HStackLayout(spacing: 8))
        return layout {
            Menu {
                ForEach(months) { option in
                    Button {
                        if selected != option.id { selected = option.id }
                    } label: {
                        if selected == option.id { Label(option.company, systemImage: "checkmark") }
                        else { Text(option.company) }
                    }.accessibilityIdentifier("home.symbol." + option.id)
                }
            } label: {
                HStack(spacing: 9) {
                    CompanyMark(symbol: month.id, size: 30)
                    Text(month.company).font(.body.weight(.medium)).fixedSize(horizontal: false, vertical: true)
                    Image(systemName: "chevron.down").font(.caption.weight(.medium)).foregroundStyle(Paint.muted)
                }.foregroundStyle(Paint.ink).multilineTextAlignment(.leading)
                    .frame(minHeight: 44).contentShape(Rectangle())
            }.accessibilityLabel("Choose sample company").accessibilityValue(month.id)
                .accessibilityIdentifier("home.stock")
            if type <= .large { Spacer(minLength: 0) }
            Text("Sample data").font(.footnote).foregroundStyle(Paint.muted).fixedSize(horizontal: false, vertical: true)
        }
    }

}

struct EntryHelpLinks: View {
    @Binding var page: Module?
    var body: some View {
        Button("Help") { page = Module("Help", "/help") }
        Button("Terms") { page = Module("Terms", "/terms") }
        Button("Privacy") { page = Module("Privacy", "/privacy") }
        Button("Risk disclosure") { page = Module("Risk disclosure", "/risk") }
    }
}

private struct SampleReading: View {
    let amount: String
    let change: Double?
    let period: String

    private var summary: some View {
        HStack(spacing: 5) {
            if let change {
                Text(pct(change)).foregroundStyle(Paint.direction(change)).fontWeight(.medium)
            }
            Text(period).foregroundStyle(Paint.muted)
        }.font(.footnote).monospacedDigit().fixedSize(horizontal: false, vertical: true)
    }
    private var headline: some View {
        Text(amount).font(.title.weight(.medium)).tracking(-0.6).monospacedDigit()
            .foregroundStyle(Paint.ink).lineLimit(1).minimumScaleFactor(0.70)
    }
    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                headline.fixedSize()
                Spacer(minLength: 0)
                summary.fixedSize()
            }
            VStack(alignment: .leading, spacing: 4) { headline; summary }
        }
    }
}

private struct SampleFundamentals: View {
    let month: SampleMonth
    let metric: HomeMetric
    let height: CGFloat
    @State private var chosen: Int?
    @Environment(\.dynamicTypeSize) private var type
    private var title: String { metric == .revenue ? "annual revenue" : "annual net income" }
    private var figures: [SampleMonth.Annual] { metric == .revenue ? month.revenue : month.income }
    var body: some View {
        let rows = figures
        if let last = rows.indices.last {
            let index = min(chosen ?? last, last)
            let row = rows[index]
            let change = growth(rows, index)
            let period = chosen == nil && change != nil ? "YoY" : "FY " + String(row.year)
            VStack(alignment: .leading, spacing: 0) {
                SampleReading(amount: figure(row.value, "money"), change: change, period: period)
                bars(rows, selected: index).frame(height: height).padding(.top, 5)
                if type > .xLarge {
                    Text("Fiscal years \(String(rows[0].year))–\(String(rows[last].year))")
                        .font(.caption).foregroundStyle(Paint.muted)
                } else {
                    HStack(spacing: 0) {
                        ForEach(rows.indices, id: \.self) { i in
                            Text(String(rows[i].year)).font(.caption.monospacedDigit())
                                .lineLimit(1).minimumScaleFactor(0.72)
                                .foregroundStyle(i == index ? Paint.ink : Paint.muted)
                                .frame(maxWidth: .infinity)
                        }
                    }
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Sample " + title + " for " + month.company)
            .accessibilityValue(spoken(row, change))
            .accessibilityAdjustableAction { direction in
                switch direction {
                case .increment: chosen = index + 1 >= last ? nil : index + 1
                case .decrement: chosen = max(0, index - 1)
                @unknown default: break
                }
            }.accessibilityIdentifier("home.history")
        } else {
            Caption("No sample " + title + " for this company.")
                .frame(maxWidth: .infinity, minHeight: height + 52)
        }
    }

    private func growth(_ rows: [SampleMonth.Annual], _ index: Int) -> Double? {
        guard index > 0, rows[index - 1].year == rows[index].year - 1,
              rows[index - 1].value > 0 else { return nil }
        let value = (rows[index].value / rows[index - 1].value - 1) * 100
        return value.isFinite ? value : nil
    }

    private func spoken(_ row: SampleMonth.Annual, _ change: Double?) -> String {
        let label = "Fiscal year " + String(row.year) + ", " + money(row.value)
        if let change { return label + ", " + pct(change) + " year over year" }
        return label
    }

    private func bars(_ rows: [SampleMonth.Annual], selected: Int) -> some View {
        let low = min(0, rows.map(\.value).min() ?? 0)
        let high = max(0, rows.map(\.value).max() ?? 0)
        let span = max(high - low, 1)
        return GeometryReader { box in
            let h: CGFloat = max(0, box.size.height - 20)
            let zero: CGFloat = 10 + CGFloat(high / span) * h
            let width = box.size.width / CGFloat(max(rows.count, 1))
            ZStack(alignment: .topLeading) {
                Rectangle().fill(Paint.hairline).frame(height: 1).offset(y: zero)
                ForEach(rows.indices, id: \.self) { i in
                    let bar = CGFloat(abs(rows[i].value) / span) * h
                    let ink = rows[i].value < 0 ? Paint.loss : Paint.violet
                    RoundedRectangle(cornerRadius: 5, style: .continuous)
                        .fill(ink.opacity(selected == i ? 1 : 0.34))
                        .frame(width: min(38, width * 0.65), height: bar)
                        .position(x: (CGFloat(i) + 0.5) * width,
                                  y: zero + (rows[i].value < 0 ? bar / 2 : -bar / 2))
                }
            }
            .frame(width: box.size.width, height: box.size.height)
            .contentShape(Rectangle())
            .onTapGesture { location in
                let index = max(0, min(rows.count - 1, Int(location.x / max(1, width))))
                chosen = index == chosen || index == rows.count - 1 ? nil : index
            }
        }
    }
}

// Isolate every drag update from the home screen, company menu and session.
private struct SampleTrace: View {
    let month: SampleMonth
    let height: CGFloat
    @State private var cursor: Int?
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.colorSchemeContrast) private var contrast
    private var point: SampleMonth.Close { cursor.map { month.points[$0] } ?? month.finish }
    private var change: Double { point.price - month.start.price }
    private var move: String {
        let dollars = (change > 0 ? "+" : "") + money(change)
        let percentage = number(change / month.start.price * 100)
        return dollars + " (" + percentage + "%)"
    }
    private var when: String { cursor == nil ? "1 month" : stampText(point.day) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            SampleReading(amount: money(point.price), change: change / month.start.price * 100, period: when)
            plot.frame(height: height).padding(.top, 5)
            let dates = type.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2))
                                                 : AnyLayout(HStackLayout(spacing: 6))
            dates {
                Text(stampText(month.start.day))
                if !type.isAccessibilitySize { Spacer(minLength: 0) }
                Text(stampText(month.finish.day))
            }.font(.caption).foregroundStyle(Paint.muted)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Sample closing prices for " + month.company)
        .accessibilityValue(stampText(point.day) + ", " + money(point.price) + ", " + move + " since " + stampText(month.start.day))
        .accessibilityAdjustableAction { direction in
            let index = cursor ?? month.points.count - 1
            switch direction {
            case .increment: cursor = index + 1 >= month.points.count - 1 ? nil : index + 1
            case .decrement: cursor = max(0, index - 1)
            @unknown default: break
            }
        }
        .accessibilityIdentifier("home.history")
    }

    private func nearest(_ x: CGFloat, width: CGFloat) -> Int {
        let fraction = max(0, min(1, (x - 8) / max(1, width - 16)))
        return Int((fraction * CGFloat(month.points.count - 1)).rounded())
    }

    private var plot: some View {
        GeometryReader { box in
            Canvas { context, size in draw(in: &context, size: size) }
                .contentShape(Rectangle())
                .simultaneousGesture(DragGesture(minimumDistance: 6)
                    .onChanged { value in
                        guard abs(value.translation.width) > abs(value.translation.height) else { return }
                        cursor = nearest(value.location.x, width: box.size.width)
                    }
                    .onEnded { _ in cursor = nil })
                .onTapGesture { position in
                    let index = nearest(position.x, width: box.size.width)
                    cursor = cursor == index || index == month.points.count - 1 ? nil : index
                }
        }
    }

    private func draw(in ctx: inout GraphicsContext, size: CGSize) {
        let inset: CGFloat = 8
        let span = max(1, size.width - 2 * inset)
        let range = month.top - month.bottom
        let last = month.points.count - 1
        let active = cursor ?? last
        func coordinate(_ i: Int) -> CGPoint {
            let x = inset + span * CGFloat(i) / CGFloat(last)
            let ratio = range > 0 ? (month.top - month.points[i].price) / range : 0.5
            return CGPoint(x: x, y: 14 + CGFloat(ratio) * max(0, size.height - 38))
        }
        let origin = coordinate(0)
        let end = coordinate(last)
        let point = coordinate(active)
        let lineStart = Paint.adaptive(0x6247D9, 0xBBA7FF)
        let lineEnd = Paint.adaptive(0x007975, 0x52E3C7)
        var line = Path()
        line.move(to: origin)
        for i in 1...last { line.addLine(to: coordinate(i)) }
        var area = line
        area.addLine(to: CGPoint(x: end.x, y: size.height))
        area.addLine(to: CGPoint(x: origin.x, y: size.height))
        area.closeSubpath()
        if contrast == .standard {
            let wash = Gradient(colors: [lineStart.opacity(0.16), lineStart.opacity(0)])
            ctx.fill(area, with: .linearGradient(wash, startPoint: .zero, endPoint: CGPoint(x: 0, y: size.height)))
        }
        var guide = Path()
        guide.move(to: origin)
        guide.addLine(to: CGPoint(x: end.x, y: origin.y))
        ctx.stroke(guide, with: .color(Paint.muted.opacity(0.4)), style: StrokeStyle(lineWidth: 1, dash: [3, 5]))
        let gradient = Gradient(colors: [lineStart, lineEnd])
        let shade = GraphicsContext.Shading.linearGradient(gradient, startPoint: origin, endPoint: CGPoint(x: end.x, y: 0))
        ctx.stroke(line, with: shade, style: StrokeStyle(lineWidth: 2.6, lineCap: .round, lineJoin: .round))
        if cursor != nil {
            var rule = Path()
            rule.move(to: CGPoint(x: point.x, y: 0))
            rule.addLine(to: CGPoint(x: point.x, y: size.height))
            ctx.stroke(rule, with: .color(Paint.muted.opacity(0.50)), lineWidth: 1)
        }
        let ink = cursor == nil ? lineEnd : lineStart
        func dot(_ radius: CGFloat) -> Path {
            Path(ellipseIn: CGRect(x: point.x - radius, y: point.y - radius, width: radius * 2, height: radius * 2))
        }
        ctx.fill(dot(9), with: .color(ink.opacity(0.15)))
        ctx.fill(dot(4.5), with: .color(ink))
    }
}

// The same three stones form the company chart, the Pace staircase and an allocation ring.
// All coordinates are in a fixed drawing space and scale with the window.
struct Illustration: View {
    let phase: Int
    private let violet = Color(red: 0.42, green: 0.27, blue: 0.98)
    private let teal = Color(red: 0.02, green: 0.68, blue: 0.62)
    private let amber = Color(red: 0.99, green: 0.55, blue: 0.08)
    private let midnight = Color(red: 0.07, green: 0.06, blue: 0.22)

    var body: some View {
        Canvas { context, size in
            let scale = min(size.width / 360, size.height / 222)
            context.translateBy(x: (size.width - scale * 360) * 0.5, y: (size.height - scale * 222) * 0.5)
            context.scaleBy(x: scale, y: scale)
            let accents = [violet, teal, amber]
            let lights = [Paint.lilac, Paint.mint, Paint.gold]
            ornament(in: &context)
            for tier in (0...2).reversed() {
                let shade = (phase + tier) % 3
                plate(tier, accents[shade], lights[shade], in: &context)
            }
            switch phase {
            case 1: steps(in: &context)
            case 2: allocation(in: &context)
            default: trend(in: &context)
            }
        }
        .aspectRatio(CGFloat(360) / 222, contentMode: .fit)
        .id(phase).transition(.opacity)
        .accessibilityHidden(true).allowsHitTesting(false)
    }

    private func point(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: y) }
    private func face(_ points: CGPoint...) -> Path {
        var p = Path()
        p.addLines(points)
        p.closeSubpath()
        return p
    }
    private func diamond(_ x: CGFloat, _ y: CGFloat, _ radius: CGFloat) -> Path {
        face(point(x, y-radius), point(x+radius, y), point(x, y+radius), point(x-radius, y))
    }
    private func ornament(in ctx: inout GraphicsContext) {
        let rail = face(point(14, 108), point(180, 39), point(346, 108), point(180, 177))
        ctx.stroke(rail, with: .color(Paint.onInk.opacity(0.38)), style: StrokeStyle(lineWidth: 0.9, dash: [2, 5]))
        for (x, y, light) in [(44.0, 45.0, Paint.mint), (303.0, 164.0, Paint.lilac), (73.0, 178.0, Paint.gold)] {
            let shape = diamond(CGFloat(x), CGFloat(y), 4)
            ctx.fill(shape, with: .color(light))
            ctx.stroke(diamond(CGFloat(x), CGFloat(y), 8), with: .color(light.opacity(0.35)), lineWidth: 0.8)
        }
    }
    private func plate(_ tier: Int, _ ink: Color, _ light: Color, in ctx: inout GraphicsContext) {
        let y = CGFloat(74 + tier * 40)
        let top = point(180, y - 51), near = point(180, y + 51)
        let left = point(48, y), right = point(312, y)
        let depth: CGFloat = 9
        let slab = face(top, right, near, left)
        let bottom = point(180, near.y + depth)
        let leftSide = face(left, near, bottom, point(48, y + depth))
        let rightSide = face(right, near, bottom, point(312, y + depth))
        ctx.fill(leftSide, with: .linearGradient(Gradient(colors: [light, ink]), startPoint: left, endPoint: near))
        ctx.fill(rightSide, with: .linearGradient(Gradient(colors: [ink, light]), startPoint: near, endPoint: right))
        ctx.fill(rightSide, with: .color(midnight.opacity(0.30)))
        ctx.fill(slab, with: .linearGradient(Gradient(colors: [light, ink]), startPoint: left, endPoint: right))
        ctx.fill(face(left, near, right), with: .color(.white.opacity(0.15)))
        ctx.fill(face(top, right, point(180, y)), with: .color(.white.opacity(0.10)))

        var grid = Path()
        func project(_ u: CGFloat, _ v: CGFloat) -> CGPoint {
            point(180 + 132 * (u - v), y + 51 * (u + v - 1))
        }
        for column in 1...9 {
            let t = CGFloat(column) / 10
            grid.move(to: project(t, 0))
            grid.addLine(to: project(t, 1))
            grid.move(to: project(0, t))
            grid.addLine(to: project(1, t))
        }
        ctx.stroke(grid, with: .color(midnight.opacity(0.18)), lineWidth: 0.7)
        if tier > 0 {
            let cast = face(point(70, y-8), point(180, y-50), point(290, y-8), point(180, y+27))
            ctx.fill(cast, with: .color(midnight.opacity(0.26)))
            var trace = Path()
            trace.move(to: project(0.34, 0.92))
            trace.addLine(to: project(0.7, 0.92))
            trace.move(to: project(0.77, 0.92))
            trace.addLine(to: project(0.87, 0.92))
            trace.move(to: project(0.92, 0.2))
            trace.addLine(to: project(0.92, 0.65))
            ctx.stroke(trace, with: .color(.white.opacity(0.85)), style: StrokeStyle(lineWidth: 2, lineCap: .round))
        }
        ctx.stroke(slab, with: .color(.white.opacity(0.85)), style: StrokeStyle(lineWidth: 1.4, lineJoin: .round))
    }

    private func trend(in ctx: inout GraphicsContext) {
        let points = [point(91, 81), point(126, 71), point(149, 75), point(179, 45),
                      point(205, 53), point(230, 29), point(268, 12)]
        var line = Path()
        line.addLines(points)
        var fill = line
        fill.addLine(to: point(268, 79))
        fill.addLine(to: point(180, 113))
        fill.closeSubpath()
        ctx.fill(fill, with: .linearGradient(Gradient(colors: [violet, violet.opacity(0.12)]),
                                            startPoint: point(190, 12), endPoint: point(190, 112)))
        let pen = StrokeStyle(lineWidth: 4.3, lineCap: .round, lineJoin: .round)
        ctx.stroke(line.offsetBy(dx: 0, dy: 2.5), with: .color(midnight.opacity(0.28)), style: pen)
        ctx.stroke(line, with: .color(.white), style: pen)
        ctx.fill(diamond(179, 45, 6), with: .color(violet))
        ctx.stroke(diamond(179, 45, 6), with: .color(.white), lineWidth: 1.6)
        ctx.fill(diamond(268, 12, 12), with: .color(Paint.gold.opacity(0.24)))
        ctx.fill(diamond(268, 12, 8), with: .color(Paint.gold))
        ctx.stroke(diamond(268, 12, 8), with: .color(.white), lineWidth: 1.8)
    }

    private func steps(in ctx: inout GraphicsContext) {
        let tones = [Paint.lilac, Color.white, Paint.mint, Paint.gold, violet]
        for i in 0..<5 {
            let x = CGFloat(112 + i * 34), y = CGFloat(85 - i * 4)
            let top = y - CGFloat(9 + i * 10)
            let color = tones[i]
            let cap = face(point(x-13, top), point(x, top-6), point(x+13, top), point(x, top+6))
            let a = face(point(x-13, top), point(x, top+6), point(x, y+6), point(x-13, y))
            let b = face(point(x+13, top), point(x, top+6), point(x, y+6), point(x+13, y))
            ctx.fill(a, with: .color(color))
            ctx.fill(b, with: .color(color))
            ctx.fill(b, with: .color(midnight.opacity(0.35)))
            ctx.fill(cap, with: .color(color))
            ctx.fill(cap, with: .color(.white.opacity(0.32)))
            ctx.stroke(cap, with: .color(.white.opacity(0.75)), lineWidth: 1)
        }
    }
    private func allocation(in ctx: inout GraphicsContext) {
        let parts: [(Double, Double, Color)] = [(-90, 74, violet), (80, 179, teal), (185, 264, .white)]
        for (start, end, ink) in parts {
            var arc = Path()
            arc.addArc(center: .zero, radius: 55, startAngle: .degrees(start), endAngle: .degrees(end), clockwise: false)
            let band = arc.strokedPath(StrokeStyle(lineWidth: 31))
                .applying(CGAffineTransform(a: 1, b: 0, c: 0, d: 0.48, tx: 180, ty: 53))
            for drop in (1...15).reversed() {
                ctx.fill(band.offsetBy(dx: 0, dy: CGFloat(drop)), with: .color(ink))
            }
            ctx.fill(band, with: .color(ink))
            ctx.fill(band, with: .color(.white.opacity(0.25)))
            ctx.stroke(band, with: .color(.white.opacity(0.85)), lineWidth: 1)
        }
    }
}

struct AuroraPanel<Content: View>: View {
    var tint: Color = Paint.green
    @ViewBuilder let content: () -> Content
    var body: some View {
        VStack(alignment: .leading, spacing: 11) { content() }
            .frame(maxWidth: .infinity, alignment: .leading).padding(16)
            .background(LinearGradient(colors: [tint.opacity(0.068), .clear, Paint.violet.opacity(0.04)],
                                       startPoint: .topLeading, endPoint: .bottomTrailing),
                        in: RoundedRectangle(cornerRadius: 22, style: .continuous))
            .aurynSurface(cornerRadius: 22)
    }
}

struct Readout: View {
    let name: String
    let value: String
    var color: Color = Paint.ink
    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(name).font(.footnote).foregroundStyle(Paint.muted)
                .fixedSize(horizontal: false, vertical: true)
            ReadingValue(value: value).font(.system(.headline, design: .rounded, weight: .medium))
                .monospacedDigit().foregroundStyle(color)
        }.frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
    }
}
