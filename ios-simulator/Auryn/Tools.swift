import SwiftUI

struct Module: Identifiable, Hashable {
    let title: String
    let path: String
    let icon: String
    let keywords: String
    let action: String
    var id: String { path + "|" + action }

    init(_ title: String, _ path: String, _ icon: String = "square.grid.2x2", _ keywords: String = "", action: String = "") {
        self.title = title
        self.path = path
        self.icon = icon
        self.keywords = keywords
        self.action = action
    }

    static let home = Module("AURYN home", "/", "house", "Product tour")
    static let today = Module("Today", "/overview", "sun.max", "Following, markets, news and events")
    static let research = Module("Research", "/research", "chart.line.uptrend.xyaxis", "Saved companies, charts, crypto")
    static let watch = Module("Watchlist", "/watchlist", "bookmark", "Followed companies and quotes")
    static let holdings = Module("Portfolio", "/portfolio", "briefcase", "Holdings, cash, margin and returns")
    static let imports = Module("Imports and analysis", "/portfolio", "tray.and.arrow.down", "Portfolio files and transactions", action: "imports")
    static let performance = Module("Performance", "/portfolio", "chart.xyaxis.line", "Benchmarks, SPY and QQQ", action: "Performance")
    static let allocation = Module("Allocation", "/portfolio", "chart.pie", "Weights, exposure and concentration", action: "Allocation")
    static let comparison = Module("Compare companies", "/compare", "rectangle.split.2x1", "Peers, relative performance")
    static let lab = Module("Scenario calculator", "/research-lab", "function", "Valuation and growth assumptions")
    static let strategy = Module("Strategy lab", "/research-lab", "chart.line.uptrend.xyaxis", "Compare fixed monthly contributions with Pace", action: "strategy")
    static let discovery = Module("Market radar", "/discover", "scope", "Find investment ideas")
    static let alerts = Module("Alerts", "/alerts", "bell", "Activity and notifications")
    static let monthly = Module("Monthly plan", "/monthly-plan", "calendar", "Recurring investments")
    static let samples = Module("Interactive demo", "/sample", "play.rectangle", "Explore example data")
    static let markets = [
        Module("Stock screener", "/options", "slider.horizontal.3", "Stock filters", action: "stocks"),
        Module("ETF screener", "/options", "square.stack", "Funds and costs", action: "etfs"),
        Module("Market options", "/options", "chart.bar", "Derivatives", action: "options"),
        Module("Market trackers", "/options", "square.grid.3x3", "Heatmap, boards and product lookup", action: "trackers"),
        Module("Mood and breadth", "/options", "gauge.with.dots.needle.50percent", "Market sentiment", action: "mood"),
        Module("Alternative indexes", "/options", "chart.bar.xaxis", "Market indexes", action: "indexes"),
        Module("Earnings calendar", "/options", "calendar", "Recent reports, rankings and weekly statistics", action: "earnings"),
        Module("Insider activity", "/options", "person.2", "Form 4 purchases and sales", action: "insiders"),
        Module("Market summary", "/options", "newspaper", "Session analysis and signals", action: "summary")
    ]
    static let guides: [Module] = [
        .home, .samples, Module("About AURYN", "/about", "info.circle"),
        Module("Pace guide", "/pace", "metronome"), Module("Track record", "/track-record", "clock"),
        Module("Portfolio check", "/portfolio-check", "checkmark.circle"),
        Module("Pricing", "/pricing", "tag"), Module("Help", "/help", "questionmark.circle"),
        Module("Contact", "/contact", "envelope"), Module("What’s new", "/changelog", "sparkles"),
        Module("Methodology", "/methodology", "book"), Module("Reliability", "/reliability", "waveform.path.ecg"),
        Module("Risk disclosure", "/risk", "exclamationmark.triangle"),
        Module("Privacy", "/privacy", "hand.raised"), Module("Terms", "/terms", "doc.text")
    ]
    static func reports(_ symbol: String) -> [Module] {
        let base = "study|" + symbol + "|"
        return [
            Module("Chart", base + "Chart", "chart.xyaxis.line", "Price history and ranges"),
            Module("Decision Atlas", base + "Snapshot", "square.3.layers.3d", "Business, peers and valuation"),
            Module("Pace", base + "Pace", "metronome", "Zones, history and backtest"),
            Module("Business", base + "Financials", "building.2", "Financial statements and trends"),
            Module("Valuation", base + "Valuation", "scale.3d", "Scenarios and assumptions"),
            Module("Technicals", base + "Technicals", "chart.line.uptrend.xyaxis", "Trends and momentum"),
            Module("Analysts", base + "Analysts", "person.2", "Targets and estimates"),
            Module("Ownership", base + "Thesis", "person.3", "Investment case and holders"),
            Module("News & earnings", base + "News", "newspaper", "Events and reports"),
            Module("Indicators", base + "Advanced", "slider.horizontal.3", "Advanced tools and charts"),
            Module("Options", base + "Options", "square.stack.3d.up", "Option data"),
            Module("Notes", base + "Notes", "note.text", "Your research notes"),
            Module("Ask AURYN", base + "Ask", "text.bubble", "Questions and supporting evidence")
        ]
    }
}

struct ToolGroup: Identifiable {
    let name: String
    let tools: [Module]
    var id: String { name }
}

struct ToolLibrary: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var close
    @State private var query = ""
    @State private var destination: Module?
    @State private var ticker = ""
    @State private var searchCompanies = false
    @Environment(\.dynamicTypeSize) private var type
    @AppStorage("auryn.tools.pinned") private var pinned = ""
    private var pins: Set<String> { Set(pinned.components(separatedBy: "\n").filter { !$0.isEmpty }) }
    // Bind to a real symbol even for the first item. An empty tag used to
    // silently change the selected company whenever the list was reordered.
    private func company(in symbols: [String]) -> String {
        symbols.contains(ticker) ? ticker : (symbols.first ?? "")
    }

    private func groups(pinnedIDs: Set<String>) -> [ToolGroup] {
        guard let data = store.snapshot else { return [] }
        let needle = query.trimmingCharacters(in: .whitespacesAndNewlines)
        var quick: [Module] = []
        let f = data.access.features
        if data.marketEnabled { quick.append(.discovery) }
        if data.demo || (data.marketEnabled && f.overview == true) { quick.append(.comparison) }
        if !data.demo { quick.append(.alerts) }
        if f.portfolio {
            quick.append(.monthly)
            if data.demo || data.marketEnabled { quick.append(.performance) }
        }
        quick.append(.lab)
        if (data.demo || data.marketEnabled) && f.technicals == true { quick.append(.strategy) }
        if f.portfolio && !data.demo { quick.append(.imports) }
        if !data.demo && data.access.capabilities?.paperTrading == true {
            quick.append(Module("Paper trading", "/trading", "chart.bar.doc.horizontal", "Practice"))
        }
        let portfolio: [Module] = f.portfolio ? [.allocation] : []
        var all = [ToolGroup(name:"Shortcuts", tools:quick),
                   ToolGroup(name:"Markets", tools:Module.availableMarkets(data)),
                   ToolGroup(name:"Portfolio", tools:portfolio)]
        let typed = needle.uppercased()
        if !needle.isEmpty, data.symbols.contains(typed), (data.marketEnabled || data.demo) {
            let view = Lens.landing(data,typed)
            let link = Module(typed + " · " + view.rawValue,"study|" + typed + "|" + view.rawValue,view.glyph)
            return [ToolGroup(name:"Company",tools:[link])]
        }
        let symbol = company(in: data.symbols)
        if validTicker(symbol) && (data.demo || data.marketEnabled) {
            let reports = Module.reports(symbol).filter { Lens(route:$0.path.components(separatedBy:"|").last ?? "").allowed(data,symbol) }
            all.append(ToolGroup(name:"Company reports",tools:reports))
        }
        var account = [Module("Settings", "/settings", "gear", "Account and preferences")]
        if !data.demo { account.append(Module("Plans and access", "/plans", "person.crop.circle.badge.checkmark", "Free and Pro")) }
        if data.access.owner && !data.demo {
            account += [Module("New members", "/owner", "person.2", "Admin signup trials"),
                        Module("Grant history", "/audit", "clock", "Admin access grants"),
                        Module("Feature access", "/permissions", "key", "Admin limits"),
                        Module("Support inbox", "/inbox", "tray", "Admin support"),
                        Module("Testing sessions", "/validation", "checklist", "Admin")]
        }
        all.append(ToolGroup(name:"Account",tools:account))
        all.append(ToolGroup(name:"Guides",tools:Module.guides))
        if !needle.isEmpty {
            return all.compactMap { group in
                let matches = group.tools.filter {
                    (group.name + " " + $0.title + " " + $0.keywords).localizedCaseInsensitiveContains(needle)
                }
                return matches.isEmpty ? nil : ToolGroup(name:group.name,tools:matches)
            }
        }
        let saved = all.flatMap(\.tools).filter { pinnedIDs.contains($0.id) }
        var output: [ToolGroup] = []
        if !saved.isEmpty { output.append(ToolGroup(name: "Pinned", tools: saved)) }
        let visible = quick.filter { !pinnedIDs.contains($0.id) }
        if !visible.isEmpty { output.append(ToolGroup(name: "Shortcuts", tools: visible)) }
        for group in all.dropFirst() {
            let remaining = group.tools.filter { !pinnedIDs.contains($0.id) }
            if !remaining.isEmpty { output.append(ToolGroup(name: group.name, tools: remaining)) }
        }
        return output
    }

    private func toggle(_ module: Module) {
        var list = pins
        if list.contains(module.id) { list.remove(module.id) } else { list.insert(module.id) }
        pinned = list.sorted().joined(separator: "\n")
    }

    @ViewBuilder private func row(_ module: Module, pinnedHere: Bool) -> some View {
        let editable = !module.path.hasPrefix("study|") && ["/discover","/compare","/alerts","/portfolio","/research-lab","/options","/monthly-plan","/trading"].contains(module.path)
        let link = Button { destination = module } label: {
            HStack(spacing: 10) {
                Image(systemName: module.icon).font(.subheadline.weight(.medium))
                    .foregroundStyle(module.accent).frame(width: 22).accessibilityHidden(true)
                Text(module.title).font(.subheadline).foregroundStyle(Paint.ink)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 1)
                Image(systemName: "chevron.right").font(.caption.weight(.medium))
                    .foregroundStyle(Paint.muted).accessibilityHidden(true)
            }.multilineTextAlignment(.leading).padding(.vertical, 6)
                .frame(maxWidth: .infinity, minHeight: 46, alignment: .leading)
                .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityIdentifier("tool" + module.id)
        if editable {
            link.contextMenu {
                Button(pinnedHere ? "Unpin" : "Pin", systemImage: pinnedHere ? "pin.slash" : "pin") { toggle(module) }
            }
            .accessibilityAction(named: Text(pinnedHere ? "Unpin" : "Pin")) { toggle(module) }
            .accessibilityHint("Touch and hold to change pinned tools")
        } else { link }
    }
    private func rows(_ group: ToolGroup, pinnedIDs: Set<String>) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(group.tools) { module in
                if group.tools.first?.id != module.id { Divider().padding(.leading, 32) }
                row(module, pinnedHere: pinnedIDs.contains(module.id))
            }
        }.padding(.horizontal, 13).padding(.vertical, 4)
            .aurynSurface(cornerRadius: 19)
    }

    private func tiles(_ group: ToolGroup, pinnedIDs: Set<String>) -> some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: type > .xLarge ? 235 : 140), spacing: 8)], spacing: 8) {
            ForEach(group.tools) { item in
                Button { destination = item } label: {
                    ToolTile(item: item)
                }.buttonStyle(.plain).accessibilityIdentifier("tool" + item.id)
                    .contextMenu {
                        let pinnedHere = pinnedIDs.contains(item.id)
                        Button(pinnedHere ? "Unpin" : "Pin", systemImage: pinnedHere ? "pin.slash" : "pin") { toggle(item) }
                    }
                    .accessibilityAction(named: Text(pinnedIDs.contains(item.id) ? "Unpin" : "Pin")) { toggle(item) }
            }
        }
    }

    @ViewBuilder private func section(_ group: ToolGroup, pinnedIDs: Set<String>) -> some View {
        let compact = query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && ["Pinned","Shortcuts","Markets"].contains(group.name)
        let stacked = type > .xLarge
        let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2))
                             : AnyLayout(HStackLayout(spacing: 6))
        layout {
            Text(group.name).font(.body.weight(.medium)).foregroundStyle(Paint.ink)
                .frame(maxWidth: .infinity, alignment: .leading).accessibilityAddTraits(.isHeader)
            if group.name == "Company reports", let data = store.snapshot {
                let symbols = data.symbols
                let selected = Binding(get: { company(in: symbols) }, set: { ticker = $0 })
                Picker("Company", selection: selected) {
                    ForEach(symbols, id: \.self) { Text($0).tag($0) }
                }.pickerStyle(.menu).frame(minHeight: 44)
                    .onChange(of: symbols, initial: true) { _, next in
                        if !next.contains(ticker) { ticker = next.first ?? "" }
                    }
            } else if group.name == "Shortcuts" && compact {
                Text("Hold to pin").font(.caption).foregroundStyle(Paint.muted)
            }
        }.padding(.top, 4)
        if compact { tiles(group, pinnedIDs: pinnedIDs) }
        else { rows(group, pinnedIDs: pinnedIDs) }
    }

    var body: some View {
        NavigationStack {
            ContentPage {
                let pinnedIDs = pins
                let sections = groups(pinnedIDs: pinnedIDs)
                let term = query.trimmingCharacters(in: .whitespacesAndNewlines)
                SearchField(term: $query, prompt: "Search tools, tickers and guides")
                    .onSubmit {
                        let matches = sections.flatMap(\.tools)
                        if !term.isEmpty && matches.count == 1 { destination = matches.first }
                        else if matches.isEmpty && store.snapshot?.marketEnabled == true { searchCompanies = true }
                    }
                if !term.isEmpty, let data = store.snapshot, data.marketEnabled {
                    Button { searchCompanies = true } label: {
                        HStack {
                            Image(systemName: "magnifyingglass")
                            Text("Find companies matching “" + term + "”").lineLimit(2)
                            Spacer()
                            Image(systemName: "chevron.right").font(.caption.weight(.medium))
                        }.font(.subheadline.weight(.medium)).frame(minHeight: 44).contentShape(Rectangle())
                    }.accessibilityIdentifier("tools.findCompany")
                } else if sections.isEmpty { ContentUnavailableView.search(text: query) }
                ForEach(sections) { group in section(group, pinnedIDs: pinnedIDs) }
            }
            .navigationDestination(isPresented: $searchCompanies) {
                if let data = store.snapshot {
                    WorkspaceSearch(data: data, initial: query.trimmingCharacters(in: .whitespacesAndNewlines))
                }
            }
            .navigationTitle("Tools").navigationBarTitleDisplayMode(.inline)
            .toolbar { CloseButton() }
            .sensoryFeedback(.selection, trigger: pinned)
            .navigationDestination(item: $destination) { item in
                NativeDestination(module: item, embedded: true)
                    .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { close() } } }
            }
            .navigationDestination(for: Ticker.self) { item in
                if let data = store.snapshot {
                    ResearchDetail(data: data, symbol: item.symbol, lens: item.view ?? Lens.landing(data, item.symbol))
                }
            }
        }.interactiveDismissDisabled(store.writing)
    }
}


struct Shortcut: View {
    let module: Module
    let title: String
    @State private var showing = false
    var body: some View {
        Button { showing = true } label: {
            Label(title,systemImage:module.icon).font(.subheadline.weight(.medium))
                .frame(minWidth:44,minHeight:44).contentShape(Rectangle())
        }.accessibilityIdentifier("shortcut" + module.path).fullScreenCover(isPresented:$showing) { NativeDestination(module:module) }
    }
}

extension Module {
    static func availableMarkets(_ data:Snapshot) -> [Module] {
        let f = data.access.features
        guard data.marketEnabled && f.overview == true else { return [] }
        return markets.filter { item in
            switch item.action {
            case "indexes": return f.advanced == true
            case "options": return f.options == true
            default: return MarketTool.destination(item.action)?.available(f) == true
            }
        }
    }
}

extension Module {
    var accent: Color {
        switch path {
        case "/compare": return Paint.violet
        case "/contact", "/discover": return Paint.green
        case "/monthly-plan": return Paint.violet
        case "/trading": return Paint.loss
        case "/research-lab": return Paint.amber
        case "/alerts": return Paint.amber
        case "/portfolio": return action == "imports" ? Paint.green : Paint.blue
        case "/audit", "/owner", "/plans", "/pricing", "/changelog": return Paint.amber
        case "/options":
            if ["market", "etfs", "earnings", "mood"].contains(action) { return Paint.green }
            if ["trackers", "summary", "indexes"].contains(action) { return Paint.amber }
            return Paint.violet
        default: return Paint.violet
        }
    }
}

// A shared compact label for the same destination in Tools and on a desk.
// Search keywords are indexing hints and stay out of the visible labels.
private struct ToolTile: View {
    let item: Module
    var body: some View {
        HStack(spacing: 9) {
            Image(systemName: item.icon).font(.subheadline.weight(.medium))
                .foregroundStyle(item.accent).frame(width: 20).accessibilityHidden(true)
            Text(item.title).font(.subheadline.weight(.medium)).foregroundStyle(Paint.ink)
                .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
        }.padding(.horizontal, 10).padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
            .background(Paint.paper, in: RoundedRectangle(cornerRadius: 14))
            .overlay {
                RoundedRectangle(cornerRadius: 14).strokeBorder(Paint.hairline.opacity(0.65), lineWidth: 0.7)
                    .allowsHitTesting(false)
            }
            .contentShape(Rectangle())
    }
}

struct ToolStrip: View {
    let tools: [Module]
    @State private var destination: Module?
    @Environment(\.dynamicTypeSize) private var type
    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: type > .xLarge ? 235 : 140), spacing: 8)], spacing: 8) {
            ForEach(tools) { tool in
                Button { destination = tool } label: { ToolTile(item: tool) }
                    .buttonStyle(.plain).accessibilityIdentifier("tool" + tool.id)
            }
        }
        .fullScreenCover(item: $destination) { NativeDestination(module: $0) }
    }
}

struct ModuleRow: View {
    let tool: Module
    @State private var open = false
    init(_ label: String, _ path: String) {
        let icon = ["/alerts":"bell", "/monthly-plan":"calendar", "/plans":"person.crop.circle.badge.checkmark",
                    "/changelog":"sparkles", "/help":"questionmark.circle", "/contact":"envelope", "/":"house",
                    "/permissions":"key", "/inbox":"tray", "/validation":"checklist", "/audit":"clock.arrow.circlepath", "/owner":"person.2", "/discover":"scope"]
        tool = Module(label, path, icon[path] ?? "square.grid.2x2")
    }
    var body: some View {
        Button { open = true } label: {
            HStack(spacing: 11) {
                Glyph(name: tool.icon, color: tool.accent)
                Text(tool.title).font(.subheadline.weight(.medium)).multilineTextAlignment(.leading)
                Spacer(minLength: 2)
                Image(systemName: "chevron.right").font(.caption.weight(.medium)).foregroundStyle(Paint.muted)
            }.frame(minHeight: 50).contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityIdentifier("module" + tool.path).fullScreenCover(isPresented: $open) { NativeDestination(module: tool) }
    }
}

struct SourceButton<Content: View>: View {
    let destination: URL
    @ViewBuilder let label: () -> Content
    @Environment(\.openURL) private var openURL
    @State private var cannotOpen = false

    var body: some View {
        if let link = PublisherLink(destination.absoluteString, allowHTTP: true) {
            Button { openURL(link.url) { accepted in cannotOpen = !accepted } } label: {
                label().frame(minHeight: 44, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint("Open " + link.publisher + " in the browser")
            .contextMenu {
                Button("Open in browser", systemImage: "safari") {
                    openURL(link.url) { accepted in cannotOpen = !accepted }
                }
                ShareLink(item: link.url)
                Button("Copy link", systemImage: "doc.on.doc") { UIPasteboard.general.url = link.url }
            }
            .alert("Couldn’t open the browser", isPresented: $cannotOpen) {
                Button("Copy link") { UIPasteboard.general.url = link.url }
                Button("Cancel", role: .cancel) {}
            }
        } else {
            label().foregroundStyle(Paint.muted)
        }
    }
}
