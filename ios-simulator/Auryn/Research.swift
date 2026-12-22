import SwiftUI
import Charts
import Observation

struct SearchResponse: Decodable { let results: [Company] }

private struct CompareControl: ButtonStyle {
    func makeBody(configuration: ButtonStyleConfiguration) -> some View {
        configuration.label.foregroundStyle(Paint.violet)
            .padding(.horizontal, 12).contentShape(Capsule())
            .aurynGlass(cornerRadius: 22, interactive: true)
            .opacity(configuration.isPressed ? 0.75 : 1)
    }
}

// Keep aggregate quote observation in the small coverage label. Scrolling
// through saved companies only needs per-symbol updates in the visible rows.
private struct ResearchCoverage: View {
    @EnvironmentObject private var store: Store
    let symbols: [String]
    var body: some View {
        let rows = store.quotes
        let covered = symbols.reduce(0) { $0 + (rows[$1]?.price == nil ? 0 : 1) }
        Text("\(symbols.count) saved · \(covered) priced").monospacedDigit()
            .font(.caption).foregroundStyle(Paint.muted)
    }
}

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
        let term = input
        let symbols = data.symbols
        guard !term.isEmpty else { return symbols }
        return symbols.filter { $0.localizedCaseInsensitiveContains(term) ||
            store.quote(for: $0)?.company?.name?.localizedCaseInsensitiveContains(term) == true }
    }

    @Environment(\.dynamicTypeSize) private var type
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
        let symbols = data.symbols
        return VStack(alignment: .leading, spacing: 9) {
            DeskHeading(title: "Research")
            if !symbols.isEmpty { ResearchCoverage(symbols: symbols) }
            HStack(spacing: 8) {
                finder.tint(Paint.violet)
                if data.demo || (data.marketEnabled && data.access.features.overview == true) {
                    Shortcut(module: .comparison, title: "Compare").labelStyle(.iconOnly)
                        .accessibilityLabel("Compare").aurynGlass(cornerRadius: 22)
                }
            }
        }
    }
    var body: some View {
        let matches = saved
        let visible = resultTerm == input ? results : []
        ContentPage {
            if finding { finder } else { cover }
            if input.isEmpty && !finding { LandingSelector(data: data) }
            // Keep saved matches in place when the remote results arrive.
            if !matches.isEmpty {
                if input.isEmpty && !finding {
                    SavedCompanies(data: data, symbols: matches)
                } else {
                    SectionTitle("Saved companies")
                    ForEach(matches, id: \.self) { symbol in
                        VStack(spacing: 0) {
                            CompanyLine(symbol: symbol, row: store.quote(for: symbol))
                            Divider()
                        }
                    }
                }
            }
            if working { WaitingLine("Finding companies") }
            if let message { Caption(message) }
            if !visible.isEmpty {
                SectionTitle("Search results")
                ForEach(visible, id: \.symbol) { company in
                    VStack(spacing: 0) {
                        CompanyLine(symbol: company.symbol, subtitle: company.name, row: store.quote(for: company.symbol))
                        Divider()
                    }
                }
            } else if matches.isEmpty && !working && message == nil && (input.isEmpty || !data.marketEnabled) {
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
            try await Task.sleep(for: .milliseconds(240))
            guard input == term else { return }
            working = true
            let response: SearchResponse = try await store.request("search", ["q": String(term.prefix(60))])
            try Task.checkCancellation()
            guard term == input else { return }
            var seen = Set(saved)
            let unsupported = response.results.contains { $0.symbol == term.uppercased() && !researchTicker($0.symbol) }
            results = response.results.filter { researchTicker($0.symbol) && seen.insert($0.symbol).inserted }
            resultTerm = term
            if unsupported {
                pendingSearch = ""
                message = "This listing is outside the research provider’s coverage."
                working = false
                return
            }
            openMatch(term)
            if results.isEmpty && saved.isEmpty { message = "No matches. Try the ticker or a shorter name." }
        } catch {
            guard !Task.isCancelled, input == term else { return }
            message = failureText(error)
        }
        working = false
    }
}


// Keep the quote, Pace and dated trend on the same company row. The chart
// requests are lazy, and the separate Pace scan respects metered accounts.
private struct SavedCompanies: View {
    @EnvironmentObject private var store: Store
    let data: Snapshot
    let symbols: [String]
    @State private var count = 6
    @State private var retry = 0
    @State private var failures = Set<String>()
    @State private var loading = false
    private var batch: [String] { Array(symbols.prefix(count)) }
    private var scan: [String] {
        guard data.automaticReports, data.access.features.technicals == true else { return [] }
        return batch
    }

    var body: some View {
        Surface(inset: 14, gap: 0) {
            HStack {
                Text("Saved companies").font(.body.weight(.medium)).foregroundStyle(Paint.ink)
                Spacer(minLength: 6)
                if loading { ActivityMark() }
                Text("\(batch.count) of \(symbols.count)").font(.caption).foregroundStyle(Paint.muted)
            }.padding(.bottom, 7)
            LazyVStack(spacing: 0) {
                ForEach(batch, id: \.self) { symbol in
                    VStack(spacing: 0) {
                        Divider()
                        SavedResearchRow(data: data, symbol: symbol)
                    }
                }
            }
            if !loading && !failures.isEmpty {
                Button("Retry \(failures.count) missing Pace readings") { retry += 1 }
                    .font(.footnote.weight(.medium)).frame(minHeight: 44)
            }
            if count < symbols.count {
                Divider()
                Button("Show next \(min(6, symbols.count-count))") { count += 6 }
                    .font(.subheadline.weight(.medium)).frame(maxWidth: .infinity, minHeight: 44)
            }
        }
        .task(id: scan.joined(separator: ",") + String(retry)) {
            guard !scan.isEmpty else { loading = false; failures = []; return }
            loading = true
            let failed = await store.scanPace(scan, sample: data.demo)
            if !Task.isCancelled { failures = failed; loading = false }
        }
    }
}

private struct SavedResearchRow: View {
    @Environment(\.timeZone) private var quoteZone
    @EnvironmentObject private var store: Store
    @Environment(\.dynamicTypeSize) private var textSize
    let data: Snapshot
    let symbol: String
    @State private var trend: [StudyPoint] = []
    private var reading: Datum {
        let held = data.workspace.positions.contains { $0.symbol == symbol && $0.assetType != "cash" }
        guard let cached = store.paceRows[symbol], Date().timeIntervalSince(cached.0) < 300 else { return .empty }
        return cached.1[held ? "signal" : "entrySignal"]
    }

    var body: some View {
        let row = store.quote(for: symbol)
        let stacked = textSize > .xxLarge
        let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6)) : AnyLayout(HStackLayout(spacing: 10))
        NavigationLink(value: Ticker(symbol: symbol)) {
            VStack(alignment: .leading, spacing: 5) {
                layout {
                    HStack(spacing: 9) {
                        CompanyMark(symbol: symbol, size: 31)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(symbol).font(.subheadline.weight(.medium)).foregroundStyle(Paint.ink)
                            if let name = row?.company?.name {
                                Text(name).font(.caption).foregroundStyle(Paint.muted).lineLimit(2)
                            }
                        }
                    }.frame(maxWidth: .infinity, alignment: .leading)
                    if let row, row.price != nil {
                        VStack(alignment: stacked ? .leading : .trailing, spacing: 3) {
                            ReadingValue(value: row.priceText).font(.subheadline.weight(.medium)).monospacedDigit()
                            if let change = row.dayMove(symbol: symbol) {
                                Change(value: change).font(.caption.weight(.medium))
                            }
                        }.layoutPriority(1)
                    }
                }
                layout {
                    let signal = reading
                    if let code = signal["view"]["code"].string, signal["view"]["rawLevel"].numeric != nil {
                        let ink = zoneInk(signal["view"]["rawLevel"].text)
                        HStack(spacing: 5) {
                            PaceGem(color: ink).frame(width: 12, height: 12)
                            Text(code).fontWeight(.medium).fixedSize()
                            if signal["action"].string != nil {
                                Text(store.scanGuidance(symbol, signal: signal)).foregroundStyle(Paint.ink)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                        }.font(.caption).foregroundStyle(ink).multilineTextAlignment(.leading)
                            .accessibilityElement(children: .combine).accessibilityHint("Monthly Pace")
                    }
                    if let row, row.date != nil {
                        Text(row.caption(at: Date(), symbol: symbol, timeZone: quoteZone))
                            .font(.caption2).foregroundStyle(Paint.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if !stacked { Spacer(minLength: 0) }
                    if !stacked, let first = trend.first, let last = trend.last, trend.count > 1 {
                        Spark(series: trend, color: Paint.direction(last.value-first.value), height: 24)
                            .frame(width: 82).allowsHitTesting(false)
                    }
                }
            }.padding(.vertical, 10).contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityIdentifier("pace." + symbol)
            .accessibilityHint("Opens company research")
            .task(id: stacked ? nil : symbol) {
                guard !stacked, data.marketEnabled || data.demo else { return }
                // Skip speculative network requests for rows that fly past
                // while scrolling. Cached rows and the sample open immediately.
                if store.historyStamp(symbol: symbol, range: "1M") == nil {
                    do { try await Task.sleep(for: .milliseconds(110)) }
                    catch { return }
                }
                guard !Task.isCancelled,
                      let series = try? await store.history(symbol: symbol, range: "1M", force: false),
                      !Task.isCancelled else { return }
                trend = series.candles.map { StudyPoint(date: $0.time, value: $0.close) }
            }
    }
}

extension Store {
    // The scan endpoint allows up to two companies per request.
    func scanPace(_ names: [String], sample: Bool) async -> Set<String> {
        let epoch = generation
        let pending = names.filter { name in
            guard researchTicker(name) else { return false }
            guard let hit = paceRows[name] else { return true }
            return !(0..<300).contains(Date().timeIntervalSince(hit.0))
        }
        var failed = Set(names.filter { !researchTicker($0) })
        for index in stride(from: 0, to: pending.count, by: 2) {
            let chunk = Array(pending.dropFirst(index).prefix(2))
            let response: Datum?
            do {
                try Task.checkCancellation()
                if sample {
                    var values: [String: Any] = [:]
                    for symbol in chunk {
                        let report = try await study(symbol)
                        let edge = report.atlas["edge"]
                        let labels = report.atlas["decision"]["actionLabels"]
                        var entry: [String: Any] = ["periods": edge["pacePeriods"].raw,
                            "view": edge["pacePresentation"].raw]
                        var held = entry
                        entry["action"] = labels["entry"].raw
                        held["action"] = labels["holding"].raw
                        values[symbol] = ["entrySignal": entry, "signal": held]
                    }
                    response = Datum(values)
                } else {
                    response = try await readReport("pace-scan", ["symbols": chunk.joined(separator: ",")])
                }
            } catch { response = nil }
            guard !Task.isCancelled, generation == epoch else { return [] }
            // A fresh quote only invalidates views displaying that symbol.
            let received = Date()
            for name in chunk {
                if let row = response?[name], !row["signal"].missing {
                    paceRows[name] = (received, row)
                } else {
                    failed.insert(name)
                    paceRows[name] = nil
                }
            }
        }
        return failed
    }
}


struct PriceHistory: Decodable, Sendable {
    struct Point: Decodable, Identifiable, Sendable, Equatable {
        let time: String
        let close: Double
        let open, high, low, volume: Double?
        var id: String { time }
    }
    let candles: [Point]
    let range: String
    let source: String
}

extension Lens {
    func needsStudy(automatic: Bool, wantsHistory: Bool) -> Bool {
        switch self {
        case .news, .notes, .options: return false
        case .chart: return automatic || wantsHistory
        default: return true
        }
    }
}

// Changing lenses replaces the vertical scroll view to reset its offset.
// Keep one immutable chart outside that viewport, keyed to its input series.
// That preserves the period across Chart and Technicals without keeping a
// second report screen alive, or extending the lifetime of a cached quote.
@MainActor @Observable final class ResearchChartState {
    private var selection: (symbol: String, range: String)?
    @ObservationIgnored private var cached: (symbol: String, stamp: Date, chart: PriceHistory)?

    func select(_ period: String, for symbol: String) {
        selection = (symbol, period)
    }

    func period(for symbol: String) -> String? {
        selection?.symbol == symbol ? selection?.range : nil
    }

    func remember(_ chart: PriceHistory, for symbol: String, stamp: Date?) {
        guard let stamp, !chart.candles.isEmpty else { return }
        cached = (symbol, stamp, chart)
    }

    func restore(_ symbol: String, range: String, stamp: Date?) -> PriceHistory? {
        guard let cached, cached.symbol == symbol, cached.chart.range == range,
              let stamp, cached.stamp == stamp else { return nil }
        return cached.chart
    }
}

// Keep per-ticker observation inside the price strip. A new quote should
// not reconstruct the chart, filings and open disclosures below it.
private struct ResearchQuoteRegion<Content: View>: View {
    @EnvironmentObject private var store: Store
    let symbol: String
    // The disclosure belongs to the current viewport. New symbols and lenses
    // start closed, and a tap never invalidates all of the report sections.
    @State private var expanded = false
    let render: (QuoteRow?, Binding<Bool>) -> Content
    var body: some View {
        render(store.researchPrice(symbol), $expanded)
    }
}

struct ResearchDetail: View {
    @Environment(\.timeZone) private var quoteZone
    @EnvironmentObject private var store: Store
    @Environment(\.scenePhase) private var scene
    let data: Snapshot
    let symbol: String
    @State private var single: QuoteRow?
    @State private var quoteSymbol: String?
    @State private var quoteAttempt = 0
    @State private var completedAttempt = 0
    @State private var requestingQuote = false
    @State private var quoteRequestID = UUID()
    @State private var attemptedQuote: String?
    @State private var followError: String?
    @State private var confirmWatch = false
    @State private var loading = false
    @State private var problem: String?
    @State var lens: Lens = .chart
    var initialAsk: String = ""
    @State private var previousLens: Lens?
    @State private var showingViews = false
    @State private var showingPace = false
    @State private var wantsHistory = false
    @State private var chartState = ResearchChartState()
    @State private var currentStudy: CompanyStudy?
    @State private var lastStudyKey = ""
    private var study: CompanyStudy? {
        lastStudyKey == studyKey && currentStudy?.symbol == symbol ? currentStudy : nil
    }
    @State private var studyRequest = UUID()
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var edit: Workspace.Position?
    @State private var adding = false

    @AppStorage("auryn.hideTotals") private var maskedPosition = false
    private var owned: [Workspace.Position] {
        data.workspace.positions.filter { $0.symbol == symbol && $0.assetType != "cash" }
    }
    private var saved: Bool { data.workspace.watchlist.contains { $0.symbol == symbol } }
    private var quote: QuoteRow? { preferredQuote(store.researchPrice(symbol)) }
    private func preferredQuote(_ saved: QuoteRow?) -> QuoteRow? {
        QuoteSelection.preferred(saved, quoteSymbol == symbol ? single : nil, for: symbol)
    }
    private var quoteRequestKey: String {
        guard scene == .active, data.marketEnabled else { return "" }
        return store.generation.uuidString + "|" + symbol + "|" + String(quoteAttempt)
    }
    @ViewBuilder private func reportButtons(_ study: CompanyStudy) -> some View {
        ForEach(["Brief PDF","Research PDF"],id: \.self) { name in
            PDFAction(onlineSymbol: name == "Research PDF" && !data.demo && !symbol.contains("/") ? symbol : nil, title:name) {
                ResearchPages.company(study, allowed:Set(choices.map { $0.rawValue }),full:name == "Research PDF",sample:data.demo)
            }
        }
    }
    private var choices: [Lens] {
        guard data.marketEnabled || data.demo else { return [.notes] }
        return Lens.allCases.filter { $0.allowed(data, symbol) }
    }
    private var reportRequestKey: String {
        // Never restart an in-flight report for another view of the same
        // company. A route that lost access must not strand the next view.
        let needsReport = hasStudy && lens.allowed(data, symbol) && (data.marketEnabled || data.demo)
        return studyKey + (needsReport ? ":report" : ":standalone")
    }
    private var openModel: (() -> Void)? {
        guard choices.contains(.valuation) else { return nil }
        return { lens = .valuation }
    }
    private var auto: Bool { data.automaticReports }
    private var studyKey: String {
        let held = data.workspace.positions.contains { $0.symbol == symbol && $0.assetType != "cash" }
        return store.generation.uuidString + ":" + symbol + (held ? ":held" : ":entry")
    }
    private var hasStudy: Bool {
        lens.needsStudy(automatic: auto, wantsHistory: wantsHistory)
    }

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        researchScroll
            .onChange(of:lens) { old,new in
                if old != new { previousLens = old }
            }
            .navigationTitle(symbol).navigationBarTitleDisplayMode(.inline)
            .toolbar(.visible, for: .navigationBar)
            .toolbarBackground(.automatic, for: .navigationBar, .tabBar)
            .toolbar { researchToolbar }
            .onChange(of: choices, initial: true) { _, available in
                if !available.contains(lens) { lens = available.contains(.chart) ? .chart : .notes }
            }
            .task(id: reportRequestKey) { await synchronizeStudy() }
            .task(id: quoteRequestKey) { await monitorQuote() }
            .task(id: symbol) { if data.marketEnabled { await store.fetchMarks([symbol]) } }
            .confirmationDialog("Remove \(symbol) from your watchlist?",
                                isPresented: $confirmWatch, titleVisibility: .visible) {
                Button("Remove", role: .destructive) { Task { await changeWatch(add: false) } }
                Button("Cancel", role: .cancel) {}
            }
            .sheet(isPresented: $showingViews) {
                ResearchMenu(list: choices, selection: $lens)
                    .presentationDetents([.large]).presentationDragIndicator(.visible)
            }
            .sheet(item: $edit) { PositionEditor(item: $0) }
            .sheet(isPresented: $adding) { PositionEditor(item: nil, initialSymbol: symbol) }
    }

    private var researchScroll: some View {
        VStack(spacing: 0) {
            if choices.count > 1 {
                LensBar(list: choices, selection: $lens, showAll: { showingViews = true }, previous: previousLens)
                    .frame(maxWidth: 900).padding(.horizontal, 16)
                    .frame(maxWidth: .infinity).padding(.vertical, 5)
            }
            reportViewport
        }
        .background { AurynBackdrop() }
        .disclosureGroupStyle(AurynDisclosure())
    }

    // Recreate only the scroll viewport. The cached report, live quote and
    // network tasks belong to ResearchDetail and survive a change of section.
    // No animated scroll can race a transition from a long report to a short one.
    private var reportViewport: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 12) {
                if data.marketEnabled || data.demo {
                    ResearchQuoteRegion(symbol: symbol) { latest, expanded in
                        quoteBlock(preferredQuote(latest), expanded: expanded)
                    }
                }
                if let followError { Caption(followError) }
                reportSections
                if lens == .ask, let study, study.symbol == symbol {
                    Divider()
                    DisclosureGroup("Export PDF") {
                    ViewThatFits(in:.horizontal) {
                        HStack(spacing:16) { reportButtons(study) }
                        VStack(alignment:.leading) { reportButtons(study) }
                    }.font(.subheadline.weight(.semibold))
                    Caption("Company reports exclude your holdings and notes.")
                    }
                }
            }
            .frame(maxWidth: 900).padding(.horizontal, 16)
            .padding(.top, 6).padding(.bottom, 88)
            .frame(maxWidth: .infinity)
        }
        .clipped()
        .scrollDismissesKeyboard(.interactively)
        .id(symbol + "|" + lens.rawValue)
    }

    @ViewBuilder private var reportSections: some View {
        if data.marketEnabled || data.demo {
            if choices.contains(lens) {
                researchContent
            } else {
                Caption("This view isn’t available for this account or instrument.")
            }
        } else if lens == .notes { NotesEditor(symbol: symbol) }
        else { Caption("Market data isn’t enabled for this account.") }
    }

    @ToolbarContentBuilder
    private var researchToolbar: some ToolbarContent {
        if choices.count > 1 {
            ToolbarItem(placement: .principal) {
                Button { showingViews = true } label: {
                    HStack(spacing: 5) {
                        Text(symbol).font(.body.weight(.medium)).foregroundStyle(Paint.ink)
                        Image(systemName: "chevron.down").font(.caption.weight(.medium)).foregroundStyle(Paint.muted)
                    }.lineLimit(1).minimumScaleFactor(0.75)
                        .padding(.horizontal, 6).frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
                }.buttonStyle(.plain)
                    .accessibilityLabel("Switch research view for " + symbol)
                    .accessibilityIdentifier("research.views").accessibilityValue(lens.rawValue)
            }
        }
        if !data.demo && data.access.preview == nil {
            ToolbarItemGroup(placement: .topBarTrailing) {
                if data.access.features.portfolio {
                    Button { adding = true } label: { Image(systemName: "plus") }
                        .accessibilityLabel("Add holding")
                }
                Button {
                    if saved { confirmWatch = true }
                    else { Task { await changeWatch(add: true) } }
                } label: {
                    Image(systemName: saved ? "bookmark.fill" : "bookmark")
                }.accessibilityLabel(saved ? "Remove from watchlist" : "Save to watchlist")
                    .disabled(store.busy || store.writing)
            }
        }
    }

    private func synchronizeStudy() async {
        // A purchase or removal can change the action even at the same price.
        guard !Task.isCancelled else { return }
        if lastStudyKey != studyKey {
            studyRequest = UUID()
            loading = false
            currentStudy = nil
            problem = nil
            lastStudyKey = studyKey
        }
        guard hasStudy, study == nil, choices.contains(lens) else { return }
        await loadStudy()
    }

    private func adopt(_ incoming: QuoteRow) {
        guard QuoteSelection.accepts(incoming, for: symbol),
              let best = preferredQuote(incoming) else { return }
        store.adoptQuote(best, for: symbol)
        if quoteSymbol == symbol, single == best { return }
        quoteSymbol = symbol
        single = best
    }

    private func monitorQuote() async {
        let key = quoteRequestKey
        guard !key.isEmpty, !Task.isCancelled else { return }
        let requestID = UUID()
        quoteRequestID = requestID
        let generation = store.generation
        store.selectQuote(symbol, id: requestID, seed: quoteSymbol == symbol ? single : nil)
        defer {
            // A manual refresh or a background transition can end a focus
            // before REST has caught up with the last streamed observation.
            if generation == store.generation, requestID == quoteRequestID,
               let last = store.researchPrice(symbol), !data.symbols.contains(symbol) {
                single = preferredQuote(last)
                quoteSymbol = symbol
            }
            store.deselectQuote(requestID)
        }
        requestingQuote = false
        defer { if requestID == quoteRequestID { requestingQuote = false } }
        var first = true
        var lastCheck: Date?
        while !Task.isCancelled && key == quoteRequestKey {
            let interval = QuoteSelection.interval(for: [symbol])
            let saved = store.snapshot?.symbols.contains(symbol) == true
            let manual = quoteAttempt != completedAttempt
            let displayed = quote
            let elapsed = Date().timeIntervalSince(lastCheck ?? .distantPast)
            let due = (elapsed >= interval || elapsed < 0) &&
                (displayed?.quote?.stale == true || Date().timeIntervalSince(displayed?.date ?? .distantPast) >= interval)
            // Saved companies share the foreground batch after the opening
            // check. A search result outside that list needs its own updates.
            if manual || (due && (!saved || (first && !store.updatingPrices))) {
                requestingQuote = true
                lastCheck = Date()
                let response: [String: QuoteRow]? = try? await store.request("quotes", ["symbols": symbol, "sessions": "1"])
                guard !Task.isCancelled, key == quoteRequestKey, requestID == quoteRequestID else { return }
                completedAttempt = quoteAttempt
                attemptedQuote = symbol
                requestingQuote = false
                if let incoming = response?[symbol] { adopt(incoming) }
            } else if first && saved && displayed == nil {
                attemptedQuote = symbol
            }
            first = false
            do { try await Task.sleep(for: .seconds(min(interval, 120))) } catch { return }
        }
    }

    private func quoteBlock(_ row: QuoteRow?, expanded: Binding<Bool>) -> some View {
        let quoteExpanded = expanded.wrappedValue
        let toggleQuote: () -> Void = { expanded.wrappedValue.toggle() }
        let price: String? = (row?.price).map { money($0, detail: $0 < 1) }
        let title = row?.company?.name ?? study?.source["company"]["name"].string ?? symbol
        return VStack(alignment: .leading, spacing: 5) {
            HStack(spacing: 0) {
                quoteSummary(row, title: title, price: price, expanded: quoteExpanded)
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    .contentShape(Rectangle())
                    .onTapGesture { toggleQuote() }
                Button(action: toggleQuote) {
                    Image(systemName: "chevron.down").font(.caption.weight(.medium))
                        .foregroundStyle(Paint.muted)
                        .rotationEffect(.degrees(quoteExpanded ? 180 : 0))
                        .animation(reduceMotion ? nil : .easeOut(duration: 0.16), value: quoteExpanded)
                        .frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("research.quoteDetails")
                .accessibilityLabel("Quote details for " + title)
                .accessibilityValue(quoteExpanded ? "Expanded" : "Collapsed")
            }
            if price == nil && data.marketEnabled && attemptedQuote == symbol && !pendingReport &&
                !requestingQuote && !store.updatingPrices && problem == nil {
                RetryLine(message: "USD quote unavailable.") {
                    attemptedQuote = nil
                    quoteAttempt += 1
                }
            }
            if quoteExpanded { quoteDetails(row) }
        }
        .padding(.leading, 13).padding(.trailing, 5).padding(.vertical, 10)
        .aurynSurface(cornerRadius: 21)
    }

    private func quoteSummary(_ row: QuoteRow?, title: String, price: String?, expanded: Bool) -> some View {
        let stack = textSize > .xLarge || (price?.count ?? 0) > 11
        let layout = stack ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
                           : AnyLayout(HStackLayout(spacing: 8))
        return layout {
            HStack(spacing: 8) {
                CompanyMark(symbol: symbol, size: 36)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.headline).foregroundStyle(Paint.ink)
                        .lineLimit(expanded || textSize.isAccessibilitySize ? nil : 1)
                        .fixedSize(horizontal: false, vertical: true)
                    if data.demo {
                        Text("Sample data").font(.caption).foregroundStyle(Paint.muted)
                    } else if let row, price != nil {
                        TimelineView(.periodic(from: .now, by: 60)) { context in
                            quoteStatus(row, now: context.date)
                        }
                    }
                }
            }.frame(maxWidth: .infinity, alignment: .leading)
            if let price {
                let post = row?.extendedSession == "After-hours"
                let move = post ? row?.afterHoursMove : row?.dayMove(symbol: symbol)
                priceLine(price, change: move, stacked: stack, stale: row?.quote?.stale == true,
                          session: row?.extendedSession)
            } else if !pendingReport && (attemptedQuote != symbol || requestingQuote || store.updatingPrices) && data.marketEnabled {
                ActivityMark().accessibilityLabel("Loading quote")
            }
        }
    }

    private func quoteStatus(_ row: QuoteRow, now: Date) -> some View {
        let status = row.caption(at: now, symbol: symbol, timeZone: quoteZone)
        return VStack(alignment: .leading, spacing: 2) {
            Text(status).font(.caption).foregroundStyle(status.contains("Stale") ? Paint.amber : Paint.muted)
            if let gap = row.missingExtended(at: now) {
                Text(gap).font(.caption2).foregroundStyle(Paint.muted)
            }
        }.fixedSize(horizontal: false, vertical: true)
    }

    private func priceLine(_ price: String, change: Double?, stacked: Bool, stale: Bool, session: String?) -> some View {
        let inline = stacked ? !textSize.isAccessibilitySize : sizeClass == .regular
        let layout = inline ? AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 7))
                            : AnyLayout(VStackLayout(alignment: stacked ? .leading : .trailing, spacing: 2))
        return layout {
            Text(price).font(.system(.title3, design: .rounded, weight: .bold)).monospacedDigit()
                .foregroundStyle(Paint.ink).lineLimit(1).minimumScaleFactor(0.68)
                .contentTransition(reduceMotion ? .identity : .numericText())
                .animation(reduceMotion ? nil : .easeOut(duration: 0.18), value: price)
                .accessibilityIdentifier("research.price")
            if let delta = change {
                Text(pct(delta)).font(.caption.weight(.semibold)).monospacedDigit()
                    .padding(.horizontal, 7).padding(.vertical, 2)
                    .background(Paint.direction(delta).opacity(0.10), in: Capsule())
                    .foregroundStyle(Paint.direction(delta)).lineLimit(1).minimumScaleFactor(0.75)
                    .accessibilityLabel((session.map { $0 + " change " } ?? (stale ? "Last reported change " : "Day change ")) + pct(delta))
            }
        }.layoutPriority(1)
    }

    private func quoteDetails(_ row: QuoteRow?) -> some View {
        let exchange = row?.company?.exchange ?? study?.source["company"]["exchange"].string
        let venue = [exchange, row?.quote?.currency].compactMap { $0 }.filter { !$0.isEmpty }
        return VStack(alignment: .leading, spacing: 9) {
            Divider()
            HStack(spacing: 5) {
                Text(venue.isEmpty ? "Quote" : venue.joined(separator: " · "))
                    .font(.caption.weight(.semibold)).foregroundStyle(Paint.muted)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if lens != .atlas && textSize <= .xLarge { paceShortcut }
                if data.marketEnabled {
                    let report = study != nil && hasStudy
                    let waiting = loading || requestingQuote
                    Button {
                        quoteAttempt += 1
                        if report { Task { await loadStudy(force: true) } }
                    } label: {
                        Group {
                            if waiting { ActivityMark() }
                            else { Image(systemName: "arrow.clockwise").font(.subheadline.weight(.medium)) }
                        }.foregroundStyle(Paint.violet).frame(width: 44, height: 44).contentShape(Rectangle())
                    }.buttonStyle(.plain).disabled(waiting)
                        .accessibilityLabel(report ? "Refresh report and quote" : "Refresh quote")
                }
            }
            if lens != .atlas && textSize > .xLarge { paceShortcut }
            if let study { ClosingRange(study: study).padding(.vertical, 3) }
            let lots = owned
            if !maskedPosition, !lots.isEmpty, let price = row?.price {
                positionSummary(lots, price: price)
            }
            if maskedPosition && !lots.isEmpty {
                Label("Amounts hidden in Portfolio", systemImage: "eye.slash").font(.footnote).foregroundStyle(Paint.muted)
            } else if lots.count > 1 {
                DisclosureGroup("Holdings · \(lots.count) lots") {
                    ForEach(lots) { item in holdingLine(item) }
                }
            } else if let item = lots.first {
                holdingLine(item)
            }
            if let row {
                DisclosureGroup("Quote source and session") {
                    sessionDetails(row)
                }.font(.footnote)
            }
        }.padding(.trailing, 8)
    }

    @ViewBuilder private func positionSummary(_ lots: [Workspace.Position], price: Double) -> some View {
        let validLots = lots.allSatisfy { $0.quantity.isFinite && $0.quantity > 0 }
        let units = lots.reduce(0.0) { $0 + $1.quantity }
        let value = price * units
        if validLots && value.isFinite {
            let layout = textSize > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
                                           : AnyLayout(HStackLayout(alignment: .top, spacing: 12))
            layout {
                positionFigure("Market value", value: value, ink: Paint.ink)
                if lots.allSatisfy({ $0.currency == "USD" && $0.cost.isFinite && $0.cost > 0 }) {
                    let gain = value - lots.reduce(0.0) { $0 + $1.quantity * $1.cost }
                    if gain.isFinite { positionFigure("Unrealized", value: gain, ink: Paint.direction(gain)) }
                }
            }.privacySensitive()
        }
    }

    private func positionFigure(_ name: String, value: Double, ink: Color) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(name).font(.caption).foregroundStyle(Paint.muted)
            Text(money(value)).font(.headline).monospacedDigit().foregroundStyle(ink)
                .lineLimit(1).minimumScaleFactor(0.65)
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    private func sessionDetails(_ row: QuoteRow) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if let stamp = row.quote?.asOf { Caption(stampText(stamp)) }
            if let basis = ResearchCopy.basis(row.quote?.source) { Caption(basis) }
            if let phase = row.extendedSession {
                let post = phase == "After-hours"
                let close = post ? row.confirmedClose : nil
                if let previous = row.quote?.previousClose, previous.isFinite, previous > 0,
                   let trade = row.price, trade > previous / 2, trade < previous * 2,
                   close != previous {
                    LabeledContent("Previous close", value: money(previous, detail: previous < 1))
                }
                if post {
                    if let close {
                        LabeledContent("Regular close", value: money(close, detail: close < 1))
                    } else { Caption("Regular close unavailable for comparison.") }
                    if let day = row.dayMove(symbol: symbol), pct(day) != pct(row.afterHoursMove) {
                        LabeledContent("Day change", value: pct(day))
                    }
                }
            }
        }.font(.footnote).monospacedDigit()
    }

    @ViewBuilder private var paceShortcut: some View {
        if choices.contains(.pace), let study,
           let level = study.atlas["edge"]["pacePresentation"]["rawLevel"].numeric,
           (0...4).contains(level), level == level.rounded() {
            let code = "P\(Int(level))"
            let color = zoneInk(String(Int(level)))
            let forming = study.atlas["decision"]["pace"]["provisional"].text == "Yes"
            Button {
                if lens == .pace { showingPace = true } else { lens = .pace }
            } label: {
                HStack(spacing: 5) {
                    PaceGem(color: color).frame(width: 15, height: 15)
                    Text((forming ? "Forming " : "Pace ") + code).font(.subheadline.weight(.medium))
                    Image(systemName: lens == .pace ? "info.circle" : "chevron.right").font(.caption).frame(width: 14)
                }.foregroundStyle(color).padding(.horizontal, 11).padding(.vertical, 7)
                    .background(color.opacity(0.09), in: Capsule()).frame(minHeight: 44)
                    .contentShape(Rectangle()).fixedSize()
            }.buttonStyle(.plain)
                .accessibilityLabel((forming ? "Forming Pace " : "Pace ") + code)
                .accessibilityHint(lens == .pace ? "Explain this reading" : "Open Pace")
                .sheet(isPresented: $showingPace) {
                    NavigationStack {
                        ContentPage {
                            Label(forming ? "Forming this month" : "Monthly reading", systemImage: "diamond.fill")
                                .font(.headline).foregroundStyle(color)
                            if forming { Caption("The asterisk means the current month is still open. The level can change before the close.") }
                            let periods = study.atlas["edge"]["pacePeriods"].list
                            ForEach(periods.indices, id: \.self) { index in
                                let period = periods[index]
                                Surface {
                                    ValueLine(period["label"].text, period["code"].text)
                                    if let date = period["date"].string { Caption(StudyDate.session(date)) }
                                    if let reason = period["reason"].string { Text(ResearchCopy.guidance(reason)).font(.subheadline) }
                                }
                            }
                            if let note = study.atlas["edge"]["pacePresentation"]["explanation"].string {
                                Caption(ResearchCopy.guidance(note))
                            }
                        }.navigationTitle("Pace · " + code).navigationBarTitleDisplayMode(.inline).toolbar { CloseButton() }
                    }.presentationDetents([.medium, .large])
                }
        }
    }

    private func holdingLine(_ item: Workspace.Position) -> some View {
        let canEdit = !data.demo && data.access.preview == nil
        let qty = number(item.quantity, digits: 10) + " units"
        let cost = item.currency != nil && item.cost > 0 ? "Avg. " + money(item.cost, item.currency ?? "USD", detail: true) : "Cost unavailable"
        return Button { edit = item } label: {
            HStack(spacing: 8) {
                Image(systemName: "briefcase").foregroundStyle(Paint.green)
                ViewThatFits(in: .horizontal) {
                    HStack { Text(qty).fixedSize(); Spacer(minLength: 8); Text(cost).fixedSize() }
                    VStack(alignment: .leading, spacing: 3) { Text(qty); Text(cost) }.frame(maxWidth: .infinity, alignment: .leading)
                }
                if canEdit { Image(systemName: "pencil").foregroundStyle(Paint.muted) }
            }.font(.footnote.weight(.medium)).monospacedDigit().foregroundStyle(Paint.ink)
                .padding(.horizontal, 11).padding(.vertical, 5).frame(minHeight: 44)
                .background(Paint.green.opacity(0.065), in: RoundedRectangle(cornerRadius: 11)).contentShape(Rectangle())
        }.buttonStyle(.plain).disabled(!canEdit).accessibilityHint(canEdit ? "Edit holding" : "")
    }

    private var chartPanel: some View {
        Surface(inset: 12, gap: 10) {
            if !auto && data.access.features.longHistory == true && study == nil {
                Caption("ALL loads the full report and may use one company from your monthly allowance.")
            }
            HistoryPanel(memory: chartState, symbol: symbol, longHistory: data.access.features.longHistory == true,
                         technicals: data.access.features.technicals == true, study: study,
                         requestingHistory: pendingReport, canRequestHistory: !hasStudy,
                         requestHistory: { wantsHistory = true })
            if lens == .chart, let study {
                let context = study.model["range"]
                if let sector = context["sector"].string { ValueLine("Sector", sector) }
                if let cap = context["marketCap"].numeric {
                    ValueLine("Market cap", figure(cap,"money",context["currency"].string ?? study.currency))
                    if let date = context["asOf"].string { Caption("As of " + stampText(date)) }
                }
            }
        }
    }
    // Price and study load concurrently. Keep one status for the active
    // report, and leave previously loaded report content in place on refresh.
    private var pendingReport: Bool {
        hasStudy && study == nil && problem == nil
    }

    @ViewBuilder private var researchContent: some View {
        if hasStudy, let problem {
            RetryLine(message: problem) { Task { await loadStudy(force: true) } }
        } else if pendingReport && lens != .chart {
            WaitingLine("Loading " + symbol + " research")
                .frame(maxWidth: .infinity, minHeight: 88)
        }
        switch lens {
        case .chart:
            chartPanel.frame(maxWidth: .infinity)
            if choices.contains(.atlas) {
                Button("Decision Atlas and scenarios", systemImage:"arrow.right") { lens = .atlas }.frame(minHeight:44)
                if study == nil && !auto { Caption("Opening research views uses your plan’s company allowance.") }
            }
        case .news:
            if data.demo { SampleUpdates(symbols: [symbol]) }
            else {
                NewsLab(symbol: symbol)
                ResearchSources(symbol: symbol, lens: lens)
            }
        case .notes: NotesEditor(symbol: symbol)
        case .ask: if let study { LocalResearchDesk(study: study, data: data, initialAsk: initialAsk, screen: previousLens?.rawValue ?? "Research") }
        case .options: OptionsDesk(symbol: symbol, quote: quote)
        default:
            if let study { lenses(study) }
        }
    }

    @ViewBuilder private func lenses(_ study: CompanyStudy) -> some View {
        switch lens {
        case .atlas:
            DecisionHero(study: study)
            CaseBand(study: study, openModel: openModel)
            DecisionBody(study: study, visible: choices, openView: { lens = $0 })
            AtlasDirectory(study: study, access: data.access, choices: choices, selection: $lens)
        case .pace:
            PaceStudio(study: study, visible: choices, openView: { lens = $0 })
            PaceDesk(study: study)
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
        guard (data.marketEnabled || data.demo), !force || !loading else { return }
        guard researchTicker(symbol) else {
            problem = "This listing is outside the research provider’s coverage."
            return
        }
        let request = UUID()
        let expected = studyKey
        studyRequest = request
        loading = true
        problem = nil
        defer { if studyRequest == request { loading = false } }
        do {
            let result = try await store.study(symbol, refresh: force)
            try Task.checkCancellation()
            guard result.symbol == symbol else { throw RequestFailure(code: 503) }
            // The study already holds the report. Avoid re-encoding every fact, holder,
            // estimate and candle just to display the two masthead fields.
            let incoming = QuoteRow(company: result.source["company"].decode(Company.self),
                                    quote: result.source["quote"].decode(Quote.self))
            guard !Task.isCancelled, studyRequest == request, expected == studyKey else { return }
            currentStudy = result
            adopt(incoming)
        } catch {
            if !Task.isCancelled, studyRequest == request, expected == studyKey { problem = failureText(error) }
        }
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
    let memory: ResearchChartState
    let symbol: String
    let longHistory: Bool
    let technicals: Bool
    let study: CompanyStudy?
    let requestingHistory: Bool
    let canRequestHistory: Bool
    let requestHistory: () -> Void
    private var historyKey: String {
        guard range == "ALL", let study else { return "" }
        return String(study.created.timeIntervalSinceReferenceDate)
    }
    private var chartKey: String {
        [symbol, range, String(attempt), historyKey].joined(separator: "|")
    }
    private var baseRange: String {
        switch range {
        case "3M": return "6M"
        case "YTD": return "1Y"
        default: return range
        }
    }
    private var sourceStamp: Date? {
        range == "ALL" ? study?.created : store.historyStamp(symbol: symbol, range: baseRange)
    }
    private var restored: PriceHistory? {
        memory.restore(symbol, range: range, stamp: sourceStamp)
    }
    private var ranges: [String] {
        ["1D", "1W", "1M", "3M", "6M", "YTD", "1Y"] + (longHistory ? ["5Y", "ALL"] : [])
    }
    private var range: String {
        let selection = memory.period(for: symbol) ?? store.preferences.chartRange
        return ranges.contains(selection) ? selection : "1M"
    }
    @State private var chart: PriceHistory?
    @State private var error: String?
    @State private var attempt = 0
    @State private var loading = false
    @State private var requestID = UUID()
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private var movement: Animation? { reduceMotion ? nil : .smooth(duration: 0.2) }

    private func period(_ item: String) -> some View {
        let selected = range == item
        return Button {
            if item == "ALL", study == nil { requestHistory() }
            attempt = 0
            memory.select(item, for: symbol)
        } label: {
            Text(item).font(.caption.weight(.medium)).monospacedDigit()
                .padding(.horizontal, 5)
                .frame(minWidth: 44, maxWidth: .infinity, minHeight: 44)
                .foregroundStyle(selected ? Paint.violet : Paint.ink)
                .background {
                    Capsule().fill(Paint.violet.opacity(selected ? 0.14 : 0))
                        .padding(.vertical, 4)
                }
                .animation(movement, value: selected)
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
                    }
                }.scrollIndicators(.hidden)
                    .onChange(of: range, initial: true) { old, selected in
                        withAnimation(old == selected ? nil : movement) { bar.scrollTo(selected) }
                    }
            }
        }.padding(.horizontal, 4).aurynGlass(cornerRadius: 22)
            .sensoryFeedback(.selection, trigger: range)
    }
    var body: some View {
        // Suppress readings for the outgoing period as soon as selection changes.
        let visible = chart?.range == range ? chart : restored
        VStack(alignment: .leading, spacing: 12) {
            heading(visible)
            periods
            if let basis = ResearchCopy.basis(visible?.source) { Caption(basis) }
            if let chart = visible, !chart.candles.isEmpty {
                content(chart)
            } else if loading || (requestingHistory && range == "ALL") || (visible == nil && error == nil && range != "ALL") {
                WaitingLine("Loading price history").frame(maxWidth: .infinity, minHeight: 216)
            } else if range == "ALL" && study == nil && canRequestHistory {
                Button("Load full history", action: requestHistory).frame(minHeight: 44)
            }
            if let error { RetryLine(message: error) { attempt += 1 } }
        }.task(id: chartKey) { await loadChart() }
    }

    private func heading(_ visible: PriceHistory?) -> some View {
        let layout = type >= .xxLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 5)) : AnyLayout(HStackLayout(spacing: 6))
        return layout {
            HStack(spacing: 8) {
                Label("Price history", systemImage: "chart.xyaxis.line").font(.body.weight(.medium))
                if loading && visible != nil { ActivityMark().accessibilityLabel("Refreshing chart") }
            }.frame(maxWidth: .infinity, alignment: .leading)
            if let chart = visible, let first = chart.candles.first, let last = chart.candles.last, first.close > 0 {
                HStack(spacing: 6) {
                    Text(chart.range).font(.caption.weight(.medium)).foregroundStyle(Paint.muted)
                    DeltaChip(value: (last.close / first.close - 1) * 100)
                }.accessibilityElement(children: .combine)
            }
        }.frame(minHeight: 30)
    }

    @ViewBuilder
    private func content(_ chart: PriceHistory) -> some View {
        InteractiveHistory(points: chart.candles, overlays: technicals).equatable().id(symbol + chart.range)
        if technicals {
            if ["1Y", "5Y"].contains(chart.range) {
                ChartMetrics(chart: chart)
            } else {
                Button("1Y moving averages and momentum", systemImage: "chart.line.uptrend.xyaxis") {
                    attempt = 0
                    memory.select("1Y", for: symbol)
                }.font(.footnote.weight(.medium)).frame(minHeight: 44)
            }
        }
        DisclosureGroup("Dates and values") {
            PriceTable(points: chart.candles).id(chart.range)
        }.font(.subheadline)
    }

    private func loadChart() async {
        guard !Task.isCancelled else { return }
        let key = chartKey
        let request = UUID()
        requestID = request
        if attempt == 0, let ready = restored {
            chart = ready
            loading = false
            error = nil
            return
        }
        loading = true
        defer { if requestID == request { loading = false } }
        error = nil
        let requested = range
        if chart?.range != requested { chart = nil }
        do {
            if requested == "ALL" {
                if let study, longHistory {
                    let payload = Datum(["mode": "settledHistory", "r": study.source.raw])
                    let history = try await Calculations.shared.call(payload)
                    let bars = await Task.detached(priority: .userInitiated) {
                        history.decode([PriceHistory.Point].self)
                    }.value
                    try Task.checkCancellation()
                    guard requestID == request, key == chartKey else { return }
                    if let bars, !bars.isEmpty {
                        let source = study.source["historySource"].string ?? "Atlas history"
                        let next = PriceHistory(candles: bars, range: requested, source: source)
                        memory.remember(next, for: symbol, stamp: study.created)
                        chart = next
                    } else {
                        self.error = chart == nil ? "This report has no dated price history." : "No new dates available. Showing earlier history."
                    }
                }
            } else {
                let result = try await store.history(symbol: symbol, range: baseRange, force: attempt > 0)
                try Task.checkCancellation()
                guard requestID == request, requested == range else { return }
                let stamp = sourceStamp
                let next = try await result.window(requested)
                try Task.checkCancellation()
                guard requestID == request, requested == range else { return }
                guard !next.candles.isEmpty else { throw RequestFailure(code: 503) }
                memory.remember(next, for: symbol, stamp: stamp)
                chart = next
            }
        } catch {
            guard !Task.isCancelled, requestID == request, requested == range else { return }
            self.error = chart == nil ? "\(requested) chart unavailable." : "Couldn’t refresh. Showing earlier history."
        }
    }
}

// Keep even the ALL range bounded to a single page of measured cells.
private struct PriceTable: View {
    let points: [PriceHistory.Point]
    private let pageSize = 24
    @State private var offset = 0

    var body: some View {
        let start = offset < points.count ? offset : 0
        let upper = points.count - start
        let page = points[max(0, upper - pageSize)..<upper].reversed()
        let rows = page.map { [stampText($0.time), number($0.close, digits: 6)] }
        let end = start + rows.count
        if points.count > pageSize {
            HStack {
                Button("Newer") { offset = max(0, start - pageSize) }
                    .disabled(start == 0).frame(minHeight: 44)
                Spacer()
                Text("\(start + 1)–\(end) / \(points.count)").font(.caption).monospacedDigit()
                Spacer()
                Button("Older") { offset = end }.disabled(end == points.count).frame(minHeight: 44)
            }
        }
        MetricTable(headers: ["Date", "Bar close"], rows: rows)
    }
}

private extension PriceHistory {
    // Nonisolated, so parsing a year of daily bars does not run on the UI actor.
    nonisolated func window(_ requested: String) async throws -> PriceHistory {
        if requested == range { return self }
        guard let last = parseStamp(candles.last?.time) else { throw RequestFailure(code: 503) }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        let start: Date
        if requested == "YTD", let interval = calendar.dateInterval(of: .year, for: last) {
            start = interval.start
        } else if requested == "3M" {
            guard let date = calendar.date(byAdding: .month, value: -3, to: last) else {
                throw RequestFailure(code: 503)
            }
            start = date
        } else { throw RequestFailure(code: 503) }
        let subset = candles.filter { (parseStamp($0.time) ?? .distantPast) >= start }
        guard !subset.isEmpty else { throw RequestFailure(code: 503) }
        return PriceHistory(candles: subset, range: requested, source: source)
    }
}

private struct ChartMetrics: View {
    let chart: PriceHistory
    @State private var expanded = false

    private func price(_ value: Double) -> String {
        number(value, digits: abs(value) < 1 ? 5 : 2)
    }

    private var rows: [[String]] {
        let points = chart.candles
        let closes = points.map(\.close)
        var result = [[String]]()
        if let low = closes.min(), let high = closes.max() {
            result.append(["Closing range", price(low) + " – " + price(high)])
        }
        for period in [20, 50, 200] where closes.count >= period {
            let average = closes.suffix(period).reduce(0.0, +) / Double(period)
            result.append(["\(period)-bar average", price(average)])
        }
        if closes.count >= 61, let latest = closes.last {
            let prior = closes[closes.count - 61]
            if prior > 0 { result.append(["60-bar momentum", pct((latest / prior - 1) * 100)]) }
        }
        if let volume = points.last?.volume, volume > 0 {
            let volumes = points.dropLast().suffix(20).compactMap(\.volume).filter { $0 > 0 }
            if volumes.count == 20 {
                let average = volumes.reduce(0.0, +) / 20
                result.append(["Volume vs. prior 20 bars", number(volume / average) + "×"])
            }
        }
        return result
    }

    var body: some View {
        DisclosureGroup("Technicals", isExpanded: $expanded) {
            if expanded {
                MetricTable(headers: ["Measure", "Value"], rows: rows)
                Caption("\(chart.range) · \(chart.candles.count) bars. The latest bar can still change.")
            }
        }.font(.subheadline)
    }
}

// Keep the actual tables in their respective lenses. This directory only exposes
// reports available to the account and does not replay the analyst or holder feeds.
private struct AtlasDirectory: View {
    let study: CompanyStudy
    let access: Access
    let choices: [Lens]
    @Binding var selection: Lens
    @State private var metrics = false

    private var destinations: [Lens] {
        let source = study.source
        let evidence = source["evidence"]
        var list = [Lens]()
        if choices.contains(.financials) { list.append(.financials) }
        if choices.contains(.analysts) && (
            !evidence["consensus"].missing || hasRows(evidence["estimates"]) || hasRows(evidence["earnings"])
        ) { list.append(.analysts) }
        if choices.contains(.ownership) && (
            !evidence["ownership"].missing || hasRows(evidence["holders"]) || hasRows(evidence["insiders"])
        ) { list.append(.ownership) }
        return list
    }

    private func hasRows(_ value: Datum) -> Bool {
        (value.raw as? [Any])?.isEmpty == false
    }

    private func title(_ destination: Lens) -> String {
        switch destination {
        case .financials: return access.features.financials == true ? "Financial statements and history" : "Business overview"
        case .analysts: return "Analyst estimates and earnings"
        case .ownership: return "Ownership and insider trades"
        default: return destination.rawValue
        }
    }

    private func link(_ name: String, icon: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Image(systemName: icon).foregroundStyle(Paint.violet).frame(width: 19)
                Text(verbatim: name).foregroundStyle(Paint.ink).multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 2)
                Image(systemName: "chevron.right").font(.caption).foregroundStyle(Paint.muted)
            }.font(.subheadline).frame(minHeight: 44).contentShape(Rectangle())
        }.buttonStyle(.plain)
    }

    var body: some View {
        let routes = destinations
        let extra = PublishedMetrics(study: study, access: access)
        let facts = access.features.financials == true && hasRows(study.source["facts"])
        let library = facts || !extra.isEmpty
        let hasFilings = hasRows(study.source["filings"])
        let description = routes.contains(.financials) ? nil : study.source["company"]["description"].string
        if !routes.isEmpty || library || hasFilings || description?.isEmpty == false {
            Surface(inset: 14, gap: 0) {
                Text("Company research").font(.body.weight(.medium)).padding(.bottom, 4)
                    .accessibilityAddTraits(.isHeader)
                ForEach(routes, id: \.self) { destination in
                    link(title(destination), icon: destination.glyph) { selection = destination }
                        .accessibilityIdentifier("atlas.open." + destination.rawValue)
                }
                if library {
                    link("Reported metrics", icon: "list.bullet.rectangle") { metrics = true }
                        .accessibilityIdentifier("atlas.metrics")
                }
                if let description, !description.isEmpty {
                    DisclosureGroup("About the company") {
                        Text(verbatim: ResearchCopy.prose(description)).font(.subheadline).textSelection(.enabled)
                    }
                }
                if hasFilings {
                    DisclosureGroup("Public filings") {
                        PublicFilings(source: study.source["filings"]).id(study.created)
                    }
                }
            }
            .sheet(isPresented: $metrics) {
                MetricLibrary(study: study, snapshot: extra, includeFacts: facts)
            }
        }
    }
}

private struct Filing: Identifiable, Sendable {
    let id: String
    let form: String
    let date: String
    let url: URL

    static func collect(_ source: Datum) -> [Filing] {
        var ids = Set<String>()
        return source.list.compactMap { row -> Filing? in
            guard let link = PublisherLink(row["url"].string),
                  let date = row["date"].string, parseStamp(date) != nil,
                  ids.insert(link.deduplicationKey).inserted else { return nil }
            return Filing(id: link.deduplicationKey, form: row["form"].string ?? "Filing", date: date, url: link.url)
        }.sorted { $0.date > $1.date }
    }
}

private struct PublicFilings: View {
    let source: Datum
    @State private var filings: [Filing]?
    @State private var filingLimit = 6

    var body: some View {
        if let filings {
            if filings.isEmpty { Caption("No dated filing links available.") }
            ForEach(filings.prefix(filingLimit)) { filing in
                SourceButton(destination: filing.url) {
                    ValueLine(filing.form, stampText(filing.date)).frame(minHeight: 44)
                        .contentShape(Rectangle())
                }
            }
            if filingLimit < filings.count { Button("Show more filings") { filingLimit += 12 }.frame(minHeight: 44) }
        } else {
            WaitingLine("Loading filings").task {
                let records = source
                let result = await Task.detached(priority: .userInitiated) { Filing.collect(records) }.value
                if !Task.isCancelled { filings = result }
            }
        }
    }
}

// Separate company reporting units from the currency of a listed ADR.
// Quote targets and analyst ratings are validated by the Analysts lens.
private struct PublishedMetrics {
    struct Entry {
        let key: String
        let title: String
        let amount: Double
        let suffix: String

        func matches(_ term: String) -> Bool {
            term.isEmpty || key.localizedCaseInsensitiveContains(term) || title.localizedCaseInsensitiveContains(term)
        }

        var formatted: String {
            if suffix == "%" { return number(amount * 100) + "%" }
            if suffix == "×" { return number(amount, digits: 3) + suffix }
            return number(amount, digits: 4) + (suffix.isEmpty ? "" : " " + suffix)
        }
    }

    let highlights: [Entry]
    let valuation: [Entry]
    let updatedAt: String?
    var isEmpty: Bool { highlights.isEmpty && valuation.isEmpty }

    init(study: CompanyStudy, access: Access) {
        let evidence = study.source["evidence"]
        let currency = evidence["reportingCurrency"].string ?? ""
        let units = currency
        updatedAt = evidence["updatedAt"].string ?? study.source["retrievedAt"].string
        let names: [(String, String, String)] = [
            ("RevenueTTM", "Revenue · TTM", units), ("GrossProfitTTM", "Gross profit · TTM", units),
            ("EBITDA", "EBITDA", units), ("DilutedEpsTTM", "Diluted EPS · TTM", units),
            ("BookValue", "Book value per share", units),
            ("QuarterlyRevenueGrowthYOY", "Quarterly revenue growth · YoY", "%"),
            ("QuarterlyEarningsGrowthYOY", "Quarterly earnings growth · YoY", "%"),
            ("ProfitMargin", "Profit margin", "%"), ("OperatingMarginTTM", "Operating margin · TTM", "%"),
            ("ReturnOnAssetsTTM", "Return on assets · TTM", "%"), ("ReturnOnEquityTTM", "Return on equity · TTM", "%"),
            ("DividendYield", "Dividend yield", "%")
        ]
        highlights = names.compactMap { key, title, unit in
            guard !unit.isEmpty, let value = evidence["highlights"][key].numeric else { return nil }
            return Entry(key: key, title: title, amount: value, suffix: unit)
        }
        let ratios = [
            ("TrailingPE", "Trailing P/E"), ("ForwardPE", "Forward P/E"),
            ("PriceSalesTTM", "Price / sales"), ("PriceBookMRQ", "Price / book"),
            ("EnterpriseValueRevenue", "EV / revenue"), ("EnterpriseValueEbitda", "EV / EBITDA")
        ]
        var result = [Entry]()
        if access.features.value == true {
            for (key, title) in ratios {
                guard let n = evidence["multiples"][key].numeric, n > 0 else { continue }
                result.append(Entry(key: key, title: title, amount: n, suffix: "×"))
            }
            if let amount = evidence["multiples"]["EnterpriseValue"].numeric,
               !currency.isEmpty, currency == study.source["quote"]["currency"].string {
                result.append(Entry(key: "EnterpriseValue", title: "Enterprise value", amount: amount, suffix: currency))
            }
        }
        valuation = result
    }
}

private struct MetricLibrary: View {
    let study: CompanyStudy
    let snapshot: PublishedMetrics
    let includeFacts: Bool
    @State private var search = ""
    @State private var groups: [StatementGroup] = []
    @State private var indexed = false

    var body: some View {
        let term = search.trimmingCharacters(in: .whitespacesAndNewlines)
        let highlights = snapshot.highlights.filter { $0.matches(term) }
        let valuation = snapshot.valuation.filter { $0.matches(term) }
        let statements = groups.filter { $0.matches(term) }
        return NavigationStack {
            ContentPage {
                if !highlights.isEmpty || !valuation.isEmpty {
                    if let date = snapshot.updatedAt { Caption("Snapshot · " + stampText(date)) }
                    table("Highlights", rows: highlights)
                    table("Valuation", rows: valuation)
                }
                if !statements.isEmpty {
                    SectionTitle("Reported statements")
                    ForEach(statements) { group in
                        DisclosureGroup(group.name) {
                            StatementPeriods(group: group)
                        }
                    }
                } else if includeFacts && !indexed {
                    WaitingLine("Preparing statements")
                } else if highlights.isEmpty && valuation.isEmpty {
                    Caption(term.isEmpty ? "No dated values available." : "No matching metrics.")
                }
            }
            .navigationTitle(study.symbol + " metrics")
            .navigationBarTitleDisplayMode(.inline)
            .searchable(text: $search, prompt: "Search metrics")
            .toolbar { CloseButton() }
        }
        .task(id: study.created) {
            guard includeFacts else { return }
            let records = study.source["facts"]
            let cutoff = study.source["retrievedAt"].string
            let index = await Task.detached(priority: .userInitiated) {
                StatementGroup.index(records, retrievedAt: cutoff)
            }.value
            guard !Task.isCancelled else { return }
            groups = index
            indexed = true
        }
    }

    @ViewBuilder private func table(_ title: String, rows: [PublishedMetrics.Entry]) -> some View {
        if !rows.isEmpty {
            Surface {
                MetricTable(headers: [title, "Value"], rows: rows.map { [$0.title, $0.formatted] })
            }
        }
    }
}

// Bound the measured rows of a long filing disclosure. Never split
// conflicting disclosures of the same period between pages.
private struct StatementPeriods: View {
    let group: StatementGroup
    @State private var offset = 0
    private let pageSize = 12

    var body: some View {
        let count = group.items.count
        let start = offset < count ? offset : 0
        let end = min(count, start + pageSize)
        if count > pageSize {
            HStack {
                Button("Newer") { offset = max(0, start - pageSize) }
                    .disabled(start == 0).frame(minHeight: 44)
                Spacer()
                Text("\(start + 1)–\(end) / \(count)").font(.caption).monospacedDigit()
                Spacer()
                Button("Older") { offset = end }.disabled(end == count).frame(minHeight: 44)
            }
        }
        MetricTable(headers: ["Period ended", "Basis", "Reported value"], rows: group.rows(start..<end))
            .textSelection(.enabled)
    }
}

private struct StatementGroup: Identifiable, Sendable {
    let id: String
    let name: String
    let items: [[Datum]]

    func matches(_ term: String) -> Bool {
        term.isEmpty || name.localizedCaseInsensitiveContains(term) || id.localizedCaseInsensitiveContains(term)
    }

    // Only format the selected disclosure. Large filing histories stay off the tap path.
    func rows(_ page: Range<Int>) -> [[String]] {
        items[page].flatMap { period -> [[String]] in
            period.compactMap { item -> [String]? in
                guard let value = item["value"].numeric else { return nil }
                let unit = item["unit"].string ?? item["currency"].string ?? ""
                let displayed = number(value, digits: 6) + (unit.isEmpty ? "" : " " + unit)
                let basis = Self.label(item, conflict: period.count > 1)
                var day = stampText(item["end"].string)
                if let filed = item["filed"].string, filed != item["end"].string, parseStamp(filed) != nil {
                    day += "\nFiled " + stampText(filed)
                }
                return [day, basis, displayed]
            }
        }
    }

    private static func label(_ item: Datum, conflict: Bool) -> String {
        let frequency = item["scope"].string ?? ""
        var scope = frequency == "instant" ? "Balance sheet" : frequency.capitalized
        if conflict {
            // The same balance-sheet date can appear in two different releases.
            let accession = item["accession"].string ?? ""
            if accession.contains(":yearly:") { scope = "Annual report" }
            else if accession.contains(":quarterly:") { scope = "Quarterly report" }
            else { scope = "Reports differ" }
        }
        let basis = item["basis"].string ?? ""
        return [scope, basis].filter { !$0.isEmpty && $0 != "Provider" }.joined(separator: " · ")
    }

    static func index(_ source: Datum, retrievedAt: String?) -> [StatementGroup] {
        guard let retrievedAt, parseStamp(retrievedAt) != nil else { return [] }
        let cutoff = String(retrievedAt.prefix(10))
        var history = [String: [String: [Datum]]]()
        for fact in source.list {
            guard let key = fact["metric"].string, !key.isEmpty, let amount = fact["value"].numeric,
                  let end = fact["end"].string, end.count == 10, parseStamp(end) != nil,
                  let filed = fact["filed"].string, filed.count == 10, parseStamp(filed) != nil,
                  end <= filed, filed <= cutoff else { continue }
            let identity = [end, fact["scope"].text, fact["currency"].text, fact["unit"].text,
                            fact["basis"].text, fact["start"].text].joined(separator: "|")
            let current = history[key]?[identity] ?? []
            let previous = current.first?["filed"].string ?? ""
            if previous > filed { continue }
            if previous < filed {
                history[key, default: [:]][identity] = [fact]
            } else if !current.contains(where: { $0["value"].numeric == amount }) {
                history[key, default: [:]][identity, default: []].append(fact)
            }
        }
        return history.keys.sorted().compactMap { key in
            guard let records = history[key] else { return nil }
            let values = records.keys.sorted(by: >).compactMap { records[$0] }
            return StatementGroup(id: key, name: human(key), items: values)
        }
    }
}
