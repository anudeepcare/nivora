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
        case "/pace", "/track-record":
            SectionTitle("Read the monthly signal")
            Caption("Pace combines a completed monthly close with trend and risk measures. A reading can change at the next monthly close.")
            ForEach(Array(["Pause","Watch","Start small","Add gradually","Highest accumulation"].enumerated()), id: \.offset) { i, title in
                ValueLine("P\(i)", title)
            }
            if path == "/track-record", store.snapshot?.marketEnabled == true { ResourceView(path: "pace-record") }
            ModuleRow("Methodology", "/methodology")
            ModuleRow("Risk disclosure", "/risk")
        case "/portfolio-check":
            SectionTitle("Test your exposure")
            Text("Use Weights to find your largest holding, then model a price move to see its effect on the portfolio.")
            ToolStrip(tools: [.allocation, .monthly])
        default:
            Illustration(phase: 0).frame(maxWidth: 380).frame(maxWidth: .infinity)
            Text("Know what you own.").font(.system(.largeTitle, design: .serif, weight: .bold))
            Text("Connect a company’s financial results with its price, your investment case and the size of your position.")
            ToolStrip(tools: [.samples, .lab, .research])
            ForEach(Module.guides.filter { !["/","/about","/sample"].contains($0.path) }) { item in
                ModuleRow(item.title, item.path)
            }
        }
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
