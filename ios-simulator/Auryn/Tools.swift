import SwiftUI

struct Module: Identifiable {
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
    static let imports = Module("Imports and analysis", "/portfolio", "tray.and.arrow.down", "Files and transactions · owner-only Plaid sandbox", action: "imports")
    static let performance = Module("Performance", "/portfolio", "chart.xyaxis.line", "Benchmarks, SPY and QQQ", action: "Performance")
    static let allocation = Module("Allocation", "/portfolio", "chart.pie", "Weights, exposure and concentration", action: "Allocation")
    static let comparison = Module("Compare companies", "/compare", "rectangle.split.2x1", "Peers, relative performance")
    static let lab = Module("Scenarios", "/research-lab", "chart.line.uptrend.xyaxis", "Analysis and experiments")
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
    @State private var query = ""
    @State private var destination: Module?
    @State private var ticker = ""
    @AppStorage("auryn.tools.pinned") private var pinned = ""
    private var pins: Set<String> { Set(pinned.components(separatedBy: "\n").filter { !$0.isEmpty }) }
    private var groups: [ToolGroup] {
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
        if f.portfolio && !data.demo { quick.append(.imports) }
        if !data.demo && data.access.capabilities?.paperTrading == true {
            quick.append(Module("Paper trading", "/trading", "chart.bar.doc.horizontal", "Practice"))
        }
        let portfolio: [Module] = f.portfolio ? [.allocation] : []
        var all = [ToolGroup(name:"Shortcuts", tools:quick),
                   ToolGroup(name:"Markets", tools:Module.availableMarkets(data)),
                   ToolGroup(name:"Portfolio", tools:portfolio)]
        if !needle.isEmpty {
            let typed = needle.uppercased()
            if data.symbols.contains(typed) && (data.marketEnabled || data.demo) {
                let view = Lens.landing(data,typed)
                let link = Module(typed + " · " + view.rawValue,"study|" + typed + "|" + view.rawValue,view.glyph)
                return [ToolGroup(name:"Company",tools:[link])]
            }
            let symbol = ticker.isEmpty ? (data.symbols.first ?? "") : ticker
            if validTicker(symbol) && (data.demo || data.marketEnabled) {
                let reports = Module.reports(symbol).filter { Lens(route:$0.path.components(separatedBy:"|").last ?? "").allowed(data,symbol) }
                all.append(ToolGroup(name:symbol,tools:reports))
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
            return all.compactMap { group in
                let matches = group.tools.filter {
                    (($0.path.hasPrefix("study|") ? "" : group.name + " ") + $0.title + " " + $0.keywords).localizedCaseInsensitiveContains(needle)
                }
                return matches.isEmpty ? nil : ToolGroup(name:group.name,tools:matches)
            }
        }
        let pool = all.flatMap(\.tools)
        let saved = pool.filter { pins.contains($0.id) }
        var output: [ToolGroup] = []
        if !saved.isEmpty { output.append(ToolGroup(name:"Pinned", tools:saved)) }
        let main = quick.filter { !pins.contains($0.id) }
        if !main.isEmpty { output.append(ToolGroup(name:"Shortcuts", tools:main)) }
        return output
    }
    private func toggle(_ module: Module) {
        var list = pins
        if list.contains(module.id) { list.remove(module.id) } else { list.insert(module.id) }
        pinned = list.sorted().joined(separator:"\n")
    }
    private func tile(_ module: Module, compact: Bool) -> some View {
        let action = pins.contains(module.id) ? "Unpin" : "Pin"
        return Button { destination = module } label: {
            HStack(spacing: 9) {
                if compact { Image(systemName:module.icon).foregroundStyle(module.accent).frame(width:22) }
                else { Glyph(name:module.icon,color:module.accent) }
                Text(module.title).font(.subheadline.weight(.semibold)).multilineTextAlignment(.leading)
                    .fixedSize(horizontal:false, vertical:true)
                Spacer(minLength:0)
            }.padding(.horizontal,10).padding(.vertical,7)
                .frame(maxWidth:.infinity,minHeight:compact ? 48 : 68,alignment:.leading)
                .background(Paint.paper, in:RoundedRectangle(cornerRadius:14))
                .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Paint.hairline, lineWidth:0.5).allowsHitTesting(false))
                .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityIdentifier("tool" + module.id)
            .contextMenu {
                if !module.path.hasPrefix("study|") && ["/discover","/compare","/alerts","/portfolio","/research-lab","/options","/monthly-plan","/trading"].contains(module.path) {
                    Button(action,systemImage:action == "Pin" ? "pin" : "pin.slash") { toggle(module) }
                }
            }
    }
    var body: some View {
        if let destination {
            NativeDestination(module: destination)
        } else {
            library
        }
    }
    private var library: some View {
        NavigationStack {
            ContentPage {
                let sections = groups
                SearchField(term:$query,prompt:"Find a tool, ticker or guide")
                    .onSubmit {
                        let matches = groups.flatMap(\.tools)
                        if !query.isEmpty && matches.count == 1 { destination = matches.first }
                    }
                if sections.isEmpty { ContentUnavailableView.search(text: query) }
                ForEach(sections) { group in
                    let compact = !query.isEmpty
                    if group.name != "Company", group.tools.first?.path.hasPrefix("study|") == true, let data = store.snapshot {
                        Picker("Company", selection:$ticker) {
                            Text(data.symbols.first ?? "").tag("")
                            ForEach(data.symbols.dropFirst(),id:\.self) { Text($0).tag($0) }
                        }.frame(minHeight:44)
                    } else { Kicker(title:group.name) }
                    ResearchColumns(minimum:compact ? 158 : 150) {
                        ForEach(group.tools) { module in tile(module, compact:compact) }
                    }
                }
            }.navigationTitle("Tools").navigationBarTitleDisplayMode(.inline)
                .toolbar { CloseButton() }
                .sensoryFeedback(.selection, trigger:pinned)

        }
    }
}

struct Shortcut: View {
    let module: Module
    let title: String
    @State private var showing = false
    var body: some View {
        Button { showing = true } label: {
            Label(title,systemImage:module.icon).font(.subheadline.weight(.semibold))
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
            case "indexes", "trackers", "insiders", "etfs", "mood": return f.advanced == true
            case "options": return f.options == true
            case "earnings": return f.analysts == true
            default: return true
            }
        }
    }
}

extension Module {
    var accent: Color {
        switch path {
        case "/portfolio", "/compare", "/contact", "/alerts", "/discover", "/monthly-plan": return Paint.green
        case "/audit", "/owner", "/plans", "/pricing", "/changelog": return Paint.amber
        case "/options":
            if ["market", "etfs", "earnings", "mood"].contains(action) { return Paint.green }
            if ["trackers", "summary", "indexes"].contains(action) { return Paint.amber }
            return Paint.violet
        default: return Paint.violet
        }
    }
}

struct ToolStrip: View {
    let tools: [Module]
    @State private var destination: Module?
    @Environment(\.dynamicTypeSize) private var type
    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: type > .large ? 242 : 142), spacing: 10)], spacing: 10) {
            ForEach(tools) { tool in
                Button { destination = tool } label: {
                    VStack(alignment: .leading, spacing: 9) {
                        HStack {
                            Glyph(name: tool.icon, color: tool.accent)
                            Spacer()
                            Image(systemName: "arrow.up.right").font(.caption.weight(.medium)).foregroundStyle(.secondary)
                        }
                        Text(tool.title).font(.subheadline.weight(.semibold))
                            .multilineTextAlignment(.leading).lineLimit(2, reservesSpace: true).minimumScaleFactor(0.85)
                    }.padding(12).frame(maxWidth: .infinity, alignment: .leading)
                        .background(tool.accent.opacity(0.056), in: RoundedRectangle(cornerRadius: 15))
                        .overlay(RoundedRectangle(cornerRadius: 15).strokeBorder(tool.accent.opacity(0.13)))
                }.buttonStyle(.plain)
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
                Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.secondary)
            }.frame(minHeight: 50).contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityIdentifier("module" + tool.path).fullScreenCover(isPresented: $open) { NativeDestination(module: tool) }
    }
}

struct SourceButton<Content: View>: View {
    let destination: URL
    @ViewBuilder let label: () -> Content
    @State private var showing = false
    var body: some View {
        Button { showing = true } label: { label().contentShape(Rectangle()) }.buttonStyle(.plain)
            .accessibilityHint("View and share source address")
            .sheet(isPresented: $showing) {
                NavigationStack {
                    ContentPage {
                        Label("Original source", systemImage: "doc.text.magnifyingglass").font(.headline)
                        Text(destination.host ?? "Publisher").font(.title3.bold())
                        Text(verbatim: destination.absoluteString).font(.footnote).foregroundStyle(.secondary).textSelection(.enabled)
                        ShareLink(item: destination) {
                            Label("Share source", systemImage: "square.and.arrow.up").frame(maxWidth: .infinity, minHeight: 44)
                        }.buttonStyle(.bordered)
                        Button("Copy address", systemImage: "doc.on.doc") {
                            UIPasteboard.general.string = destination.absoluteString
                            showing = false
                        }.buttonStyle(SolidAction())
                    }.toolbar { CloseButton() }
                }.presentationDetents([.medium, .large])
            }
    }
}
