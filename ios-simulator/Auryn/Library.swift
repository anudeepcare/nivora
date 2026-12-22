import SwiftUI

struct NativeDestination: View {
    @EnvironmentObject private var store: Store
    let module: Module
    var embedded = false
    var body: some View {
        if embedded {
            content.navigationTitle(module.title).navigationBarTitleDisplayMode(.inline)
        } else {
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
                LargestMovers(symbols: data.symbols)
                RadarSummary(access:data.access)
                SectorBoard()
                RadarEvidence(access:data.access)
                SectionTitle("Explore markets")
                ToolStrip(tools: Module.availableMarkets(data))
            } else if data.demo { ExampleScreen(data: data) } else { unavailable }
        case "/compare":
            if data.demo || (data.marketEnabled && data.access.features.overview == true) { PeerDesk(data: data) }
            else { unavailable }
        case "/research-lab":
            if module.action == "strategy" {
                if (data.demo || data.marketEnabled) && data.access.features.technicals == true {
                    StrategyLab(data: data)
                } else { unavailable }
            } else { ScenarioDesk() }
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

// Read each quote once. Streaming prices only invalidate this small strip.
private struct LargestMovers: View {
    @EnvironmentObject private var store: Store
    let symbols: [String]

    private var leaders: [String] {
        var first: (symbol: String, magnitude: Double)?
        var second: (symbol: String, magnitude: Double)?
        var seen = Set<String>()
        for symbol in symbols {
            guard seen.insert(symbol).inserted,
                  let change = store.quote(for: symbol)?.dayMove(symbol: symbol), change.isFinite else { continue }
            let magnitude = abs(change)
            if magnitude > (first?.magnitude ?? -1) {
                second = first
                first = (symbol, magnitude)
            } else if magnitude > (second?.magnitude ?? -1) {
                second = (symbol, magnitude)
            }
        }
        return [first?.symbol, second?.symbol].compactMap { $0 }
    }

    var body: some View {
        let top = leaders
        if !top.isEmpty {
            Kicker(title: "Largest moves in your list")
            QuoteShelf(symbols: top)
        }
    }
}

private struct MarketDestination: View {
    let data: Snapshot
    let action: String
    var body: some View {
        let f = data.access.features
        if let tool = MarketTool.destination(action), tool.available(f) {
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
        let symbols = data.symbols.filter { symbol in
            guard let quote = store.quote(for: symbol), let price = quote.price, price >= minPrice else { return false }
            return !winners || (quote.dayMove(symbol: symbol) ?? 0) > 0
        }
        AuroraPanel {
            ValueLine("Minimum price", money(minPrice))
            Slider(value: $minPrice, in: 0...500, step: 5).accessibilityLabel("Minimum price").accessibilityValue(money(minPrice))
            Toggle("Gainers only", isOn: $winners)
        }
        Caption("\(symbols.count) of \(data.symbols.count) sample companies · Fictional prices")
        ForEach(symbols, id: \.self) { symbol in
            CompanyLine(symbol: symbol, row: store.quote(for: symbol))
            Divider()
        }
    }
}

private struct MembershipSummary: View {
    let access: Access
    let data: Snapshot
    @Environment(\.dynamicTypeSize) private var size
    private var allowance: String {
        if access.researchUsed < 0 { return "Unavailable" }
        return access.limits.research < 0 ? "Unlimited" : "\(access.researchUsed) of \(access.limits.research)"
    }
    private var watch: String {
        let used = data.workspace.watchlist.count
        return access.limits.watchlist < 0 ? "\(used) saved" : "\(used) of \(access.limits.watchlist)"
    }
    var body: some View {
        AuroraPanel(tint: Paint.green) {
            HStack {
                VStack(alignment: .leading, spacing: 5) {
                    let source = access.owner ? "Owner" : human(access.source)
                    if !source.isEmpty && source.lowercased() != access.plan.lowercased() {
                        Kicker(title: source, color: Paint.green)
                    }
                    Text(access.plan.capitalized).font(.title2.weight(.medium)).foregroundStyle(Paint.ink)
                }
                Spacer(minLength: 4)
                Image("Mark").resizable().scaledToFit().frame(width: 38, height: 38).accessibilityHidden(true)
            }
            if let date = access.grantUntil { ValueLine("Access until", stampText(date)) }
            Divider()
            let layout = size > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10)) : AnyLayout(HStackLayout(spacing: 10))
            layout {
                Readout(name: "Research", value: allowance, color: Paint.ink)
                Readout(name: "Watchlist", value: watch, color: Paint.ink)
            }
        }
        Surface(inset: 14, gap: 12) {
            Text("Included with your plan").font(.headline.weight(.medium)).foregroundStyle(Paint.ink)
            category("Company research", [.atlas, .pace, .financials, .valuation, .analysts, .ownership])
            category("Markets", [.chart, .technicals, .options, .indicators, .news])
            category("Your workspace", [.notes, .ask], extra: access.features.portfolio ? ["Portfolio"] : [])
        }
        SourceLane(title: access.owner ? "Account details" : "Subscription details", path: "billing")
    }

    @ViewBuilder private func category(_ name: String, _ lenses: [Lens], extra: [String] = []) -> some View {
        let names = lenses.filter { $0.allowed(data, "APP") }.map(\.rawValue) + extra
        if !names.isEmpty {
            Divider()
            HStack(alignment: .top, spacing: 9) {
                Image(systemName: "checkmark.circle.fill").foregroundStyle(Paint.green).accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 5) {
                    Text(name).font(.subheadline.weight(.medium))
                    Text(names.joined(separator: " · ")).font(.footnote).foregroundStyle(Paint.muted)
                        .fixedSize(horizontal: false, vertical: true).lineSpacing(2)
                }
            }.accessibilityElement(children: .combine)
        }
    }
}

private struct ReleaseNotes: View {
    private let changes = [
        ("chart.xyaxis.line", "Price history", "Pace fits the chart to the dates shown. Quote labels distinguish a prior close from a current price."),
        ("magnifyingglass", "Company research", "Start with the decision, then open the evidence and compare scenarios."),
        ("list.bullet", "Reports", "Read compact rows and expand the details you need."),
        ("bell", "Portfolio updates", "Use the bell in Portfolio to follow 5% moves and get a closing email when available.")
    ]
    var body: some View {
        Surface(inset: 16, gap: 14) {
            HStack {
                Kicker(title: "AURYN for iOS", color: Paint.violet)
                Spacer()
                Text(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")
                    .font(.footnote.weight(.medium)).foregroundStyle(Paint.muted)
            }
            ForEach(changes.indices, id: \.self) { index in
                let change = changes[index]
                if index > 0 { Divider() }
                HStack(alignment: .top, spacing: 12) {
                    Glyph(name: change.0, color: index.isMultiple(of: 2) ? Paint.green : Paint.violet)
                    VStack(alignment: .leading, spacing: 5) {
                        Text(change.1).font(.subheadline.weight(.medium))
                        Text(change.2).font(.footnote).foregroundStyle(Paint.muted)
                            .lineSpacing(2).fixedSize(horizontal: false, vertical: true)
                    }
                }.accessibilityElement(children: .combine)
            }
        }
        let releases = Datum.guide["releases"].list
        if !releases.isEmpty {
            SectionTitle("Website updates")
            Surface(inset: 13, gap: 4) {
                ForEach(releases.indices, id: \.self) { i in
                    let release = releases[i]
                    if i > 0 { Divider() }
                    DisclosureGroup {
                        let groups = release["groups"]
                        ForEach(groups.keys, id: \.self) { key in
                            Text(key).font(.subheadline.weight(.medium)).padding(.top, 5)
                            let notes = groups[key].list
                            ForEach(notes.indices, id: \.self) { j in
                                Caption(notes[j].text)
                            }
                        }
                    } label: {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(stampText(release["date"].string)).font(.caption).foregroundStyle(Paint.muted)
                            Text(release["title"].text).font(.subheadline.weight(.medium))
                        }.padding(.vertical, 8)
                    }
                }
            }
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
            Text(doc["title"].text).font(.title2.weight(.medium)).accessibilityAddTraits(.isHeader)
            if let intro = doc["intro"].string, !intro.isEmpty {
                Text(intro).font(.subheadline).foregroundStyle(Paint.muted).lineSpacing(2)
            }
            let sections = doc["sections"].list
            ForEach(sections.indices, id: \.self) { index in
                DisclosureGroup {
                    Text(sections[index]["text"].text).font(.callout).textSelection(.enabled)
                        .lineSpacing(3).fixedSize(horizontal: false, vertical: true).padding(.vertical, 6)
                } label: { Text(sections[index]["title"].text).font(.subheadline.weight(.medium)).frame(minHeight: 44) }
                Divider()
            }
        } else { other }
    }
    @ViewBuilder private var other: some View {
        switch path {
        case "/sample":
            Caption("APP · Fictional example · No account changes")
            if let study { DecisionHero(study: study); CaseBand(study: study); DecisionBody(study: study) }
            else if let issue { Caption(issue) }
            else {
                WaitingLine("Preparing example").task {
                    do {
                        let source = Datum.examples["APP"]
                        let out = try await Calculations.shared.call(Datum(["r":source.raw,"owns":true]))
                        study = CompanyStudy(source: source, model: out)
                    } catch { issue = failureText(error) }
                }
            }
            if store.snapshot == nil { Button("Try the full sample") { store.sample(); dismiss() }.buttonStyle(SolidAction()) }
        case "/plans", "/pricing":
            if let access, let data = store.snapshot, !data.demo {
                MembershipSummary(access: access, data: data)
            } else {
                PublicPlans()
            }
        case "/changelog":
            ReleaseNotes()
        case "/contact":
            SectionTitle("Contact AURYN")
            if store.snapshot?.demo != true { ContactForm() }
            Text("support@auryninvest.com").textSelection(.enabled).font(.headline.weight(.medium))
            Button("Copy email address", systemImage: "doc.on.doc") { UIPasteboard.general.string = "support@auryninvest.com" }
            Caption("Include your app version and the steps that led to the issue. Leave out passwords, codes and account balances.")
        case "/about", "/pace":
            ResearchGuide(showPace: path == "/pace")
        case "/track-record":
            PrismPanel {
                Label("Pace history", systemImage: "clock.arrow.circlepath")
                    .font(.footnote.weight(.medium)).foregroundStyle(Paint.green)
                Text("Dated Pace readings").font(.title2.weight(.medium))
                Text("See the policy, completed month and price recorded at publication. These observations alone cannot establish whether Pace beats fixed monthly contributions.")
                    .font(.subheadline).foregroundStyle(Paint.muted)
            }
            PublishedPace(sample: store.snapshot?.demo == true)
            ModuleRow("How Pace works", "/pace")
            SectionTitle("What a fair comparison needs")
            Caption("Use the same budget and include uninvested cash, fees, corporate actions and delisted companies. Apply each policy only to later periods, then compare drawdowns, losing periods and the uncertainty in the results.")
            ModuleRow("Methodology", "/methodology")
            ModuleRow("Risk disclosure", "/risk")
        case "/portfolio-check":
            PortfolioCheck()
            if let data = store.snapshot, data.access.features.portfolio {
                ToolStrip(tools: [.allocation, .monthly])
            }
        default:
            Illustration(phase: 0).frame(maxWidth: 380).frame(maxWidth: .infinity)
            Text("Know what you own.").font(.system(.largeTitle, design: .serif, weight: .medium))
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
        ("Business", "Use Atlas to review growth, margins, cash flow and funding.", "building.2", Paint.green),
        ("Price & valuation", "Compare the share price with the assumptions behind each estimate.", "scale.3d", Paint.blue),
        ("Pace", "Check the monthly price zone. Funding or cash flow risks can pause additions in any zone.", "metronome", Paint.violet),
        ("Portfolio", "Review available cash and how much you already hold.", "chart.pie", Paint.amber)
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
                Text("How Pace works").font(.headline.weight(.medium))
                Caption("Five zones reflect closing price, trend, volatility and momentum. The reading can change until month-end.")
                ForEach(zones.indices, id: \.self) { i in
                    let ink = zoneInk(String(i))
                    Divider()
                    HStack(alignment: .top, spacing: 12) {
                        PaceGem(color: ink).frame(width: 25, height: 25).accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 4) {
                            Text("P\(i) · \(zones[i].0)").font(.subheadline.weight(.medium)).foregroundStyle(ink)
                            Caption(zones[i].1)
                        }
                    }.accessibilityElement(children: .combine)
                }
            }
        }
        SectionTitle("From company to portfolio")
        Surface(inset: 14, gap: 12) {
            ForEach(steps.indices, id: \.self) { i in
                let step = steps[i]
                if i > 0 { Divider() }
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    Image(systemName: step.2).font(.subheadline).foregroundStyle(step.3)
                        .frame(width: 22).accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(step.0).font(.subheadline.weight(.medium))
                        Caption(step.1)
                    }
                }.accessibilityElement(children: .combine)
            }
        }
        Caption("Check dates, reporting periods, sources and missing inputs. A Review flag calls for closer attention. Historical readings cannot guarantee future returns.")
        if !showPace { ModuleRow("Explore the five Pace zones", "/pace") }
        ModuleRow("Check portfolio concentration", "/portfolio-check")
        ModuleRow("Explore a sample company", "/sample")
        ModuleRow("Track record", "/track-record")
        ModuleRow("Methodology", "/methodology")
        if !showPace {
            ModuleRow("Plans and access", "/pricing")
            ModuleRow("What’s new", "/changelog")
            ModuleRow("Reliability", "/reliability")
            ModuleRow("Terms", "/terms")
            ModuleRow("Contact", "/contact")
        }
    }
}

private struct PublicPlans: View {
    var body: some View {
        SectionTitle("Account access")
        Surface(inset: 16, gap: 10) {
            Kicker(title: "Free", color: Paint.green)
            Caption("Follow companies, review their business and read the latest news.")
            Divider()
            Kicker(title: "Pro", color: Paint.violet)
            Caption("Explore Pace, financial statements and valuation scenarios. Track your holdings and compare portfolio trends.")
        }
        Caption("Sign in to see the tools and limits on your account.")
    }
}

private struct PublishedPace: View {
    struct Receipt: Decodable, Identifiable {
        let id: Int64
        let symbol, signal_period, published_at, policy, quote_at, policy_hash, evidence_hash: String
        let pace: Int
        let reference_price: Double
    }
    struct Feed: Decodable {
        let records: [Receipt]
        let status: String?
    }
    let sample: Bool
    @State private var publication: Feed?
    @State private var failed = false
    @State private var retry = 0
    var body: some View {
        if sample || siteURL("/").host?.hasSuffix(".invalid") == true {
            Caption("The sample has no published observations.")
        } else if let publication {
            if publication.status == "publication-disabled" {
                Caption("Public observations aren’t enabled yet. The methodology is available below.")
            } else if publication.records.isEmpty {
                Caption("No observations have been published for the current policy yet.")
            } else {
                Caption("Latest 100 observations. The publication date marks when AURYN recorded a signal. Fingerprints identify the inputs but do not independently certify the time.")
                LazyVStack(alignment: .leading, spacing: 12) {
                    ForEach(publication.records) { row in
                        Surface(inset: 12, gap: 6) {
                            ValueLine("\(row.symbol) · P\(row.pace)", money(row.reference_price, detail: row.reference_price < 1))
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
            }
        } else if failed {
            Caption("The public record couldn’t be loaded.")
            Button("Try again") { retry += 1; failed = false }.frame(minHeight: 44)
        } else {
            WaitingLine("Loading observations").task(id: retry) { await load() }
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
            publication = try JSONDecoder().decode(Feed.self, from: data)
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
    @State private var result = Concentration("")
    @FocusState private var editing: Bool
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.horizontalSizeClass) private var size
    var body: some View {
        let wide = size == .regular && type <= .xLarge
        let layout = wide ? AnyLayout(HStackLayout(alignment: .top, spacing: 20)) : AnyLayout(VStackLayout(alignment: .leading, spacing: 14))
        VStack(alignment: .leading, spacing: 14) {
            Text("Where is your money concentrated?").font(.title2.weight(.medium))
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
                        Label("Holding weights", systemImage: "chart.pie.fill").font(.headline.weight(.medium)).foregroundStyle(Paint.green)
                        Caption("Enter a holding or try the example to see your largest position and the share held in your top three.")
                    }
                }
            }
            ModuleRow("How we check the evidence", "/track-record")
        }.onChange(of: text) { _, input in result = Concentration(input) }
    }

    private var editor: some View {
        VStack(alignment: .leading, spacing: 7) {
            Text("Symbol and value").font(.headline.weight(.medium))
            Caption("One holding per line. Use up to 500 lines and omit thousands separators.")
            ZStack(alignment: .topLeading) {
                if text.isEmpty {
                    Text(verbatim: example).foregroundStyle(Paint.muted).padding(.leading, 5).padding(.top, 8)
                        .accessibilityHidden(true).allowsHitTesting(false)
                }
                TextEditor(text: $text).focused($editing).scrollContentBackground(.hidden)
                    .autocorrectionDisabled().textInputAutocapitalization(.characters)
                    .accessibilityLabel("Holdings in USD").accessibilityIdentifier("exposure.input")
            }
            .font(.system(.subheadline, design: .monospaced))
            .frame(height: type.isAccessibilitySize ? 210 : 128)
            .padding(8).background(Paint.soft, in: RoundedRectangle(cornerRadius: 14))
            let actions = type > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2))
                                         : AnyLayout(HStackLayout(spacing: 8))
            actions {
                if text.isEmpty {
                    Button("Try an example") { editing = false; text = example }
                        .frame(minHeight: 44).accessibilityIdentifier("exposure.example")
                }
                if editing && !text.isEmpty {
                    Button("Check weights") { editing = false }.frame(minHeight: 44)
                }
                if type <= .xLarge { Spacer(minLength: 2) }
                Button("Clear", role: .destructive) { editing = false; text = "" }
                    .disabled(text.isEmpty).frame(minHeight: 44).accessibilityIdentifier("exposure.clear")
            }.font(.subheadline.weight(.medium))
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    private func breakdown(_ result: Concentration, largest: Concentration.Holding) -> some View {
        let top = result.positions.prefix(3).reduce(0.0) { $0 + $1.value }
        let arrangement = type > .xLarge ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout(spacing: 12))
        return VStack(alignment: .leading, spacing: 14) {
            PrismPanel {
                Text(text == example ? "Example total · USD" : "Total value · USD")
                    .font(.footnote.weight(.medium)).foregroundStyle(Paint.muted)
                Text(money(result.total)).font(.title2.weight(.medium)).monospacedDigit()
                    .lineLimit(1).minimumScaleFactor(0.72)
                arrangement {
                    summaryMetric("Largest · \(largest.id)", largest.value / result.total, Paint.violet)
                    if result.positions.count > 1 {
                        summaryMetric("Top \(min(3, result.positions.count))", top / result.total, Paint.green)
                    }
                }
            }.accessibilityElement(children: .contain).accessibilityIdentifier("exposure.summary")
            LazyVStack(alignment: .leading, spacing: 13) {
                ForEach(result.positions) { row in
                    let ratio = row.value / result.total
                    let tint = row.id == largest.id ? Paint.violet : Paint.green
                    VStack(alignment: .leading, spacing: 5) {
                        HStack(alignment: .firstTextBaseline) {
                            Text(verbatim: row.id).font(.subheadline.weight(.medium))
                            Spacer(minLength: 4)
                            Text(percent(ratio)).monospacedDigit().font(.subheadline.weight(.medium)).foregroundStyle(tint).layoutPriority(1)
                        }
                        ProgressView(value: ratio).tint(tint).accessibilityHidden(true)
                        Text(money(row.value, detail: row.value < 0.01)).font(.caption).monospacedDigit().foregroundStyle(Paint.muted)
                    }.accessibilityElement(children: .combine)
                }
            }
            Caption("Repeated symbols are combined. Include cash as CASH. Weights reflect the values entered and exclude debt, correlations and the holdings inside funds.")
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
    private func summaryMetric(_ title: String, _ share: Double, _ ink: Color) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.caption.weight(.medium)).foregroundStyle(Paint.muted)
            Text(percent(share)).font(.headline.monospacedDigit()).foregroundStyle(ink)
        }.frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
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
