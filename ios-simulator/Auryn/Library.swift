import SwiftUI

struct NativeDestination: View {
    @EnvironmentObject private var store: Store
    let module: Module
    var body: some View {
        Group {
            NavigationStack {
                content.navigationTitle(module.title).navigationBarTitleDisplayMode(.inline)
                    .toolbar { CloseButton() }
                    .navigationDestination(for: Ticker.self) { item in
                        if let data = store.snapshot { ResearchDetail(data: data, symbol: item.symbol, lens: item.view ?? Lens.landing(data, item.symbol)) }
                    }
            }.interactiveDismissDisabled(store.writing)
        }
    }
    @ViewBuilder private var content: some View {
        if let data = store.snapshot {
            let route = module.path.components(separatedBy: "|")
            if route.count == 3 && route[0] == "study" && validTicker(route[1]) {
                let lens = Lens(route: route[2])
                if lens.allowed(data, route[1]) {
                    ResearchDetail(data: data, symbol: route[1], lens: lens)
                } else { unavailable }
            } else {
                switch module.path {
                case "/overview": DeskBody(data: data, tab: .today)
                case "/research": DeskBody(data: data, tab: .research)
                case "/watchlist": DeskBody(data: data, tab: .watchlist)
                case "/settings": AccountPage()
                case "/portfolio":
                    if !data.access.features.portfolio { unavailable }
                    else if module.action == "imports" && !data.demo { ContentPage { ImportPanel(owner: data.access.owner) } }
                    else if module.action == "Performance" && (data.demo || data.marketEnabled) { HoldingsPerformance(data: data) }
                    else if module.action == "Performance" || module.action == "imports" { unavailable }
                    else { DeskBody(data: data, tab: .portfolio, mode: module.action == "Allocation" ? .allocation : .market) }
                default: ContentPage { AnyView(tool(data)) }
                }
            }
        } else { ContentPage { Information(path: module.path, access: nil) } }
    }
    private var unavailable: some View {
        ContentUnavailableView("Access required", systemImage: "lock", description: Text("Check the features in Account → Plans and access."))
    }
    @ViewBuilder private func tool(_ data: Snapshot) -> some View {
        switch module.path {
        case "/options":
            if data.demo { ExampleScreen(data: data) }
            else if data.marketEnabled && data.access.features.overview == true {
                MarketDestination(data: data, action: module.action)
            } else { unavailable }
        case "/discover":
            if data.marketEnabled {
                TitleBar(name: "Market radar")
                let moving = data.symbols.filter { store.quotes[$0]?.change != nil }.sorted {
                    abs(store.quotes[$0]?.change ?? 0) > abs(store.quotes[$1]?.change ?? 0)
                }
                if !moving.isEmpty {
                    Kicker(title: "Largest moves in your list")
                    QuoteShelf(symbols: Array(moving.prefix(2)))
                }
                RadarSummary(access:data.access)
                SectorBoard()
                RadarEvidence(access:data.access)
                SectionTitle("Explore markets")
                ToolStrip(tools: Module.availableMarkets(data))
            } else if data.demo { ExampleScreen(data: data) } else { unavailable }
        case "/compare":
            if data.demo || (data.marketEnabled && data.access.features.overview == true) { PeerDesk(data: data) }
            else { unavailable }
        case "/research-lab": ScenarioDesk()
        case "/monthly-plan":
            if data.access.features.portfolio { PlanDesk(data: data) } else { unavailable }
        case "/alerts":
            if !data.demo { AlertDesk() } else { unavailable }
        case "/owner":
            if data.access.owner && !data.demo { OwnerDirectory() } else { unavailable }
        case "/permissions":
            if data.access.owner && !data.demo { FeatureAccess() } else { unavailable }
        case "/inbox":
            if data.access.owner && !data.demo { SupportInbox() } else { unavailable }
        case "/validation":
            if data.access.owner && !data.demo { ValidationLog() } else { unavailable }
        case "/audit":
            if data.access.owner && !data.demo {
                SourceLane(title: "Owner handbook", path: "owner/handbook")
                SectionTitle("Access and activity")
                TrialCenter()
            } else { unavailable }
        case "/trading":
            if !data.demo && data.access.capabilities?.paperTrading == true {
                Practice()
            } else { unavailable }
        default: Information(path: module.path, access: data.demo ? nil : data.access)
        }
    }
}

private struct MarketDestination: View {
    let data: Snapshot
    let action: String
    private var tool: MarketTool? {
        ["stocks": MarketTool.stock, "etfs": .fund, "earnings": .calendar, "insiders": .insider,
         "trackers": .tracker, "summary": .summary, "mood": .mood][action]
    }
    var body: some View {
        let f = data.access.features
        if let tool, tool.available(f) {
            MarketView(tool: tool, access: data.access)
        } else if action == "indexes" && f.advanced == true { ResourceView(path: "alternative-indexes") }
        else if action == "options" && f.options == true { ResourceView(path: "options-overview") }
        else { Caption("This view isn’t included in your current account.") }
    }
}

struct ExampleScreen: View {
    @EnvironmentObject private var store: Store
    let data: Snapshot
    @State private var minPrice = 0.0
    @State private var winners = false
    var body: some View {
        let symbols = data.symbols.filter {
            (store.quotes[$0]?.price ?? -1) >= minPrice && (!winners || (store.quotes[$0]?.change ?? 0) > 0)
        }
        AuroraPanel {
            ValueLine("Minimum price", money(minPrice))
            Slider(value: $minPrice, in: 0...500, step: 5).accessibilityLabel("Minimum price")
            Toggle("Gainers only", isOn: $winners)
        }
        Caption("\(symbols.count) of \(data.symbols.count) sample companies · Fictional prices")
        ForEach(symbols, id: \.self) { symbol in
            CompanyLine(symbol: symbol, row: store.quotes[symbol])
            Divider()
        }
    }
}

private struct Information: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    let path: String
    let access: Access?
    @State private var study: CompanyStudy?
    @State private var issue: String?
    var body: some View {
        let doc = Datum.guide["documents"][String(path.dropFirst())]
        if !doc.missing {
            Text(doc["title"].text).font(.title2.bold())
            Text(doc["intro"].text).foregroundStyle(.secondary)
            let sections = doc["sections"].list
            ForEach(sections.indices, id: \.self) { index in
                DisclosureGroup {
                    Text(sections[index]["text"].text).textSelection(.enabled).lineSpacing(4).padding(.vertical, 10)
                } label: { Text(sections[index]["title"].text).font(.headline).frame(minHeight: 44) }
                Divider()
            }
        } else { other }
    }
    @ViewBuilder private var other: some View {
        switch path {
        case "/sample":
            Caption("APP · Fictional example · No account changes")
            if let study { DecisionHero(study: study); DecisionBody(study: study) }
            else if let issue { Caption(issue) }
            else {
                ProgressView("Preparing example").task {
                    do {
                        let source = Datum.examples["APP"]
                        let out = try await Calculations.shared.call(Datum(["r":source.raw,"owns":true]))
                        study = CompanyStudy(source: source, model: out)
                    } catch { issue = failureText(error) }
                }
            }
            if store.snapshot == nil { Button("Try the full sample") { store.sample(); dismiss() }.buttonStyle(SolidAction()) }
        case "/plans", "/pricing":
            if access == nil || path == "/pricing" { PublicPlans() }
            if let access {
                AuroraPanel {
                    Text(access.plan.capitalized).font(.title.bold())
                    Caption(human(access.source))
                    if let date = access.grantUntil { ValueLine("Access until", stampText(date)) }
                    ValueLine("Research", access.limits.research < 0 ? "Unlimited" : "\(access.researchUsed) / \(access.limits.research)")
                    ValueLine("Watchlist limit", access.limits.watchlist < 0 ? "Unlimited" : "\(access.limits.watchlist)")
                }
                SourceLane(title:"Subscription details",path:"billing")
                SectionTitle("Included in this account")
                ForEach(Lens.allCases, id: \.self) { lens in
                    if let data = store.snapshot, lens.allowed(data, "APP") { Label(lens.rawValue, systemImage: "checkmark.circle").foregroundStyle(Paint.green) }
                }
                if access.features.portfolio { Label("Portfolio", systemImage: "checkmark.circle").foregroundStyle(Paint.green) }
            }
            Caption("Features depend on your plan and any trial granted by an owner. A trial expires automatically.")
        case "/changelog":
            let list = Datum.guide["releases"].list
            ForEach(list.indices, id: \.self) { i in
                Caption(list[i]["date"].text + " · " + list[i]["version"].text)
                Branch(title: list[i]["title"].text, value: list[i]["groups"])
            }
        case "/contact":
            SectionTitle("Contact AURYN")
            if store.snapshot?.demo != true { ContactForm() }
            Text("support@auryninvest.com").textSelection(.enabled).font(.headline)
            Button("Copy email address", systemImage: "doc.on.doc") { UIPasteboard.general.string = "support@auryninvest.com" }
            Caption("Include your app version and the steps that led to the issue. Leave out passwords, codes and account balances.")
        case "/about", "/pace":
            ResearchGuide(showPace: path == "/pace")
        case "/track-record":
            AuroraPanel(tint: Paint.violet) {
                Kicker(title: "Before the outcome", color: Paint.violet)
                Text("A dated record of Pace readings").font(.title2.bold())
                Caption("Each receipt captures the policy, completed month and price at publication. The record does not establish that Pace beats fixed monthly contributions.")
            }
            PublishedPace(sample: store.snapshot?.demo == true)
            SectionTitle("What a fair comparison needs")
            Caption("Use the same budget and include uninvested cash, fees, corporate actions and delisted companies. Apply each policy only to later periods, then compare drawdowns, losing periods and the uncertainty in the results.")
            ModuleRow("Methodology", "/methodology")
            ModuleRow("Risk disclosure", "/risk")
        case "/portfolio-check":
            PortfolioCheck()
        default:
            Illustration(phase: 0).frame(maxWidth: 380).frame(maxWidth: .infinity)
            Text("Know what you own.").font(.system(.largeTitle, design: .serif, weight: .bold))
            Text("Connect a company’s financial results with its price, your investment case and the size of your position.")
            if store.snapshot != nil { ToolStrip(tools: [.samples, .lab, .research]) }
            else { ModuleRow("Explore a sample", "/sample") }
            ForEach(Module.guides.filter { !["/","/sample"].contains($0.path) }) { item in
                ModuleRow(item.title, item.path)
            }
        }
    }
}

private struct ResearchGuide: View {
    let showPace: Bool
    private let steps: [(String, String, String, Color)] = [
        ("Business", "Look at growth, margins, cash generation and funding before judging the share price.", "building.2", Paint.green),
        ("Price & valuation", "Compare the assumptions behind a valuation with the price. New entries use Buy, Watch, Wait or Avoid. Holdings use Add, Hold, Reduce or Sell.", "scale.3d", .blue),
        ("Pace", "A business check can block an addition. The monthly reading describes the price zone, independent of business quality.", "metronome", Paint.violet),
        ("Portfolio", "Check available cash, existing exposure and concentration before deciding how much to allocate.", "chart.pie", Paint.amber)
    ]
    private let zones = [
        ("Paused", "Pause new additions. This signal alone does not call for a sale."),
        ("Watch zone", "Watch for an entry or hold a supported position."),
        ("Initial zone", "Start small if the business qualifies."),
        ("Deeper zone", "Build gradually within your plan."),
        ("Deep zone", "The deepest planned accumulation still depends on your cash and position limits.")
    ]
    var body: some View {
        if showPace {
            AuroraPanel(tint: Paint.violet) {
                Kicker(title: "Five price zones", color: Paint.violet)
                Text("How Pace works").font(.title2.bold())
                Caption("The monthly close, daily trend, volatility and momentum shape the reading. Use completed months. The current month can still change.")
                ForEach(zones.indices, id: \.self) { i in
                    let ink = zoneInk(String(i))
                    Divider()
                    HStack(alignment: .top, spacing: 12) {
                        PaceGem(color: ink).frame(width: 25, height: 25).accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 4) {
                            Text("P\(i) · \(zones[i].0)").font(.headline).foregroundStyle(ink)
                            Caption(zones[i].1)
                        }
                    }.accessibilityElement(children: .combine)
                }
            }
        }
        SectionTitle("From company to portfolio")
        ResearchColumns(minimum: 224) {
            ForEach(steps.indices, id: \.self) { i in
                let step = steps[i]
                AuroraPanel(tint: step.3) {
                    Glyph(name: step.2, color: step.3)
                    Text(step.0).font(.headline)
                    Caption(step.1)
                }
            }
        }
        Caption("Check dates, reporting periods, sources and missing inputs. A Review flag calls for closer attention. Historical readings cannot guarantee future returns.")
        if !showPace { ModuleRow("Explore the five Pace zones", "/pace") }
        ModuleRow("Check portfolio concentration", "/portfolio-check")
        ModuleRow("Explore a sample company", "/sample")
        ModuleRow("Track record", "/track-record")
        ModuleRow("Methodology", "/methodology")
        if !showPace {
            ModuleRow("Compare plans", "/pricing")
            ModuleRow("What’s new", "/changelog")
            ModuleRow("Reliability", "/reliability")
            ModuleRow("Terms", "/terms")
            ModuleRow("Contact", "/contact")
        }
    }
}

private struct PublicPlans: View {
    var body: some View {
        SectionTitle("Standard plans")
        ResearchColumns(minimum: 240) {
            AuroraPanel {
                Kicker(title: "Free", color: Paint.green)
                Text("$0").font(.title.bold())
                ValueLine("Companies per month", "100")
                ValueLine("Watchlist", "5")
                Caption("Company overview, news and personalized home.")
            }
            AuroraPanel(tint: Paint.violet) {
                Kicker(title: "Pro", color: Paint.violet)
                Text("$2.99 / month").font(.title.bold())
                ValueLine("Companies per month", "Unlimited")
                ValueLine("Watchlist", "50")
                Caption("Everything in Free plus financial statements, business analysis, valuation scenarios, Pace, technicals, extended charts, analyst coverage, options, advanced tools, AI analysis and portfolio insights.")
            }
        }
        Caption("Standard website prices and limits. Sign in to see your account’s actual access.")
    }
}

private struct PublishedPace: View {
    struct Receipt: Decodable, Identifiable {
        let id: Int64
        let symbol, signal_period, published_at, policy, quote_at, policy_hash, evidence_hash: String
        let pace: Int
        let reference_price: Double
    }
    struct Feed: Decodable { let records: [Receipt] }
    let sample: Bool
    @State private var observations: [Receipt]?
    @State private var failed = false
    @State private var retry = 0
    var body: some View {
        SectionTitle("Dated observations")
        if sample || siteURL("/").host?.hasSuffix(".invalid") == true {
            Caption("The sample has no published observations.")
        } else if let observations {
            if observations.isEmpty { Caption("No public observations are available yet.") }
            else {
                Caption("Latest 100 observations. The publication date marks when AURYN recorded a signal. Fingerprints identify the inputs but do not independently certify the time.")
                ForEach(observations) { row in
                    AuroraPanel(tint: zoneInk(String(row.pace))) {
                        ValueLine("\(row.symbol) · P\(row.pace)", money(row.reference_price))
                        Caption("Completed \(row.signal_period) · Recorded \(stampText(row.published_at))")
                        DisclosureGroup("Evidence receipt") {
                            VStack(alignment: .leading, spacing: 6) {
                                ValueLine("Policy", row.policy)
                                ValueLine("Quote", stampText(row.quote_at))
                                Caption("Policy fingerprint")
                                Text(row.policy_hash).font(.caption.monospaced())
                                Caption("Evidence fingerprint")
                                Text(row.evidence_hash).font(.caption.monospaced())
                            }.textSelection(.enabled)
                        }
                    }
                }
            }
        } else if failed {
            Caption("The public record couldn’t be loaded.")
            Button("Try again") { retry += 1; failed = false }.frame(minHeight: 44)
        } else {
            ProgressView("Loading observations").task(id: retry) { await load() }
        }
    }
    @MainActor private func load() async {
        let session = URLSession(configuration: .ephemeral)
        defer { session.finishTasksAndInvalidate() }
        do {
            let request = URLRequest(url: siteURL("/api/pace-record"), timeoutInterval: 10)
            let (data, response) = try await session.data(for: request)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
            try Task.checkCancellation()
            observations = try JSONDecoder().decode(Feed.self, from: data).records
        } catch { if !Task.isCancelled { failed = true } }
    }
}

// Local-only input. Never resolve symbols, send a quote request, or touch saved holdings.
private struct Concentration {
    struct Holding: Identifiable {
        let id: String
        let value: Double
    }
    var positions: [Holding] = []
    var total: Double = 0
    var problem: String?

    init(_ text: String) {
        let raw = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !raw.isEmpty else { return }
        let lines = raw.split(omittingEmptySubsequences: false, whereSeparator: { $0.isNewline })
        guard lines.count <= 500 else {
            problem = "Keep up to 500 lines. Remove \(lines.count - 500) to see your weights."
            return
        }
        var amounts: [String: Double] = [:]
        var order: [String] = []
        for (offset, line) in lines.enumerated() {
            let parts = line.split(separator: ",", omittingEmptySubsequences: false)
            guard parts.count == 2, let key = parts.first?.trimmingCharacters(in: .whitespaces).uppercased(), !key.isEmpty,
                  let value = Double(parts[1].trimmingCharacters(in: .whitespaces)),
                  value.isFinite, value > 0 else {
                problem = "Check line \(offset + 1). Use a symbol, a comma and a positive USD amount."
                return
            }
            if amounts[key] == nil { order.append(key) }
            amounts[key, default: 0] += value
        }
        let rows = order.map { Holding(id: $0, value: amounts[$0] ?? 0) }
            .sorted { $0.value > $1.value }
        let sum = rows.reduce(0.0) { $0 + $1.value }
        guard sum.isFinite else {
            problem = "The total is too large. Enter smaller amounts."
            return
        }
        total = sum
        positions = rows
    }
}

private struct PortfolioCheck: View {
    private let example = "AAPL, 5000\nMSFT, 3000\nCASH, 2000"
    @State private var text = ""
    @FocusState private var editing: Bool
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.horizontalSizeClass) private var size
    var body: some View {
        let result = Concentration(text)
        let wide = size == .regular && type <= .xLarge
        let layout = wide ? AnyLayout(HStackLayout(alignment: .top, spacing: 20)) : AnyLayout(VStackLayout(alignment: .leading, spacing: 14))
        VStack(alignment: .leading, spacing: 14) {
            Text("Where is your money concentrated?").font(.title2.bold())
            Caption("Use current USD values. Entries stay on this screen and disappear when you close it.")
            layout {
                editor
                if let message = result.problem {
                    Label(message, systemImage: "exclamationmark.circle")
                        .font(.subheadline.weight(.medium)).foregroundStyle(Paint.amber)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .accessibilityIdentifier("exposure.problem")
                } else if let largest = result.positions.first {
                    breakdown(result, largest: largest)
                } else {
                    AuroraPanel {
                        Label("Holding weights", systemImage: "chart.pie.fill").font(.headline).foregroundStyle(Paint.green)
                        Caption("Enter a holding or try the example to see your largest position and the share held in your top three.")
                    }
                }
            }
            ModuleRow("How we check the evidence", "/track-record")
        }
    }

    private var editor: some View {
        VStack(alignment: .leading, spacing: 7) {
            Text("Symbol and value").font(.headline)
            Caption("One holding per line. Use up to 500 lines and omit thousands separators.")
            ZStack(alignment: .topLeading) {
                if text.isEmpty {
                    Text(verbatim: example).foregroundStyle(.secondary).padding(.leading, 5).padding(.top, 8)
                        .accessibilityHidden(true).allowsHitTesting(false)
                }
                TextEditor(text: $text).focused($editing).scrollContentBackground(.hidden)
                    .autocorrectionDisabled().textInputAutocapitalization(.characters)
                    .accessibilityLabel("Holdings in USD").accessibilityIdentifier("exposure.input")
            }
            .font(.system(.subheadline, design: .monospaced))
            .frame(height: type.isAccessibilitySize ? 210 : 128)
            .padding(8).background(Paint.soft, in: RoundedRectangle(cornerRadius: 14))
            HStack {
                if text.isEmpty || text == example {
                    Button("Try an example") { editing = false; text = example }
                        .frame(minHeight: 44).accessibilityIdentifier("exposure.example")
                }
                if editing {
                    Button("Check weights") { editing = false }.frame(minHeight: 44)
                }
                Spacer(minLength: 2)
                Button("Clear", role: .destructive) { editing = false; text = "" }
                    .disabled(text.isEmpty).frame(minHeight: 44).accessibilityIdentifier("exposure.clear")
            }.font(.subheadline.weight(.semibold))
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    private func breakdown(_ result: Concentration, largest: Concentration.Holding) -> some View {
        let top = result.positions.prefix(3).reduce(0.0) { $0 + $1.value }
        let arrangement = type.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout(spacing: 12))
        return VStack(alignment: .leading, spacing: 14) {
            AuroraPanel {
                Kicker(title: text == example ? "Example total · USD" : "Total value · USD", color: Paint.green)
                Text(money(result.total)).font(.title2.bold()).monospacedDigit()
                arrangement {
                    Readout(name: "Largest · \(largest.id)", value: percent(largest.value / result.total), color: Paint.violet)
                    Readout(name: "Top three", value: percent(top / result.total), color: Paint.green)
                }
            }.accessibilityIdentifier("exposure.summary")
            LazyVStack(alignment: .leading, spacing: 13) {
                ForEach(result.positions) { row in
                    let ratio = row.value / result.total
                    let tint = row.id == largest.id ? Paint.violet : Paint.green
                    VStack(alignment: .leading, spacing: 5) {
                        HStack(alignment: .firstTextBaseline) {
                            Text(verbatim: row.id).font(.subheadline.bold())
                            Spacer(minLength: 4)
                            Text(percent(ratio)).monospacedDigit().font(.subheadline.bold()).foregroundStyle(tint).layoutPriority(1)
                        }
                        ProgressView(value: ratio).tint(tint).accessibilityHidden(true)
                        Text(money(row.value, detail: row.value < 0.01)).font(.caption).monospacedDigit().foregroundStyle(.secondary)
                    }.accessibilityElement(children: .combine)
                }
            }
            Caption("Repeated symbols are combined. Include cash as CASH. Weights reflect the values entered and exclude debt, correlations and the holdings inside funds.")
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
    private func percent(_ fraction: Double) -> String {
        fraction.formatted(.percent.precision(.fractionLength(1)))
    }
}

private struct RadarSummary: View {
    let access: Access
    var body: some View {
        ReportSwitch(heading:"Daily radar",items:items)
    }
    private var items:[ReportItem] {
        var rows = [ReportItem("Following","daily-radar")]
        if access.features.news == true { rows.append(ReportItem("US economy","us-macro")) }
        if access.features.advanced == true {
            rows.append(ReportItem("Markets","market-insights",["kind":"market"]))
            rows.append(ReportItem("Latest","market-insights",["kind":"latest"]))
        }
        return rows
    }
}
