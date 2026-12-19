import SwiftUI
import Charts

struct SearchResponse: Decodable { let results: [Company] }

struct ResearchPage: View {
    @EnvironmentObject private var store: Store
    let data: Snapshot
    @Binding var query: String
    @Binding var focusSearch: Bool
    var finding = false
    @FocusState private var focused: Bool
    @State private var results: [Company] = []
    @State private var working = false
    @State private var submitted: Ticker?
    @State private var pendingSearch = ""
    @State private var resultTerm = ""
    @State private var message: String?
    private var input: String { query.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var saved: [String] {
        data.symbols.filter { input.isEmpty || $0.localizedCaseInsensitiveContains(input) ||
            store.quotes[$0]?.company?.name?.localizedCaseInsensitiveContains(input) == true }
    }

    @AppStorage("firstResearchView") private var preference = ""
    @Environment(\.dynamicTypeSize) private var type
    private var landingChoices: [Lens] {
        [Lens.pace, .atlas, .chart, .technicals].filter { $0.allowed(data, "APP") }
    }
    private var finder: some View {
        SearchField(term: $query, prompt: data.marketEnabled ? "Company, ticker or crypto pair" : "Find a saved symbol")
            .focused($focused)
            .onSubmit {
                let term = input
                guard !term.isEmpty else { return }
                pendingSearch = term
                if saved.contains(term.uppercased()) || resultTerm == term || !data.marketEnabled {
                    openMatch(term)
                }
            }
    }
    private var cover: some View {
        let total = data.symbols.count
        let covered = data.symbols.filter { store.quotes[$0]?.price != nil }.count
        let title = type > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 5)) : AnyLayout(HStackLayout(spacing: 8))
        return PrismPanel(inset: 15, gap: 13) {
            title {
                VStack(alignment: .leading, spacing: 3) {
                    TitleBar(name: "Research")
                    if total > 0 {
                        Text("\(total) saved · \(covered) priced").monospacedDigit()
                            .font(.caption.weight(.medium)).foregroundStyle(Paint.onInk)
                    }
                }.frame(maxWidth: .infinity, alignment: .leading)
                if data.demo || (data.marketEnabled && data.access.features.overview == true) {
                    Shortcut(module: .comparison, title: "Compare").tint(.white)
                        .padding(.horizontal, 12)
                        .background(.white.opacity(0.13), in: Capsule())
                        .overlay(Capsule().strokeBorder(.white.opacity(0.18)).allowsHitTesting(false))
                }
            }
            finder.foregroundStyle(Color.primary).tint(Paint.violet)
        }
    }
    @ViewBuilder private var destinations: some View {
        let options = landingChoices
        if options.count > 1 {
            let selected = Lens.landing(data, "APP", preference: preference.isEmpty ? nil : preference)
            VStack(alignment: .leading, spacing: 6) {
                Kicker(title: "Open companies in")
                let count = type.isAccessibilitySize ? 1 : type >= .xxLarge ? 2 : options.count
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(minimum: 0), spacing: 5), count: count), spacing: 5) {
                    ForEach(options, id: \.self) { item in
                        let chosen = item == selected
                        Button { preference = item.rawValue } label: {
                            Label(item == .technicals ? "Trend" : item.rawValue, systemImage: item.glyph)
                                .font(.caption.bold()).labelStyle(ResearchSymbol())
                                .frame(maxWidth: .infinity, minHeight: 46)
                                .foregroundStyle(chosen ? Color.white : item.accent)
                                .background {
                                    if chosen { RoundedRectangle(cornerRadius: 13).fill(Paint.action) }
                                    else { RoundedRectangle(cornerRadius: 13).fill(Paint.paper) }
                                }
                        }.buttonStyle(.plain).accessibilityAddTraits(chosen ? .isSelected : [])
                    }
                }.sensoryFeedback(.selection, trigger: preference)
                if !data.demo && data.access.limits.research >= 0 && selected != .chart {
                    Caption("This view uses your monthly company allowance.")
                }
            }
        }
    }
    var body: some View {
        ContentPage {
            if finding {
                TitleBar(name: "Search")
                finder
            } else { cover }
            if input.isEmpty && !finding { destinations }
            if working { ProgressView("Finding companies") }
            if let message { Caption(message) }
            if !results.isEmpty {
                SectionTitle("Search results")
                ForEach(results, id: \.symbol) { company in
                    VStack(spacing: 0) {
                        CompanyLine(symbol: company.symbol, subtitle: company.name, row: store.quotes[company.symbol])
                        Divider()
                    }
                }
            }
            if !saved.isEmpty {
                if input.isEmpty && !finding {
                    PaceShelf(data: data, symbols: saved, featured: true)
                    HStack {
                        Text("Saved companies").font(.headline).accessibilityAddTraits(.isHeader)
                        Spacer()
                        Kicker(title: "1M trend", color: Paint.green)
                    }
                    QuoteShelf(symbols: Array(saved.prefix(4)))
                } else { SectionTitle("Your companies") }
                ForEach(input.isEmpty && !finding ? Array(saved.dropFirst(4)) : saved, id: \.self) { symbol in
                    VStack(spacing: 0) {
                        CompanyLine(symbol: symbol, row: store.quotes[symbol])
                        Divider()
                    }
                }
            } else if !working && results.isEmpty && message == nil {
                Caption(input.isEmpty ? "Look up a company to start your research." : "No saved matches.")
            }
        }
        .onAppear { if focusSearch { focused = true; focusSearch = false } }
        .onChange(of: focusSearch) { _, active in
            if active { focused = true; focusSearch = false }
        }
        .navigationDestination(item: $submitted) { match in
            ResearchDetail(data: data, symbol: match.symbol, lens: Lens.landing(data, match.symbol))
        }
        .task(id: input) { await search(input) }
    }

    private func openMatch(_ term: String) {
        guard term == input && term == pendingSearch && !term.isEmpty else { return }
        let candidates = saved + (resultTerm == term ? results.map(\.symbol) : [])
        let exact = candidates.first { $0.caseInsensitiveCompare(term) == .orderedSame }
        pendingSearch = ""
        guard let match = exact ?? (candidates.count == 1 ? candidates.first : nil) else { return }
        focused = false
        submitted = Ticker(symbol: match)
    }
    private func search(_ term: String) async {
        if pendingSearch != term { pendingSearch = "" }
        results = []
        resultTerm = ""
        message = nil
        working = false
        guard data.marketEnabled, !term.isEmpty else { return }
        do {
            try await Task.sleep(for: .milliseconds(350))
            working = true
            let response: SearchResponse = try await store.request("search", ["q": String(term.prefix(60))])
            try Task.checkCancellation()
            guard term == input else { return }
            var seen = Set(saved)
            results = response.results.filter { validTicker($0.symbol) && seen.insert($0.symbol).inserted }
            resultTerm = term
            openMatch(term)
            if results.isEmpty && saved.isEmpty { message = "No matches. Try the ticker or a shorter name." }
        } catch {
            guard !Task.isCancelled, input == term else { return }
            message = failureText(error)
        }
        working = false
    }
}

struct PriceHistory: Decodable {
    struct Point: Decodable, Identifiable {
        let time: String
        let close: Double
        let open, high, low, volume: Double?
        var id: String { time }
    }
    let candles: [Point]
    let range: String
    let source: String
}

private struct Report: Decodable {
    struct Fact: Decodable {
        let metric: String
        let value: Double
        let currency: String?
        let unit: String
        let end: String
        let scope: String
    }
    struct Filing: Decodable { let form: String; let date: String; let url: String }
    struct Evidence: Decodable {
        struct Consensus: Decodable {
            let target, rating, low, high: Double?
            let strongBuy, buy, hold, sell, strongSell: Double?
        }
        struct Owner: Decodable { let name, date: String; let shares, percent, change: Double? }
        struct Insider: Decodable { let name, date, filed, code: String; let change, price: Double? }
        struct Earning: Decodable {
            let date, period: String
            let actual, estimate, surprise: Double?
        }
        struct Forecast: Decodable {
            let date, period, frequency: String
            let currency: String?
            let revenue, revenueLow, revenueHigh, eps, epsLow, epsHigh, analysts: Double?
        }
        let multiples, highlights, ownership: [String: Double?]?
        let insiders: [Insider]?
        let source, reportingCurrency: String?
        let earnings: [Earning]?
        let estimates: [Forecast]?
        let updatedAt: String?
        let consensus: Consensus?
        let holders: [Owner]?
    }
    let company: Company
    let quote: Quote
    let history: [PriceHistory.Point]?
    let historySource: String?
    let facts: [Fact]?
    let filings: [Filing]?
    let evidence: Evidence?
    let retrievedAt: String
    let demo: Bool?
}

struct ResearchDetail: View {
    @EnvironmentObject private var store: Store
    let data: Snapshot
    let symbol: String
    @State private var single: QuoteRow?
    @State private var followError: String?
    @State private var confirmWatch = false
    @State private var loading = false
    @State private var report: Report?
    @State private var problem: String?
    @State var lens: Lens = .chart
    @State private var showingViews = false
    @State private var study: CompanyStudy?
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var edit: Workspace.Position?
    @State private var adding = false

    private var owned: [Workspace.Position] {
        data.workspace.positions.filter { $0.symbol == symbol && $0.assetType != "cash" }
    }
    private var saved: Bool { data.workspace.watchlist.contains { $0.symbol == symbol } }
    private var quote: QuoteRow? {
        let saved = store.quotes[symbol]
        guard let single, single.price != nil else { return saved ?? single }
        if let date = saved?.date, saved?.price != nil, date > (single.date ?? .distantPast) { return saved }
        return single
    }
    private var choices: [Lens] { Lens.allCases.filter { $0.allowed(data, symbol) } }
    private var openModel: (() -> Void)? {
        guard choices.contains(.valuation) else { return nil }
        return { lens = .valuation }
    }
    private var auto: Bool { data.automaticReports }
    private var hasStudy: Bool {
        if [.news, .notes, .ask, .options].contains(lens) { return false }
        return auto || lens != .chart
    }

    var body: some View {
        ScrollViewReader { scroll in
        ContentPage {
            quoteBlock.id("quoteTop")
            if let followError { Caption(followError) }
            if !owned.isEmpty && [.pace,.atlas,.chart,.options,.valuation].contains(lens) {
                VStack(spacing: 0) {
                    ForEach(owned) { item in
                        Button { edit = item } label: {
                            HStack(spacing: 6) {
                                Image(systemName: "briefcase").foregroundStyle(Paint.green)
                                Text(number(item.quantity, digits: 10) + " units")
                                Spacer()
                                Text(item.currency != nil && item.cost > 0 ? "Avg. " + money(item.cost, item.currency ?? "USD", detail: true) : "Cost unavailable")
                                if !data.demo && data.access.preview == nil { Image(systemName: "pencil").foregroundStyle(.secondary) }
                            }.font(.footnote.weight(.medium)).monospacedDigit().padding(.horizontal, 11)
                                .frame(minHeight: 44).contentShape(Rectangle())
                        }.buttonStyle(.plain).disabled(data.demo || data.access.preview != nil).accessibilityHint("Edit holding")
                    }
                }.background(Paint.green.opacity(0.065), in: RoundedRectangle(cornerRadius: 12))
            }
            if data.marketEnabled || data.demo {
                LensBar(list: choices, selection: $lens, showAll: { showingViews = true })
                if !choices.contains(lens) {
                    Caption("This view isn’t available for this account or instrument.")
                } else {
                    researchContent
                }
            } else if lens == .notes { NotesEditor(symbol: symbol) }
            else { Caption("Market data isn’t enabled for this account.") }
        }
        .onChange(of: lens) { _,_ in scroll.scrollTo("quoteTop", anchor: .top) }
        }
        .task(id: hasStudy) {
            if hasStudy && study == nil && choices.contains(lens) { await loadStudy() }
        }
        .navigationTitle(symbol).navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) {
                Button { showingViews = true } label: {
                    VStack(spacing: 1) {
                        Text(symbol).font(.subheadline.bold()).foregroundStyle(.primary)
                        HStack(spacing: 4) {
                            Text(lens.rawValue)
                            Image(systemName: "chevron.down").font(.caption2)
                        }.foregroundStyle(lens.accent).font(.caption.weight(.medium))
                    }.lineLimit(1).minimumScaleFactor(0.75).frame(minHeight: 44)
                }.accessibilityLabel("Switch research view for " + symbol).accessibilityIdentifier("research.views").accessibilityValue(lens.rawValue)
            }
        }
        .toolbar(.visible, for: .navigationBar)
        .toolbar {
            if !data.demo && data.access.preview == nil {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    if data.access.features.portfolio {
                        Button { adding = true } label: { Image(systemName: "plus") }
                            .accessibilityLabel("Add holding")
                    }
                    Button {
                        confirmWatch = true
                    } label: { Image(systemName: saved ? "bookmark.fill" : "bookmark") }
                        .accessibilityLabel(saved ? "Remove from watchlist" : "Save to watchlist")
                        .disabled(store.busy || store.writing)
                }
            }
        }
        .confirmationDialog(saved ? "Remove \(symbol) from your watchlist?" : "Add \(symbol) to your watchlist?",
                            isPresented: $confirmWatch, titleVisibility: .visible) {
            if saved {
                Button("Remove", role: .destructive) { Task { await changeWatch(add: false) } }
            } else {
                Button("Add to watchlist") { Task { await changeWatch(add: true) } }
            }
            Button("Cancel", role: .cancel) {}
        }
        .sheet(isPresented: $showingViews) {
            ResearchMenu(list: choices, selection: $lens)
        }
        .sheet(item: $edit) { PositionEditor(item: $0) }
        .sheet(isPresented: $adding) { PositionEditor(item: nil, initialSymbol: symbol) }
        .task(id: symbol + (hasStudy ? ":report" : ":quote")) {
            if data.marketEnabled && quote == nil && !hasStudy {
                let response: [String: QuoteRow]? = try? await store.request("quotes", ["symbols": symbol])
                if !Task.isCancelled { single = response?[symbol] }
            }
        }
    }

    @ViewBuilder private var quoteBlock: some View {
        if lens == .pace {
            Surface(inset: 12, gap: 6) { masthead(dark: false) }
        } else {
            PrismPanel(inset: 14, gap: 9) {
                masthead(dark: true)
                if let study, [.atlas, .chart, .technicals].contains(lens) {
                    ClosingRange(study: study)
                }
            }
        }
    }

    @ViewBuilder private func masthead(dark: Bool) -> some View {
        let row = quote
        let issuer = row?.company?.name ?? report?.company.name ?? symbol
        let label: Color = dark ? Paint.onInk : .secondary
        let date: String? = row?.price == nil ? nil : stampText(row?.quote?.asOf)
        let provenance: String? = data.demo ? "Sample prices" : ResearchCopy.basis(row?.quote?.source)
        let parts: [String?] = [row?.quote?.stale == true ? "Older" : nil, date, provenance]
        let details = parts.compactMap { $0 }.joined(separator: " · ")
        let layout = textSize >= .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6)) : AnyLayout(HStackLayout(spacing: 10))
        layout {
            HStack(spacing: 9) {
                CompanyMark(symbol: symbol, size: 36)
                    .background(Paint.paper, in: RoundedRectangle(cornerRadius: 11))
                VStack(alignment: .leading, spacing: 2) {
                    Text(issuer).font(.headline).fixedSize(horizontal: false, vertical: true)
                    if let exchange = row?.company?.exchange ?? report?.company.exchange, !exchange.isEmpty {
                        Text(exchange).font(.caption.weight(.medium)).foregroundStyle(label)
                    }
                }.frame(maxWidth: .infinity, alignment: .leading)
            }
            if let row, row.price != nil {
                quotePrice(row, dark: dark)
            } else if loading { ProgressView().tint(label).accessibilityLabel("Reading quote") }
        }
        if !details.isEmpty || (data.marketEnabled && !loading) {
            HStack(spacing: 4) {
                Text(details.isEmpty ? "No verified USD price available" : details)
                    .font(.caption).foregroundStyle(label).fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if study != nil && hasStudy && !data.demo {
                    Button { Task { await loadStudy(force: true) } } label: {
                        Image(systemName: "arrow.clockwise").font(.subheadline.weight(.semibold))
                            .foregroundStyle(label).frame(width: 44, height: 44).contentShape(Rectangle())
                    }.disabled(loading).accessibilityLabel("Refresh report")
                }
            }
        }
    }

    private func quotePrice(_ row: QuoteRow, dark: Bool) -> some View {
        let delta = row.change ?? 0
        let glow = delta == 0 ? Paint.onInk : (delta < 0 ? Paint.rose : Paint.mint)
        let color = dark ? glow : Paint.direction(row.change)
        let large = textSize >= .xLarge
        return VStack(alignment: large ? .leading : .trailing, spacing: 3) {
            Text(row.priceText).font(.system(.title2, design: .rounded, weight: .bold))
                .lineLimit(1).minimumScaleFactor(0.69)
            HStack(spacing: 3) {
                if delta != 0 {
                    Image(systemName: delta > 0 ? "arrow.up.right" : "arrow.down.right").font(.caption2.bold())
                }
                Text(row.change == nil ? "USD" : pct(row.change) + " · USD")
            }.font(.caption.bold()).foregroundStyle(color)
        }.monospacedDigit().layoutPriority(1).accessibilityElement(children: .combine)
    }

    private var chartPanel: some View {
        Surface(inset: 12, gap: 10) {
            HistoryPanel(symbol: symbol, longHistory: data.access.features.longHistory == true,
                         technicals: data.access.features.technicals == true, available: report?.history,
                         historySource: report?.historySource)
            if let study {
                let context = study.model["range"]
                if let sector = context["sector"].string { ValueLine("Sector", sector) }
                if let cap = context["marketCap"].numeric {
                    ValueLine("Market cap", figure(cap,"money",context["currency"].string ?? study.currency))
                    if let date = context["asOf"].string { Caption("As of " + stampText(date)) }
                }
            }
        }
    }
    @ViewBuilder private var researchContent: some View {
        if let problem { RetryLine(message: problem) { Task { await loadStudy(force: true) } } }
        if loading && lens != .chart {
            if study == nil {
                AuroraPanel(tint: lens.accent) {
                    Label(lens.scope, systemImage: lens.glyph).font(.headline)
                    ProgressView("Loading " + symbol).font(.subheadline)
                    HStack {
                        ForEach(0..<3, id: \.self) { _ in
                            RoundedRectangle(cornerRadius: 10).fill(lens.accent.opacity(0.1)).frame(height: 54)
                        }
                    }.accessibilityHidden(true)
                }
            } else { ProgressView("Refreshing") }
        }
        switch lens {
        case .chart:
            let side = sizeClass == .regular && textSize <= .xLarge && data.access.features.overview == true
            let layout = side ? AnyLayout(HStackLayout(alignment: .top, spacing: 20)) : AnyLayout(VStackLayout(alignment: .leading, spacing: 14))
            layout {
                chartPanel.frame(maxWidth: .infinity)
                VStack(alignment: .leading, spacing: 10) {
                    if let study, choices.contains(.atlas) {
                        DecisionHero(study: study)
                        Button("Explore Decision Atlas", systemImage: "arrow.right") { lens = .atlas }.frame(minHeight: 44)
                        if choices.contains(.pace) { Button("View monthly Pace", systemImage: "calendar") { lens = .pace }.frame(minHeight: 44) }
                    } else if loading { ProgressView("Updating research") }
                    else if !auto && choices.contains(.atlas) {
                        Button("Open Decision Atlas") { lens = .atlas }.buttonStyle(SolidAction())
                        Caption("Opening research views uses your plan’s company allowance.")
                    }
                }.frame(maxWidth: .infinity)
            }
        case .news:
            if data.demo { SampleUpdates(symbols: [symbol]) }
            else {
                NewsLab(symbol: symbol)
                ResearchSources(symbol: symbol, lens: lens)
            }
        case .notes: NotesEditor(symbol: symbol)
        case .ask: AskCompany(symbol: symbol)
        case .options: OptionsDesk(symbol: symbol, quote: quote)
        default:
            if let study { lenses(study) }
        }
    }

    @ViewBuilder private func lenses(_ study: CompanyStudy) -> some View {
        switch lens {
        case .atlas:
            DecisionBody(study: study, includeHero: true, openModel: openModel, visible: choices, openView: { lens = $0 })
            if let report {
                DisclosureGroup("Reported data and source records") {
                    AtlasReport(report: report, access: data.access)
                }
            }
        case .pace:
            PaceStudio(study: study, visible: choices, openView: { lens = $0 })
            if study.model["closing"]["last"].numeric != nil {
                Surface(inset: 12) { ClosingRange(study: study, dark: false) }
            }
            PaceDesk(study: study)
            if !data.demo { PaceSignals(symbol:symbol) }
        case .financials: FinancialDesk(study: study, full: data.access.features.financials == true)
        case .valuation: ValuationDesk(study: study)
        case .technicals, .indicators:
            if lens == .technicals { chartPanel }
            IndicatorDesk(overview: lens == .technicals, study: study, advanced: data.access.features.advanced == true)
        case .ownership, .analysts: AnalystDesk(study: study, holders: lens == .ownership)
        default: EmptyView()
        }
        if !data.demo { ResearchSources(symbol: symbol, lens: lens) }
    }

    private func loadStudy(force: Bool = false) async {
        guard !loading, data.marketEnabled || data.demo else { return }
        loading = true
        problem = nil
        defer { loading = false }
        do {
            let result = try await store.study(symbol, refresh: force)
            let decoded = await Task.detached(priority: .userInitiated) {
                (result.source.decode(Report.self), QuoteRow(company: result.source["company"].decode(Company.self),
                                                             quote: result.source["quote"].decode(Quote.self)))
            }.value
            study = result
            report = decoded.0
            let incoming = decoded.1
            if incoming.price != nil, (incoming.date ?? .distantPast) >= (single?.date ?? .distantPast) { single = incoming }
        } catch { if !Task.isCancelled { problem = failureText(error) } }
    }

    private func changeWatch(add: Bool) async {
        followError = nil
        do {
            try await store.save("workspace", values: ["op": add ? "watch" : "unwatch", "symbol": symbol])
            await store.refresh(forcePrices: false)
        } catch { followError = failureText(error) }
    }
}

private struct HistoryPanel: View {
    @EnvironmentObject private var store: Store
    let symbol: String
    let longHistory: Bool
    let technicals: Bool
    let available: [PriceHistory.Point]?
    let historySource: String?
    @State private var pickedRange: String?
    private var ranges: [String] {
        ["1D", "1W", "1M", "3M", "6M", "YTD", "1Y"] + (longHistory ? ["5Y", "ALL"] : [])
    }
    private var range: String {
        let selection = pickedRange ?? store.preferences.chartRange
        return ranges.contains(selection) ? selection : "1M"
    }
    @State private var chart: PriceHistory?
    @State private var error: String?
    @State private var attempt = 0
    @State private var loading = false
    @Environment(\.dynamicTypeSize) private var type
    private func period(_ item: String) -> some View {
        let selected = range == item
        return Button {
            attempt = 0
            pickedRange = item
        } label: {
            Text(item).font(.caption.bold()).monospacedDigit()
                .frame(minWidth: 44, maxWidth: .infinity, minHeight: 44)
                .foregroundStyle(selected ? Color.white : Color.secondary)
                .background {
                    if selected { RoundedRectangle(cornerRadius: 12).fill(Paint.action) }
                }
                .contentShape(Rectangle())
        }.buttonStyle(.plain).id(item)
            .accessibilityIdentifier("chart.range." + item)
            .accessibilityAddTraits(selected ? .isSelected : [])
    }
    private var periods: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 1) {
                ForEach(ranges, id: \.self) { item in period(item) }
            }
            ScrollViewReader { bar in
                ScrollView(.horizontal) {
                    HStack(spacing: 1) {
                        ForEach(ranges, id: \.self) { item in period(item).fixedSize() }
                    }.scrollTargetLayout()
                }.scrollTargetBehavior(.viewAligned).scrollIndicators(.hidden)
                    .onChange(of: range, initial: true) { _, selected in bar.scrollTo(selected, anchor: .center) }
            }
        }.background(Paint.soft.opacity(0.72), in: RoundedRectangle(cornerRadius: 12))
            .sensoryFeedback(.selection, trigger: range)
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            let layout = type >= .xxLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 5)) : AnyLayout(HStackLayout(spacing: 6))
            layout {
                Label("Price history", systemImage: "chart.xyaxis.line").font(.headline)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let chart, let first = chart.candles.first, let last = chart.candles.last, first.close > 0 {
                    HStack(spacing: 6) {
                        Text(chart.range).font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                        DeltaChip(value: (last.close / first.close - 1) * 100)
                    }.accessibilityElement(children: .combine)
                }
            }
            periods
            if let chart, !chart.candles.isEmpty {
                InteractiveHistory(points: chart.candles, overlays: technicals).id(symbol + chart.range)
                if let basis = ResearchCopy.basis(chart.source) { Caption(basis) }
                if technicals {
                    if ["1Y", "5Y"].contains(chart.range) {
                        ChartMetrics(chart: chart)
                    } else {
                        Button("1Y moving averages and momentum", systemImage: "chart.line.uptrend.xyaxis") { attempt = 0; pickedRange = "1Y" }.font(.footnote.weight(.semibold)).frame(minHeight: 44)
                    }
                }
                DisclosureGroup("Dates and values") {
                    LazyVStack(spacing: 5) {
                        ForEach(chart.candles.reversed()) { point in
                            ValueLine(stampText(point.time), number(point.close, digits: 6))
                        }
                    }
                }.font(.subheadline)
            } else if loading { ProgressView("Loading chart").frame(maxWidth: .infinity, minHeight: 180) }
            if loading && chart != nil { ProgressView("Updating chart") }
            if let error { RetryLine(message: error) { attempt += 1 } }
        }.task(id: symbol + range + String(attempt) + (range == "ALL" && available != nil ? "-ready" : "")) {
            loading = true
            error = nil
            let requested = range
            if chart?.range != requested { chart = nil }
            do {
                if requested == "ALL" {
                    if let available, !available.isEmpty, longHistory {
                        chart = PriceHistory(candles: available, range: requested, source: historySource ?? "Atlas history")
                    } else {
                        self.error = "Load Atlas for this company first to inspect all available dates."
                    }
                } else {
                    let base = requested == "3M" ? "6M" : (requested == "YTD" ? "1Y" : requested)
                    let result = try await store.history(symbol: symbol, range: base, force: attempt > 0)
                    try Task.checkCancellation()
                    chart = try result.window(requested)
                }
            } catch {
                if Task.isCancelled { return }
                self.error = "\(requested) chart unavailable."
            }
            loading = false
        }
    }
}

private extension PriceHistory {
    func window(_ requested: String) throws -> PriceHistory {
        if requested == range { return self }
        guard let last = parseStamp(candles.last?.time) else { throw RequestFailure(code: 503) }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        let start: Date
        if requested == "YTD", let interval = calendar.dateInterval(of: .year, for: last) {
            start = interval.start
        } else if requested == "3M" {
            start = last.addingTimeInterval(-92 * 86400)
        } else { throw RequestFailure(code: 503) }
        let subset = candles.filter { (parseStamp($0.time) ?? .distantPast) >= start }
        guard !subset.isEmpty else { throw RequestFailure(code: 503) }
        return PriceHistory(candles: subset, range: requested, source: source)
    }
}

private struct AtlasReport: View {
    @State private var metrics = false
    let report: Report
    let access: Access
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let sector = report.company.sector { Caption(sector) }
            if let about = report.company.description, !about.isEmpty {
                DisclosureGroup("Business overview") { Text(about).font(.subheadline).padding(.top, 8) }
            }
            Button { metrics = true } label: {
                Label("Browse company metrics", systemImage: "list.bullet.rectangle")
                    .font(.subheadline.weight(.semibold)).frame(minHeight: 44)
            }.sheet(isPresented: $metrics) { MetricLibrary(report: report, access: access) }
            SectionTitle("Annual financials")
            if facts.isEmpty { Caption("Annual figures unavailable.") }
            ForEach(facts.indices, id: \.self) { i in
                let fact = facts[i]
                ValueLine(metric(fact.metric), number(fact.value, digits: 4) + " " + (fact.currency ?? fact.unit))
                Caption("Period ended " + fact.end)
            }
            if access.features.financials == true, let records = report.facts, !records.isEmpty {
                StatementHistory(records: records)
            }
            if let evidence = report.evidence {
                ResearchEvidence(evidence: evidence, access: access)
            }
            if access.features.analysts == true, let consensus = report.evidence?.consensus {
                SectionTitle("Analyst coverage")
                if let target = consensus.target, target > 0 {
                    ValueLine("Consensus target", number(target) + " " + (report.quote.currency ?? ""))
                }
                ValueLine("Low / high target", count(consensus.low) + " / " + count(consensus.high))
                ValueLine("Consensus rating", count(consensus.rating))
                ValueLine("Strong buy", count(consensus.strongBuy))
                ValueLine("Buy", count(consensus.buy))
                ValueLine("Hold", count(consensus.hold))
                ValueLine("Sell", count(consensus.sell))
                ValueLine("Strong sell", count(consensus.strongSell))
                Caption("Dataset updated " + stampText(report.evidence?.updatedAt))
            }
            if access.features.business == true, let holders = report.evidence?.holders, !holders.isEmpty {
                SectionTitle("Institutional holders")
                ForEach(holders.indices, id: \.self) { i in
                    let owner = holders[i]
                    ValueLine(owner.name, owner.shares.map { number($0) + " shares" } ?? "—")
                    let share = owner.percent.map { number($0, digits: 3) + "% held" }
                    let delta = owner.change.map { pct($0) + " change" }
                    Caption([owner.date, share, delta].compactMap { $0 }.joined(separator: " · "))
                }
            }
            if let filings = report.filings, !filings.isEmpty {
                SectionTitle("Filings")
                ForEach(filings.indices, id: \.self) { i in
                    let item = filings[i]
                    if let url = URL(string: item.url), url.scheme == "https" {
                        SourceButton(destination: url) { Text(item.form + " · " + item.date) }.frame(minHeight: 44)
                    }
                }
            }
            Caption("Retrieved " + stampText(report.retrievedAt))
        }
    }
    private func count(_ value: Double?) -> String { value.map { number($0) } ?? "—" }
    private var facts: [Report.Fact] {
        let annual = (report.facts ?? []).filter { $0.scope == "annual" }
        return ["revenue", "grossProfit", "netIncome", "operatingCashFlow", "capex", "eps"].compactMap { key in
            annual.filter { $0.metric == key }.max { $0.end < $1.end }
        }
    }
}

private struct ChartMetrics: View {
    let chart: PriceHistory
    var body: some View {
        DisclosureGroup("Technicals") {
            VStack(alignment: .leading, spacing: 6) {
                let points = chart.candles
                let closes = points.map(\.close)
                Caption("Based on \(points.count) observations in the \(chart.range) chart. The latest bar can still change.")
                if let low = closes.min(), let high = closes.max() {
                    ValueLine("Closing range", number(low, digits: 5) + " – " + number(high, digits: 5))
                }
                ForEach([20, 50, 200], id: \.self) { period in
                    if closes.count >= period {
                        let average = closes.suffix(period).reduce(0.0, +) / Double(period)
                        ValueLine("\(period)-bar average", number(average, digits: 5))
                    }
                }
                if closes.count >= 61, let latest = closes.last {
                    let prior = closes[closes.count - 61]
                    if prior > 0 { ValueLine("60-bar momentum", pct((latest / prior - 1) * 100)) }
                }
                if let volume = points.last?.volume, volume > 0 {
                    let volumes = points.dropLast().suffix(20).compactMap(\.volume).filter { $0 > 0 }
                    if volumes.count == 20 {
                        let average = volumes.reduce(0.0, +) / 20
                        ValueLine("Volume vs. previous 20 bars", number(volume / average) + "×")
                    }
                }
            }.padding(.top, 8)
        }.font(.subheadline)
    }
}

private func metric(_ key: String) -> String {
    if key == "eps" { return "EPS" }
    if key == "capex" { return "Capital spending" }
    let spaced = key.replacingOccurrences(of: "([a-z])([A-Z])", with: "$1 $2", options: .regularExpression)
    return spaced.prefix(1).uppercased() + spaced.dropFirst().lowercased()
}

private struct StatementHistory: View {
    let records: [Report.Fact]
    @State private var key = ""
    private var fields: [String] { Set(records.map(\.metric)).sorted() }
    private var choice: String { fields.contains(key) ? key : (fields.contains("revenue") ? "revenue" : (fields.first ?? "")) }
    private var rows: [Report.Fact] {
        records.filter { $0.metric == choice }.sorted { $0.end > $1.end }
    }
    var body: some View {
        DisclosureGroup("Statement history") {
            VStack(alignment: .leading, spacing: 5) {
                Picker("Metric", selection: Binding(get: { choice }, set: { key = $0 })) {
                    ForEach(fields, id: \.self) { name in Text(metric(name)).tag(name) }
                }.pickerStyle(.menu)
                let selected = rows
                ForEach(selected.indices, id: \.self) { i in
                    let item = selected[i]
                    let suffix = item.currency ?? item.unit
                    ValueLine(item.end + " · " + item.scope, number(item.value, digits: 5) + " " + suffix)
                }
            }
        }.font(.subheadline)
    }
}

private struct ResearchEvidence: View {
    let evidence: Report.Evidence
    let access: Access
    private var labels: [String: String] { [
        "TrailingPE": "Trailing P/E", "ForwardPE": "Forward P/E", "PriceSalesTTM": "Price / sales",
        "PriceBookMRQ": "Price / book", "EnterpriseValueRevenue": "EV / revenue", "EnterpriseValueEbitda": "EV / EBITDA"
    ] }

    var body: some View {
        if access.features.value == true, let multiples = evidence.multiples, !multiples.isEmpty {
            DisclosureGroup("Valuation multiples") {
                VStack(spacing: 5) {
                    ForEach(labels.keys.sorted(), id: \.self) { key in
                        let observation: Double? = multiples[key] ?? nil
                        ValueLine(labels[key] ?? key, observation.map { number($0) + "×" } ?? "—")
                    }
                    Caption("Dataset updated " + stampText(evidence.updatedAt))
                }
            }.font(.subheadline)
        }
        if access.features.analysts == true {
            if let earnings = evidence.earnings, !earnings.isEmpty {
                DisclosureGroup("Earnings and surprises") {
                    ForEach(earnings.indices, id: \.self) { index in
                        let row = earnings[index]
                        VStack(alignment: .leading, spacing: 3) {
                            Divider()
                            Caption(row.date + (row.period.isEmpty ? "" : " · Period ending " + row.period))
                            ValueLine("EPS / estimate", display(row.actual) + " / " + display(row.estimate))
                            ValueLine("Surprise", pct(row.surprise))
                        }
                    }
                }.font(.subheadline)
            }
            if let estimates = evidence.estimates, !estimates.isEmpty {
                DisclosureGroup("Analyst estimates") {
                    ForEach(estimates.indices, id: \.self) { index in
                        let row = estimates[index]
                        VStack(alignment: .leading, spacing: 3) {
                            Divider()
                            Caption(row.frequency + " · " + row.date + " · " + (row.currency ?? "Currency unavailable"))
                            ValueLine("Revenue", display(row.revenue))
                            ValueLine("Revenue low / high", display(row.revenueLow) + " / " + display(row.revenueHigh))
                            ValueLine("EPS", display(row.eps))
                            ValueLine("EPS low / high", display(row.epsLow) + " / " + display(row.epsHigh))
                            ValueLine("Analysts", display(row.analysts))
                        }
                    }
                }.font(.subheadline)
            }
        }
    }
    private func display(_ n: Double?) -> String { n.map { number($0, digits: 4) } ?? "—" }
}

private struct MetricLibrary: View {
    let report: Report
    let access: Access
    @State private var search = ""
    private let percentage: Set<String> = [
        "QuarterlyRevenueGrowthYOY", "QuarterlyEarningsGrowthYOY", "ProfitMargin",
        "OperatingMarginTTM", "ReturnOnAssetsTTM", "ReturnOnEquityTTM", "DividendYield"
    ]
    private let displayNames = [
        "RevenueTTM": "Revenue · TTM", "DilutedEpsTTM": "Diluted EPS · TTM",
        "GrossProfitTTM": "Gross profit · TTM", "QuarterlyRevenueGrowthYOY": "Quarterly revenue growth · YoY",
        "QuarterlyEarningsGrowthYOY": "Quarterly earnings growth · YoY", "OperatingMarginTTM": "Operating margin · TTM",
        "ReturnOnAssetsTTM": "Return on assets · TTM", "ReturnOnEquityTTM": "Return on equity · TTM",
        "EBITDA": "EBITDA", "TrailingPE": "Trailing P/E", "ForwardPE": "Forward P/E",
        "PriceSalesTTM": "Price / sales", "PriceBookMRQ": "Price / book",
        "EnterpriseValueRevenue": "EV / revenue", "EnterpriseValueEbitda": "EV / EBITDA",
        "institutions": "Institutional ownership", "insiders": "Insider ownership",
        "float": "Public float", "outstanding": "Shares outstanding"
    ]
    private func label(_ key: String) -> String { displayNames[key] ?? metric(key) }
    private func match(_ key: String) -> Bool {
        search.isEmpty || (key + " " + label(key)).localizedCaseInsensitiveContains(search)
    }
    private func value(_ amount: Double?, key: String, section: String) -> String {
        guard let amount, amount.isFinite else { return "—" }
        if percentage.contains(key) { return number(100 * amount) + "%" }
        if ["institutions", "insiders"].contains(key) { return number(amount) + "%" }
        if ["float", "outstanding"].contains(key) { return number(amount) + " shares" }
        if section == "Valuation", key != "EnterpriseValue" { return number(amount, digits: 3) + "×" }
        return number(amount, digits: 4)
    }
    @ViewBuilder private func rows(_ title: String, _ data: [String: Double?]?) -> some View {
        if let data {
            let found = data.keys.filter { match($0) }.sorted { label($0) < label($1) }
            if !found.isEmpty {
                Section(title) {
                    ForEach(found, id: \.self) { key in
                        ValueLine(label(key), value(data[key] ?? nil, key: key, section: title))
                    }
                }
            }
        }
    }
    @ViewBuilder private var statements: some View {
        if access.features.financials == true, let items = report.facts {
            let groups = Dictionary(grouping: items, by: \.metric)
            let names = groups.keys.filter { match($0) }.sorted()
            if !names.isEmpty {
                Section("Statement history") {
                    ForEach(names, id: \.self) { name in
                        let history = (groups[name] ?? []).sorted { $0.end > $1.end }
                        DisclosureGroup(label(name)) {
                            ForEach(history.indices, id: \.self) { i in
                                let fact = history[i]
                                ValueLine(fact.end + " · " + fact.scope,
                                          number(fact.value, digits: 6) + " " + (fact.currency ?? fact.unit))
                            }
                        }
                    }
                }
            }
        }
    }
    @ViewBuilder private var insiders: some View {
        if access.features.business == true || access.features.advanced == true,
           let trades = report.evidence?.insiders {
            let filtered = trades.filter { match("Insider transactions " + $0.name) }
            if !filtered.isEmpty {
                Section("Insider transactions") {
                    ForEach(filtered.indices, id: \.self) { i in
                        let trade = filtered[i]
                        VStack(alignment: .leading, spacing: 4) {
                            Text(trade.name).font(.subheadline.weight(.medium))
                            Caption(trade.date + " · Code " + trade.code + " · Filed " + trade.filed)
                            if let amount = trade.change { ValueLine("Shares", number(amount)) }
                            if let price = trade.price { ValueLine("Price", number(price, digits: 5)) }
                        }
                    }
                }
            }
        }
    }
    var body: some View {
        NavigationStack {
            List {
                let evidence = report.evidence
                Section {
                    Caption("Updated " + stampText(evidence?.updatedAt ?? report.retrievedAt))
                    Caption("Reported in " +
                            (evidence?.reportingCurrency ?? "unavailable") + ". A dash means no observation.")
                }
                rows("Highlights", evidence?.highlights)
                if access.features.value == true { rows("Valuation", evidence?.multiples) }
                if access.features.business == true || access.features.advanced == true { rows("Ownership", evidence?.ownership) }
                statements
                insiders
            }
            .navigationTitle(report.company.symbol + " metrics")
            .navigationBarTitleDisplayMode(.inline)
            .searchable(text: $search, prompt: "Search names, metrics or insiders")
            .toolbar { CloseButton() }
        }
    }
}
