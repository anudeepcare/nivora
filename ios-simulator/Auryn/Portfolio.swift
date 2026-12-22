import SwiftUI

enum PositionMode: String, CaseIterable {
    case cost = "Cost", market = "Market", returns = "Returns", allocation = "Weights"
    var columns: (String, String) {
        switch self {
        case .cost: return ("Units", "Avg. cost")
        case .market: return ("Price", "Value")
        case .returns: return ("Gain / loss", "Return")
        case .allocation: return ("Value", "Weight")
        }
    }
}

private extension Workspace.Position {
    var confirmedCash: Bool {
        assetType == "cash" && symbol == "USD" && currency == "USD" && quantity > 0 && cost >= 0
    }
}

struct PortfolioSummary {
    // Coverage by holding is distinct from coverage of individual cost lots.
    let count: Int
    let priced: Int
    let lotCount: Int
    let value: Double
    let cash: Double
    let partialCash: Bool
    let older: Bool
    let sharedCloseLabel: String?
    let pricedWithCost: Int
    let basis: Double
    let change: Double
    let weights: [(String, Double)]
    init(_ positions: [Workspace.Position], _ prices: [String: QuoteRow], rankHoldings: Bool = true) {
        var total = 0.0, known = 0.0, unrealized = 0.0, recordedCash = 0.0
        var lots = 0, covered = 0
        var securities = Set<String>(), unpriced = Set<String>()
        var stale = false, unknownCash = false
        var parts: [String: Double] = [:]
        for position in positions {
            if position.assetType == "cash" {
                if position.confirmedCash { recordedCash += position.quantity } else { unknownCash = true }
                continue
            }
            lots += 1
            securities.insert(position.symbol)
            guard let row = prices[position.symbol], let price = row.price,
                  position.quantity > 0, position.cost >= 0 else {
                unpriced.insert(position.symbol)
                continue
            }
            let amount = price * position.quantity
            total += amount
            if rankHoldings { parts[position.symbol, default: 0] += amount }
            if row.quote?.stale == true { stale = true }
            if position.currency == "USD", position.cost > 0 {
                known += position.cost * position.quantity
                unrealized += amount - position.cost * position.quantity
                covered += 1
            }
        }
        value = total
        cash = recordedCash
        partialCash = unknownCash
        count = securities.count
        priced = securities.count - unpriced.count
        lotCount = lots
        older = stale
        // One verified session can explain all prices without claiming that
        // a mix of quotes, partial coverage or crypto is a regular close.
        sharedCloseLabel = stale && unpriced.isEmpty
            ? sharedPriorClose(securities.map { prices[$0] }) : nil
        pricedWithCost = covered
        basis = known
        change = unrealized
        weights = rankHoldings ? Self.ranked(parts) : []
    }
    static func ranked(_ values: [String: Double]) -> [(String, Double)] {
        let pairs: [(String, Double)] = values.map { ($0.key, $0.value) }
        return pairs.sorted { lhs, rhs in
            if lhs.1 == rhs.1 { return lhs.0 < rhs.0 }
            return lhs.1 > rhs.1
        }
    }
}

private enum HoldingOrder: String {
    case value, name, saved
}

// Synthetic rows are display-only. The editor always receives an original lot.
private struct HoldingGroup: Identifiable {
    let item: Workspace.Position
    let count: Int
    var lots: [Workspace.Position] = []
    var id: String { item.id }

    static func make(_ positions: [Workspace.Position], editing: Bool) -> [Self] {
        if editing { return positions.map { Self(item: $0, count: 1) } }
        let groups = Dictionary(grouping: positions) { $0.assetType + ":" + $0.symbol }
        let combinable = groups.filter { _, lots in
            lots.count > 1 && lots.allSatisfy { $0.quantity > 0 && $0.cost >= 0 }
        }
        return positions.compactMap { first in
            guard first.assetType != "cash",
                  let lots = combinable[first.assetType + ":" + first.symbol] else { return Self(item: first, count: 1) }
            guard first.id == lots.first?.id else { return nil }
            let units = lots.reduce(0.0) { $0 + $1.quantity }
            let known = first.currency != nil && lots.allSatisfy { $0.currency == first.currency && $0.cost > 0 }
            let average = known ? lots.reduce(0.0) { $0 + $1.cost * $1.quantity } / units : 0
            let combined = Workspace.Position(id: first.id, symbol: first.symbol, quantity: units,
                cost: average, currency: known ? first.currency : nil, assetType: first.assetType)
            return Self(item: combined, count: lots.count, lots: lots)
        }
    }
}

// A saved lot only changes when a new workspace is installed. Keep the
// derived group order independent of quote ticks, typing and sheet changes.
// This value is scoped to the view. No observed state changes during layout.
private final class HoldingIndex {
    private var stamp: Date?
    private var groups: [HoldingGroup] = []

    func grouped(_ snapshot: Snapshot) -> [HoldingGroup] {
        if stamp != snapshot.received {
            groups = HoldingGroup.make(snapshot.workspace.positions, editing: false)
            stamp = snapshot.received
        }
        return groups
    }
}

// Keep only the relative ordering. Every cell still reads the current quote,
// including its age, currency, and company name. Filtering never sorts again.
private final class HoldingOrderCache {
    private var amounts: [Double] = []
    private var ranked: [Int] = []
    func indices(_ next: [Double]) -> [Int] {
        if amounts != next {
            amounts = next
            ranked = next.indices.sorted { next[$0] > next[$1] }
        }
        return ranked
    }
}

// A timestamp can head a whole table only when every investment is
// covered by the exact same verified close. Mixed feeds stay row-specific.
private func sharedPriorClose(_ quotes: [QuoteRow?]) -> String? {
    guard quotes.count > 1, let first = quotes[0],
          first.quote?.stale == true, first.price != nil, let close = first.closeStamp else { return nil }
    for value in quotes.dropFirst() {
        guard let row = value, row.quote?.stale == true, row.price != nil,
              row.quote?.asOf == first.quote?.asOf, row.closeStamp == close else { return nil }
    }
    return first.quoteCaption
}

private enum PositionSheet: String, Identifiable {
    case newPosition, balances, ledger
    var id: String { rawValue }
}

struct Positions: View {
    @Environment(\.timeZone) private var quoteZone
    @EnvironmentObject private var store: Store
    @Environment(\.dynamicTypeSize) private var size
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @FocusState private var filterFocused: Bool
    let data: Snapshot
    @Binding var query: String
    @Binding var mode: PositionMode
    @State private var filtering = false
    @State private var sheet: PositionSheet?
    @State private var edited: Workspace.Position?
    @State private var ordering = HoldingOrder.value
    @State private var lotIndex = HoldingIndex()
    @State private var orderCache = HoldingOrderCache()
    @State private var historyCache = PortfolioHistoryCache()
    @State private var savedBalance: HoldingsHero.SavedBalance?
    @State private var editingLots = false
    @AppStorage("auryn.showPositionDetails") private var showPositionDetails = false
    @State private var tool: Module?
    @State private var history = false
    @State private var balanceVersion = 0
    @State private var showLedger = false
    @State private var showPortfolioDelivery = false
    @State private var ledgerVersion = 0

    private var market: Bool { data.marketEnabled || data.demo }
    private var full: Bool { market && data.access.features.portfolio }
    private var writable: Bool { !data.demo && data.access.preview == nil }
    private func portfolioQuotes() -> [String: QuoteRow] {
        var prices: [String: QuoteRow] = [:]
        guard market else { return prices }
        for position in data.workspace.positions where position.assetType != "cash" {
            let symbol = position.symbol
            if prices[symbol] == nil { prices[symbol] = store.quote(for: symbol) }
        }
        return prices
    }
    private func rows(prices: [String: QuoteRow]) -> [HoldingGroup] {
        let term = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let source = editingLots && writable
            ? HoldingGroup.make(data.workspace.positions, editing: true)
            : lotIndex.grouped(data)
        let ordered: [HoldingGroup]
        if ordering == .name {
            ordered = source.sorted { $0.item.symbol < $1.item.symbol }
        } else if ordering == .value && market {
            let values = source.map { group -> Double in
                let item = group.item
                if item.assetType == "cash" { return item.confirmedCash ? item.quantity : -1 }
                return prices[item.symbol]?.price.map { $0 * item.quantity } ?? -1
            }
            ordered = orderCache.indices(values).map { source[$0] }
        } else { ordered = source }
        guard !term.isEmpty else { return ordered }
        return ordered.filter { group in
            let item = group.item
            return item.symbol.localizedCaseInsensitiveContains(term)
                || (item.assetType == "cash" && "Cash".localizedCaseInsensitiveContains(term))
                || prices[item.symbol]?.company?.name?.localizedCaseInsensitiveContains(term) == true
        }
    }
    private var modes: [PositionMode] {
        guard market else { return [.cost] }
        return full ? [.market, .cost, .returns, .allocation] : [.market, .cost]
    }
    private var section: Binding<String> {
        Binding(get: { history ? "Performance" : mode == .allocation ? "Allocation" : "Holdings" },
                set: { selected in
            history = selected == "Performance"
            if selected == "Allocation" { mode = .allocation }
            if selected == "Holdings" && mode == .allocation { mode = .market }
        })
    }

    var body: some View {
        let showingPerformance = history && full
        // Read a single immutable snapshot for coverage, ordering and row labels.
        // The performance tab observes only its own quotes.
        let prices: [String: QuoteRow] = showingPerformance ? [:] : portfolioQuotes()
        let display = modes.contains(mode) ? mode : .cost
        // Only the allocation charts need a second, per-symbol ranking.
        let summary = showingPerformance ? nil : PortfolioSummary(data.workspace.positions, prices,
                                                                 rankHoldings: true)
        let filtered: [HoldingGroup] = showingPerformance ? [] : rows(prices: prices)
        GeometryReader { proxy in
            let width = min(1080, max(0, proxy.size.width - 32))
            PageScroll(page: full ? section.wrappedValue : nil) {
                LazyVStack(alignment: .leading, spacing: 0, pinnedViews: [.sectionHeaders]) {
                    controls.padding(.bottom, 10)
                    if full {
                        AurynTabs(items: ["Holdings", "Performance", "Allocation"], selection: section)
                            .padding(.bottom, 12)
                    }
                    if let message = store.priceMessage {
                        RetryLine(message: message) { store.reloadPrices() }
                    }
                    if history && full {
                        accountActions
                        PerformancePanel(data: data, cache: historyCache, ledgerVersion: ledgerVersion)
                    } else if let summary {
                        if display == .allocation {
                            allocation(summary)
                        } else if full && !data.workspace.positions.isEmpty {
                            HoldingsHero(data: data, summary: summary, balanceVersion: balanceVersion, savedBalance: $savedBalance)
                                .padding(.bottom, 12)
                            DriverBreakdown(drivers: HoldingDrivers(positions: data.workspace.positions, quotes: prices, sample: data.demo))
                        } else if !market {
                            Caption("Saved records · Market data is unavailable on this account.")
                        }
                        accountActions
                        if !data.workspace.positions.isEmpty {
                            tableControls(display: display, count: filtered.count)
                            if editingLots && writable {
                                HStack {
                                    Caption("Tap a record to edit it.")
                                    Spacer()
                                    Button("Done") { editingLots = false }.frame(minHeight: 44)
                                }
                            }
                            if filtering || !query.isEmpty {
                                SearchField(term: $query, prompt: "Filter holdings")
                                    .focused($filterFocused)
                                    .onAppear { if filtering { filterFocused = true } }
                                    .padding(.bottom, 9)
                                    .transition(.opacity)
                            }
                        }
                        if filtered.isEmpty {
                            emptyList
                        } else {
                            table(filtered, display: display, summary: summary, prices: prices, width: width)
                            if full && display != .allocation && !editingLots {
                                PaceShelf(data: data, symbols: filtered.filter { $0.item.assetType != "cash" }.map { $0.item.symbol })
                                    .padding(.top, 12)
                            }
                            footer(display).padding(.top, 12)
                        }
                    }
                }
                .frame(width: width).frame(maxWidth: .infinity).padding(.top, 4).padding(.bottom, 80)
            }.refreshable { await store.refresh() }.scrollDismissesKeyboard(.interactively)
        }
        .clipped()
        .background { AurynBackdrop() }
        .disclosureGroupStyle(AurynDisclosure())
        .sheet(item: $sheet, onDismiss: { ledgerVersion += 1 }) { which in
            switch which {
            case .newPosition: PositionEditor(item: nil)
            case .balances:
                BalancePage(summary: summary ?? PortfolioSummary(data.workspace.positions, portfolioQuotes()),
                            showValue: data.marketEnabled && data.access.features.portfolio,
                            onSaved: { balanceVersion += 1 })
            case .ledger: LedgerPage(startRecording: true)
            }
        }
        .sheet(isPresented: $showPortfolioDelivery) { AlertPreferences() }
        .sheet(isPresented: $showLedger, onDismiss: { ledgerVersion += 1 }) { LedgerPage() }
        .fullScreenCover(item: $tool) { NativeDestination(module: $0) }
        .sheet(item: $edited) { item in PositionEditor(item: item) }
    }

    private var controls: some View {
        DeskHeading(title: "Portfolio", subtitle: data.demo ? "Sample · USD" : nil)
    }
    @ViewBuilder private var accountActions: some View {
        if !data.demo && data.access.features.portfolio {
            let layout = size > .xLarge ? AnyLayout(VStackLayout(spacing: 8))
                                          : AnyLayout(HStackLayout(spacing: 8))
            VStack(spacing: 6) {
                layout {
                    if writable {
                        Menu {
                            Button("Add holding",systemImage:"plus.circle"){ sheet = .newPosition }.accessibilityIdentifier("portfolio.Add")
                            Button("Record transaction",systemImage:"square.and.pencil"){sheet = .ledger}
                            if full && data.access.features.advanced == true && data.access.preview == nil {
                                Button("Portfolio alerts",systemImage:"bell"){showPortfolioDelivery=true}.accessibilityIdentifier("portfolio.alerts")
                            }
                        } label: {
                            VStack(spacing:4){
                                Image(systemName:"plus.circle").foregroundStyle(Paint.violet)
                                Text("Manage").font(.caption.weight(.semibold)).foregroundStyle(Paint.ink)
                            }.frame(maxWidth:.infinity,minHeight:44).padding(9).aurynGlass(cornerRadius:18)
                        }.accessibilityIdentifier("portfolio.Transactions")
                    }
                    action("History", icon: "list.bullet.rectangle", id: "Ledger") { showLedger = true }
                        .accessibilityLabel("Transaction history")
                    action("Balances", icon: "banknote", id: "Cash") { sheet = .balances }
                }
            }.padding(.vertical,10)
        }
    }
    private func action(_ title: String, icon: String, id: String, perform: @escaping () -> Void) -> some View {
        let layout = size > .xLarge ? AnyLayout(HStackLayout(spacing: 10)) : AnyLayout(VStackLayout(spacing: 4))
        return Button(action: perform) {
            layout {
                Image(systemName: icon).font(.body.weight(.medium)).foregroundStyle(Paint.violet)
                Text(title).font(.caption.weight(.semibold)).foregroundStyle(Paint.ink)
                    .minimumScaleFactor(0.78)
            }.frame(maxWidth: .infinity, minHeight: 44, alignment: size > .xLarge ? .leading : .center)
            .contentShape(Rectangle())
        }.buttonStyle(.plain).padding(9).aurynGlass(cornerRadius:18).accessibilityIdentifier("portfolio." + id)
    }
    private func tableControls(display: PositionMode, count: Int) -> some View {
        let layout = size > .xxLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2)) : AnyLayout(HStackLayout(spacing: 4))
        return layout {
            let unit = editingLots ? (count == 1 ? "record" : "records") : (count == 1 ? "holding" : "holdings")
            Text("\(count) \(unit)")
                .font(.subheadline.weight(.medium)).frame(maxWidth: .infinity, alignment: .leading)
            HStack(spacing: 0) {
                if display != .allocation && market {
                    Menu {
                        Picker("Holding columns", selection: $mode) {
                            ForEach(modes.filter { $0 != .allocation }, id: \.self) { option in
                                Text(option.rawValue).tag(option)
                            }
                        }
                        if display == .market {
                            Toggle("Show units and weight bars", isOn: $showPositionDetails)
                        }
                    } label: {
                        HStack(spacing: 5) {
                            Text(display.rawValue)
                            Image(systemName: "chevron.down").font(.caption2.weight(.medium))
                        }.frame(minHeight: 44).padding(.leading, 9).padding(.trailing, 5)
                    }.accessibilityLabel("Holding columns").accessibilityValue(display.rawValue)
                }
                Button {
                    let opening = !filtering && query.isEmpty
                    if !opening {
                        filterFocused = false
                        query = ""
                    }
                    let animate = !reduceMotion && data.workspace.positions.count <= 24
                    withAnimation(animate ? .smooth(duration: 0.16) : nil) { filtering = opening }
                } label: {
                    Image(systemName: filtering || !query.isEmpty ? "xmark" : "magnifyingglass")
                        .frame(width: 44, height: 44)
                }.accessibilityLabel(filtering || !query.isEmpty ? "Clear holding filter" : "Filter holdings")
                Menu {
                    Picker("Order", selection: Binding(get: { !market && ordering == .value ? HoldingOrder.saved : ordering }, set: { ordering = $0 })) {
                        Text("Market value").tag(HoldingOrder.value).disabled(!market)
                        Text("Saved order").tag(HoldingOrder.saved)
                        Text("Symbol").tag(HoldingOrder.name)
                    }
                    if writable {
                        Button(editingLots ? "Group lots" : "Edit lots", systemImage: "square.stack") { editingLots.toggle() }
                    }
                    if writable && data.access.features.portfolio { importAction }
                    if data.marketEnabled {
                        Button("Refresh prices", systemImage: "arrow.clockwise") { store.reloadPrices() }
                            .disabled(store.updatingPrices)
                    }
                } label: {
                    Image(systemName: ordering == .name ? "textformat.abc" : "arrow.up.arrow.down")
                        .frame(width: 44, height: 44)
                }.accessibilityLabel("Sort and refresh holdings")
            }.font(.footnote.weight(.medium))
                .foregroundStyle(Paint.violet)
        }
        .padding(.vertical, 4)
    }
    private var importAction: some View {
        Button("Import holdings", systemImage: "tray.and.arrow.down") { tool = .imports }
            .frame(minHeight: 44).accessibilityIdentifier("portfolio.import")
    }
    @ViewBuilder private var emptyList: some View {
        if !query.isEmpty {
            Caption("No matching holdings.")
            Button("Clear filter") { query = ""; filtering = false }.frame(minHeight: 44)
        } else {
            if writable && data.access.features.portfolio { importAction }
            Text("No holdings yet").font(.body.weight(.medium)).padding(.top, 18)
            Caption(writable ? "Add a holding to track its value. Transactions are recorded separately." : "There are no saved holdings in this account.")
        }
    }
    @ViewBuilder private func allocation(_ summary: PortfolioSummary) -> some View {
        if summary.value > 0 {
            HoldingScenario(summary: summary)
            Surface(inset: 14, gap: 9) {
                AllocationRing(summary: summary)
            }.padding(.bottom, 10)
            ExposureGrid(data: data, summary: summary).padding(.bottom, 10)
        } else if summary.count > 0 {
            Caption(store.updatingPrices ? "Checking USD prices…" : "Allocation requires a USD price for at least one investment.")
        } else if summary.cash > 0 { Caption("Cash is excluded from investment weights.") }
    }
    @ViewBuilder private func holdingLabel(_ item: Workspace.Position, row: QuoteRow?, display: PositionMode,
                                           total: Double, width: CGFloat, wide: Bool, sharedWeight: Bool) -> some View {
        if display == .market && !wide {
            MobileHolding(item: item, row: row, total: total, sharedWeight: sharedWeight,
                          width: width, detailed: showPositionDetails || editingLots)
        } else {
            let cells = PositionCells(item: item, price: row, mode: display, total: total)
            if display != .market {
                positionLine(cells, width: width, compact: width < 330 || size > .xLarge)
            } else if cells.long || number(item.quantity, digits: 8).count > 12 {
                MobileHolding(item: item, row: row, total: total, sharedWeight: sharedWeight, width: width)
            } else {
                HoldingsLine(item: item, price: row, total: total, width: width)
            }
        }
    }
    private func table(_ items: [HoldingGroup], display: PositionMode, summary: PortfolioSummary, prices: [String: QuoteRow], width: CGFloat) -> some View {
        let wide = width >= 660 && size <= .xLarge
        let compact = width < 330 || size > .xLarge
        let showColumns = !compact && (display != .market || wide)
        let close = display == .cost ? nil : summary.sharedCloseLabel
        return Section {
            ForEach(items) { group in
                let item = group.item
                let row = prices[item.symbol]
                let label = holdingLabel(item, row: row, display: display, total: summary.value, width: width, wide: wide, sharedWeight: group.count > 1 && !wide)
                VStack(alignment: .leading, spacing: 0) {
                    Group {
                        if item.assetType == "cash" || (editingLots && writable) {
                            Button { if writable && group.count == 1 { edited = item } } label: { label }
                                .buttonStyle(.plain).disabled(!writable || group.count > 1)
                        } else {
                            TickerButton(symbol: item.symbol) { label }
                        }
                    }
                    .contextMenu {
                        if writable && group.count == 1 {
                            Button("Edit holding", systemImage: "pencil") { edited = item }
                        } else if writable {
                            Button("Edit individual lots", systemImage: "square.stack") { editingLots = true }
                        }
                    }
                    holdingExtras(group, row: row, display: display, wide: wide, total: summary.value, sharedClose: close != nil)
                    Divider()
                }
            }
        } header: {
            if close != nil || showColumns {
                VStack(alignment: .leading, spacing: 2) {
                    if let close {
                        Label(close, systemImage: "clock")
                            .foregroundStyle(close.contains("Stale") ? Paint.amber : Paint.muted)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    if showColumns {
                        if display == .market {
                            HoldingsLine(item: nil, price: nil, total: 0, width: width)
                        } else {
                            columns("Symbol", display.columns.0, display.columns.1, width: width, tint: Paint.muted)
                        }
                    }
                    Divider().padding(.top, 6)
                }.font(.caption.weight(.medium)).foregroundStyle(Paint.muted)
                    .padding(.top, 7).background(.regularMaterial)
            }
        }
    }

    // A grouped row navigates to research. Its separate menu only edits original lots.
    @ViewBuilder private func lotMenu(_ group: HoldingGroup) -> some View {
        if writable {
            Menu {
                ForEach(group.lots.indices, id: \.self) { index in
                    let lot = group.lots[index]
                    let units = number(lot.quantity, digits: 10)
                    let price = lot.currency.map { money(lot.cost, $0, detail: true) } ?? "—"
                    let basis = lot.cost > 0 ? price : "—"
                    Button("Lot \(index + 1) · \(units) × \(basis)") { edited = lot }
                }
            } label: {
                HStack(spacing: 4) {
                    Text("\(group.count) lots").monospacedDigit()
                    Image(systemName: "chevron.down").font(.caption2.weight(.medium))
                }
                .foregroundStyle(Paint.violet)
                .frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
            }.accessibilityLabel("Choose a \(group.item.symbol) lot to edit")
        } else {
            Text("\(group.count) lots").foregroundStyle(Paint.muted)
        }
    }
    @ViewBuilder private func holdingExtras(_ group: HoldingGroup, row: QuoteRow?,
                                           display: PositionMode, wide: Bool, total: Double, sharedClose: Bool) -> some View {
        let grouped = group.count > 1
        let stale = row?.quote?.stale == true && display != .cost
        if grouped {
            let mobile = display == .market && !wide
            let layout = size > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 1))
                                        : AnyLayout(HStackLayout(spacing: 10))
            layout {
                if mobile, let price = row?.price {
                    let value = price * group.item.quantity
                    if showPositionDetails {
                        if total > 0 { HoldingWeight(share: value / total) }
                    } else {
                        HoldingMeta(value: value, total: total, move: row?.dayMove(symbol: group.item.symbol), stale: stale,
                                    stacked: size > .large)
                    }
                }
                lotMenu(group).font(.caption.weight(.medium)).layoutPriority(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.vertical, writable ? 0 : 5)
        }
        if display != .cost, !sharedClose, let row, stale || row.extendedSession != nil {
            let status = row.caption(at: Date(), symbol: group.item.symbol, timeZone: quoteZone)
            Label(status, systemImage: "clock")
                .font(.caption).foregroundStyle(status.contains("Stale") ? Paint.amber : Paint.muted)
                .padding(.bottom, 6)
        }
    }

    @ViewBuilder private func footer(_ display: PositionMode) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if display == .cost { Caption("Average costs use your recorded currency. A dash means the cost or currency is missing.") }
            if display != .cost { Caption("Indicative USD quotes may be delayed. Tap a symbol for its date. A dash means data is missing.") }
            if !data.demo {
                Caption("Records loaded " + data.received.formatted(date: .abbreviated, time: .shortened))
                if writable {
                    Caption("Touch and hold a row to edit it. Average costs combine known costs in the same currency.")
                }
            }
        }
    }

    @ViewBuilder private func positionLine(_ cells: PositionCells, width: CGFloat, compact: Bool) -> some View {
        Group {
            if compact || cells.long || (width < 450 && (cells.first.count > 11 || cells.second.count > 12)) {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 8) {
                        if cells.symbol != "Cash" { CompanyMark(symbol: cells.symbol, size: 28) }
                        Text(cells.symbol).font(.subheadline.weight(.medium))
                    }
                    if let units = cells.units { ValueLine("Units", units) }
                    ValueLine(cells.leftLabel, cells.first)
                    ValueLine(cells.rightLabel, cells.second)
                }.padding(.vertical, 8)
            } else {
                columns(cells.symbol, cells.first, cells.second, width: width, tint: cells.tint)
                    .font(.subheadline).monospacedDigit().frame(minHeight: 46)
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle()).accessibilityElement(children: .ignore)
            .accessibilityLabel("\(cells.symbol), \(cells.leftLabel) \(cells.first), \(cells.rightLabel) \(cells.second)")
    }

    private func columns(_ symbol: String, _ left: String, _ right: String, width: CGFloat, tint: Color) -> some View {
        HStack(spacing: 6) {
            HStack(spacing: 7) {
                if symbol != "Symbol" && symbol != "Cash" && (width >= 600 || (width >= 340 && symbol.count <= 5)) {
                    CompanyMark(symbol: symbol, size: 26)
                }
                Text(symbol).fontWeight(.medium)
            }.frame(width: width * 0.25, alignment: .leading)
            Text(left).frame(maxWidth: .infinity, alignment: .trailing)
            Text(right).foregroundStyle(tint).fontWeight(.medium).frame(width: width * 0.36, alignment: .trailing)
        }.lineLimit(1).minimumScaleFactor(0.80).padding(.vertical, 3)
    }
}

private func movementText(_ value: Double?) -> String {
    if let value, value == 0 { return value.formatted(.number.precision(.fractionLength(2))) + "%" }
    return pct(value)
}

// A small but nonzero exposure should not look like an empty position.
private func weightText(_ share: Double, detailed: Bool = false) -> String {
    guard share.isFinite, share >= 0 else { return "—" }
    if share > 0 && share < (detailed ? 0.0001 : 0.001) {
        return "<" + number(detailed ? 0.01 : 0.1) + "%"
    }
    return number(100 * share, digits: detailed ? 2 : 1) + "%"
}

private struct HoldingWeight: View {
    let share: Double
    var body: some View {
        let fraction = min(1, max(0, share))
        let label = weightText(fraction)
        HStack(spacing: 8) {
            Text("Weight")
            GeometryReader { track in
                Capsule().fill(Paint.hairline)
                    .overlay(alignment: .leading) {
                        Capsule().fill(LinearGradient(colors: [Paint.violet, Paint.blue], startPoint: .leading, endPoint: .trailing)).frame(width: track.size.width * CGFloat(fraction))
                    }
            }.frame(height: 4).accessibilityHidden(true)
            Text(label).monospacedDigit()
        }.font(.caption).foregroundStyle(Paint.muted)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Weight in priced investments").accessibilityValue(label)
    }
}

// A shared baseline keeps the lot menu beside the metrics, outside the
// research link. No separate action strip is needed on a grouped position.
private struct HoldingMeta: View {
    let value: Double
    let total: Double
    let move: Double?
    let stale: Bool
    let stacked: Bool

    var body: some View {
        let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 3))
                             : AnyLayout(HStackLayout(spacing: 8))
        if total > 0 || move != nil {
            layout {
                if total > 0 {
                    HoldingWeight(share: value / total)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                if let move {
                    Text((stale ? "Last move " : "Day ") + movementText(move))
                        .fontWeight(.semibold).padding(.horizontal, 7).padding(.vertical, 3)
                        .background(Paint.direction(move).opacity(0.09), in: Capsule())
                        .fixedSize(horizontal: false, vertical: true)
                        .foregroundStyle(move == 0 ? Paint.muted : Paint.direction(move))
                }
            }.font(.caption).monospacedDigit().foregroundStyle(Paint.muted).privacySensitive()
        }
    }
}

private struct MobileHolding: View {
    @Environment(\.dynamicTypeSize) private var type
    let item: Workspace.Position
    let row: QuoteRow?
    let total: Double
    let sharedWeight: Bool
    let width: CGFloat
    var detailed = true
    private var cash: Bool { item.assetType == "cash" }
    private var cost: Double? {
        guard item.currency == "USD", item.cost > 0, !cash else { return nil }
        return item.quantity * item.cost
    }
    private var name: some View {
        HStack(spacing: 8) {
            if cash { Glyph(name: "banknote", color: Paint.green) }
            else { CompanyMark(symbol: item.symbol, size: 38) }
            VStack(alignment: .leading, spacing: 3) {
                Text(cash ? "Cash" : item.symbol).font(.body.weight(.semibold))
                    .foregroundStyle(Paint.ink).lineLimit(1).minimumScaleFactor(0.85)
                if let title = cash ? item.currency : row?.company?.name, !title.isEmpty,
                   cash || title.uppercased() != item.symbol {
                    Text(title).font(.caption).lineLimit(type.isAccessibilitySize ? nil : 2)
                        .foregroundStyle(Paint.muted)
                }
            }
        }
    }
    private func amounts(value: Double?, label: String, stacked: Bool) -> some View {
        VStack(alignment: stacked ? .leading : .trailing, spacing: 3) {
            Text(label).font(.body.weight(.semibold)).foregroundStyle(Paint.ink)
                .lineLimit(1).minimumScaleFactor(0.74)
            if let cost, let value, cost > 0 {
                let gain = value - cost
                let amount = money(gain)
                let rate = movementText(gain / cost * 100)
                ViewThatFits(in: .horizontal) {
                    Text("\(amount)  \(rate)").fixedSize()
                    VStack(alignment: stacked ? .leading : .trailing, spacing: 2) {
                        ReadingValue(value: amount)
                        ReadingValue(value: rate)
                    }
                }.font(.caption.weight(.medium))
                    .foregroundStyle(gain == 0 ? Paint.muted : Paint.direction(gain))
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("Unrealized \(amount), \(rate)")
            } else if !cash {
                Text(value == nil ? "Price unavailable" : "USD cost unavailable").font(.caption).foregroundStyle(Paint.muted)
            }
        }.monospacedDigit().privacySensitive()
    }

    private func priceDetails(quote: Double?, stacked: Bool) -> some View {
        let units = number(item.quantity, digits: 10)
        let price = quote.map { " × " + money($0, detail: $0 < 1) } ?? ""
        let move = row?.dayMove(symbol: item.symbol)
        let layout = stacked || (units.count + price.count > 24)
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 5))
            : AnyLayout(HStackLayout(spacing: 6))
        return layout {
            Text("\(units) units\(price)").foregroundStyle(Paint.muted)
                .frame(maxWidth: .infinity, alignment: .leading).privacySensitive()
            if quote != nil, let move {
                HStack(spacing: 5) {
                    Text(row?.quote?.stale == true ? "Last move" : "Day").foregroundStyle(Paint.muted)
                    Text(movementText(move)).fontWeight(.medium)
                        .foregroundStyle(move == 0 ? Paint.muted : Paint.direction(move))
                }.fixedSize(horizontal: true, vertical: false)
            }
        }.font(.caption).monospacedDigit()
    }
    var body: some View {
        let quote: Double? = cash ? nil : row?.price
        let value: Double? = item.confirmedCash ? item.quantity : quote.map { $0 * item.quantity }
        let label = value.map { money($0) } ?? (cash ? number(item.quantity, digits: 10) : "—")
        let symbolWidth = CGFloat(item.symbol.count) * (type >= .xLarge ? 12 : 10)
        let stacked = type > .xLarge || label.count > 13 || symbolWidth + 50 > width * 0.41 || width < 322
        let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6))
                             : AnyLayout(HStackLayout(alignment: .top, spacing: 8))
        VStack(alignment: .leading, spacing: detailed ? 7 : 4) {
            layout {
                name.frame(maxWidth: .infinity, alignment: .leading)
                amounts(value: value, label: label, stacked: stacked)
                    .frame(maxWidth: stacked ? .infinity : width * 0.59, alignment: stacked ? .leading : .trailing)
            }
            if !cash {
                if detailed {
                    priceDetails(quote: quote, stacked: stacked)
                    if !sharedWeight, let value, total > 0 { HoldingWeight(share: value / total) }
                } else if !sharedWeight, let value {
                    HoldingMeta(value: value, total: total, move: row?.dayMove(symbol: item.symbol), stale: row?.quote?.stale == true, stacked: stacked)
                }
            }
        }.frame(minHeight: 44, alignment: .leading)
            .padding(.top, 11).padding(.bottom, sharedWeight ? 0 : 11).multilineTextAlignment(.leading)
            .frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
    }
}

private struct ExposureGrid: View {
    @EnvironmentObject private var store: Store
    let data: Snapshot
    let summary: PortfolioSummary
    private func share(_ value: Double) -> String {
        weightText(value / summary.value)
    }
    private var sectors: [(String, Double)] {
        let crypto = Set(data.workspace.positions.filter { $0.assetType == "crypto" }.map(\.symbol))
        var values: [String: Double] = [:]
        for (symbol, amount) in summary.weights {
            let sector = store.quote(for: symbol)?.company?.sector?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            let group = crypto.contains(symbol) || symbol.contains("/") ? "Crypto" : (sector.isEmpty ? "Unclassified" : sector)
            values[group, default: 0] += amount
        }
        return PortfolioSummary.ranked(values)
    }
    var body: some View {
        let top = summary.weights.prefix(3).reduce(0.0) { $0 + $1.1 }
        let groups = sectors
        Surface(gap: 12) {
            Text("Exposure").font(.body.weight(.medium)).foregroundStyle(Paint.ink)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 125), alignment: .leading)], spacing: 12) {
                if let first = summary.weights.first {
                    Readout(name: "Largest · " + first.0, value: share(first.1), color: Paint.violet)
                }
                if summary.weights.count > 3 {
                    Readout(name: "Top 3 combined", value: share(top), color: Paint.green)
                }
            }
            if let limit = store.preferences.concentrationLimit {
                let flagged = summary.weights.filter { $0.1 * 100 / summary.value >= limit }.map { $0.0 }
                if !flagged.isEmpty {
                    Label("At or above " + number(limit) + "% · " + flagged.joined(separator: ", "), systemImage: "flag.fill")
                        .font(.footnote.weight(.medium)).foregroundStyle(Paint.amber)
                }
            }
            Divider()
            Text("Sector exposure").font(.subheadline.weight(.medium))
            ForEach(groups.indices, id: \.self) { i in
                VStack(spacing: 5) {
                    ValueLine(groups[i].0, share(groups[i].1))
                    let fraction = CGFloat(min(1, max(0, groups[i].1 / summary.value)))
                    GeometryReader { track in
                        Capsule().fill(Paint.hairline)
                            .overlay(alignment: .leading) {
                                Capsule().fill(i == 0 ? Paint.violet : Paint.green)
                                    .frame(width: max(0, track.size.width) * fraction)
                            }
                    }.frame(height: 4).accessibilityHidden(true)
                }
            }
            Caption("Share of priced investments. Excludes cash, managed funds and borrowing.")
            if store.preferences.cashReservePercent != nil || store.preferences.maxLossPercent != nil {
                Divider()
                Text("Your limits").font(.subheadline.weight(.medium))
                if summary.priced == summary.count && !summary.older && !summary.partialCash && !store.updatingPrices {
                    let assets = summary.value + summary.cash
                    if let floor = store.preferences.cashReservePercent {
                        let reserve = assets * floor / 100
                        ValueLine("Reserve · " + number(floor) + "%", money(reserve))
                        ValueLine(summary.cash < reserve ? "Reserve shortfall" : "Cash over reserve", money(abs(summary.cash - reserve)))
                    }
                    if let cap = store.preferences.maxLossPercent {
                        ValueLine("Loss budget · " + number(cap) + "%", money(assets * cap / 100))
                    }
                    Caption("Limits use investments plus recorded USD cash, before any debt.")
                } else {
                    Caption("Limits need current prices and confirmed USD cash.")
                }
            }
        }
    }
}

private struct HoldingsLine: View {
    @Environment(\.timeZone) private var quoteZone
    let item: Workspace.Position?
    let price: QuoteRow?
    let total: Double
    let width: CGFloat
    private var heading: Bool { item == nil }
    private var cash: Bool { item?.assetType == "cash" }
    private var value: Double? {
        guard let item else { return nil }
        if cash { return item.confirmedCash ? item.quantity : nil }
        return price?.price.map { $0 * item.quantity }
    }
    private var gain: Double? {
        guard let value, let item, !cash, item.cost > 0, item.currency == "USD" else { return nil }
        return value - item.cost * item.quantity
    }
    private var weight: String {
        guard !cash, let value, total > 0 else { return "—" }
        return weightText(value / total)
    }
    private var cost: String {
        guard let item, !cash, let code = item.currency, item.cost > 0 else { return "—" }
        return money(item.cost, code, detail: item.cost < 1)
    }
    private var units: String {
        guard let item else { return "" }
        if cash { return item.currency ?? "—" }
        return number(item.quantity, digits: 8) + " @ " + cost
    }
    private var rate: String {
        guard let gain, let item, item.quantity > 0 else { return "—" }
        return movementText(100 * gain / (item.cost * item.quantity))
    }
    private func cell(_ title: String, _ primary: String, _ secondary: String, _ fraction: CGFloat,
                      color: Color = .primary, detail: Color = Paint.muted, start: Bool = false) -> some View {
        VStack(alignment: start ? .leading : .trailing, spacing: 5) {
            Text(heading ? title : primary)
                .font(heading ? .caption.weight(.medium) : .subheadline.weight(.medium))
                .foregroundStyle(heading ? Paint.muted : color)
            if !heading {
                Text(secondary).font(.caption).foregroundStyle(detail)
            }
        }.lineLimit(1).minimumScaleFactor(0.75)
            .frame(width: (width - 32) * fraction, alignment: start ? .leading : .trailing)
    }
    private var valueStamp: String {
        guard !cash, let price, price.quote?.stale != true, price.extendedSession == nil else { return "" }
        return price.compactStamp(at: Date(), symbol: item?.symbol, timeZone: quoteZone)
    }
    var body: some View {
        let leftWidth = max(0, width - 32) * 0.29
        let move = price?.dayMove(symbol: item?.symbol ?? "")
        let currentGain = gain
        HStack(spacing: 8) {
            if let item {
                HStack(spacing: 7) {
                    if !cash {
                        CompanyMark(symbol: item.symbol, size: 32)
                    }
                    VStack(alignment: .leading, spacing: 5) {
                        Text(cash ? "Cash" : item.symbol).font(.body.weight(.semibold))
                        Text(units).font(.caption).foregroundStyle(Paint.muted)
                    }.lineLimit(2).minimumScaleFactor(0.85)
                }.frame(width: leftWidth, alignment: .leading)
            } else {
                Text("Holding").frame(width: leftWidth, alignment: .leading)
            }
            cell("Weight", weight, cash ? "" : "of priced", 0.11)
            cell("Price / move", cash ? "—" : (price?.priceText ?? "—"), cash ? "" : movementText(move), 0.17,
                 detail: (move ?? 0) == 0 ? Paint.muted : Paint.direction(move))
            cell("Value", value.map { money($0) } ?? "—", valueStamp, 0.21)
            cell("Unrealized", currentGain.map { money($0) } ?? "—", rate, 0.22,
                 color: Paint.direction(currentGain), detail: Paint.direction(currentGain))
        }.monospacedDigit().padding(.vertical, heading ? 2 : 12)
            .contentShape(Rectangle()).accessibilityElement(children: .combine)
    }
}

private struct PositionCells {
    let symbol: String
    let first: String
    let second: String
    let leftLabel: String
    let rightLabel: String
    var tint: Color = .primary
    var units: String? = nil
    var long: Bool { symbol.count > 8 || first.count > 12 || second.count > 13 }
    init(item: Workspace.Position, price: QuoteRow?, mode: PositionMode, total: Double) {
        let cash = item.assetType == "cash"
        symbol = cash ? "Cash" : item.symbol
        leftLabel = mode.columns.0
        rightLabel = mode.columns.1
        let current = cash ? nil : price?.price
        let value = current.map { $0 * item.quantity }
        switch mode {
        case .cost:
            first = number(item.quantity, digits: 10)
            if cash { second = item.currency ?? "—" }
            else if let code = item.currency, item.cost > 0 {
                second = code == "USD" ? money(item.cost, detail: true) : number(item.cost, digits: 8) + " " + code
            } else { second = "—" }
        case .market:
            if !cash { units = number(item.quantity, digits: 10) }
            first = cash ? "—" : price?.priceText ?? "—"
            second = item.confirmedCash ? money(item.quantity) : value.map { money($0) } ?? "—"
        case .returns:
            if let current, item.currency == "USD", item.cost > 0, !cash {
                let delta = current - item.cost
                first = money(delta * item.quantity)
                second = movementText(delta / item.cost * 100)
                tint = Paint.direction(delta)
            } else { first = "—"; second = "—" }
        case .allocation:
            first = value.map { money($0) } ?? "—"
            if let value, total > 0 { second = weightText(value / total, detailed: true) }
            else { second = "—" }
        }
    }
}

private enum WatchMove: String, CaseIterable {
    case all = "All", up = "Up", down = "Down", flat = "Flat", missing = "No change data"
    var color: Color {
        switch self {
        case .up: return Paint.green
        case .down: return Paint.loss
        case .all: return Paint.violet
        case .flat: return Paint.muted
        case .missing: return Paint.amber
        }
    }
    static func category(_ change: Double?) -> WatchMove {
        guard let change else { return .missing }
        return change == 0 ? .flat : (change > 0 ? .up : .down)
    }
}

private struct WatchSchedule: Decodable {
    struct Event: Decodable {
        let symbol, date, kind: String
        let actual: Double?
    }
    let events: [Event]
    let eventsReady: Bool?
    let issues: [String]
}

struct WatchPage: View {
    @EnvironmentObject private var store: Store
    let data: Snapshot
    @Binding var query: String
    @State private var sortOverride = ""
    @State private var dateOrder = ""
    @State private var savedDates: [String: String] = [:]
    private var dates: [String: String] { dateOrder == order ? savedDates : [:] }
    @State private var dateIssue: String?
    @State private var loadingDates = false
    @State private var dateRetry = 0
    private var canUseEvents: Bool {
        !data.demo && data.marketEnabled && data.access.features.home == true && data.access.features.news == true
    }
    private var order: String {
        let key = sortOverride.isEmpty ? store.preferences.watchSort : sortOverride
        if key == "event" && !canUseEvents { return "name" }
        if key == "review" && data.demo { return "name" }
        if ["magnitude","change"].contains(key) && !(data.marketEnabled || data.demo) { return "name" }
        return ["change","magnitude","review","event","saved"].contains(key) ? key : "name"
    }
    private var dateKey: String {
        let sort = order
        guard sort == "event" || sort == "review" else { return "" }
        return sort + String(dateRetry) + "|" + String(data.received.timeIntervalSinceReferenceDate)
            + "|" + all.joined(separator: ",")
    }
    @MainActor private func refreshWatchlist() async {
        let previous = data.received
        await store.refresh()
        // A replacement snapshot already restarts dateKey. A second
        // invalidation would cancel a fresh batch and request it again.
        if store.snapshot?.received == previous { dateRetry += 1 }
    }
    @MainActor private func loadDates() async {
        guard !Task.isCancelled else { return }
        if dateOrder != order || all.isEmpty {
            savedDates = [:]
            dateOrder = order
        }
        dateIssue = nil
        loadingDates = false
        guard !all.isEmpty, order == "event" || order == "review" else { return }
        loadingDates = true
        defer { if !Task.isCancelled { loadingDates = false } }
        do {
            var result: [String: String] = [:]
            var partial = false
            if order == "review" {
                let reply: Datum = try await store.request("documents", ["kind":"note"])
                for record in reply["documents"].list {
                    if let date = record["body"]["reviewDate"].string, !date.isEmpty {
                        result[record["key"].text] = date
                    }
                }
            } else {
                let stocks = data.workspace.watchlist.map(\.symbol).filter { !$0.contains("/") }
                let day = DateFormatter()
                day.locale = Locale(identifier: "en_US_POSIX")
                day.timeZone = TimeZone(identifier: "America/New_York")
                day.dateFormat = "yyyy-MM-dd"
                let today = day.string(from: Date())
                for start in stride(from: 0, to: stocks.count, by: 30) {
                    let names = stocks.dropFirst(start).prefix(30).joined(separator: ",")
                    let feed: WatchSchedule = try await store.request("home-feed", ["symbols": names, "kind":"events"])
                    try Task.checkCancellation()
                    if feed.eventsReady == false || !feed.issues.isEmpty { partial = true }
                    for event in feed.events where event.kind.localizedCaseInsensitiveContains("earn") && event.date >= today {
                        if event.date > today || event.actual == nil {
                            result[event.symbol] = min(event.date, result[event.symbol] ?? "9999")
                        }
                    }
                }
            }
            try Task.checkCancellation()
            savedDates = result
            if partial { dateIssue = "Some earnings dates are unavailable." }
        } catch { if !Task.isCancelled { dateIssue = failureText(error) } }
    }
    @State private var asset = "All assets"
    @State private var layout = "Quotes"
    @State private var direction = WatchMove.all
    @State private var finder = false
    @State private var removing: String?
    @State private var removed: String?
    @State private var failure: String?
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Namespace private var watchSelection

    private var market: Bool { data.marketEnabled || data.demo }
    private var writable: Bool { !data.demo && data.access.preview == nil }
    private var all: [String] { data.workspace.watchlist.map(\.symbol) }
    private var layouts: [String] {
        ["Quotes", "1M trends"] + (data.access.features.technicals == true ? ["Pace"] : [])
    }
    private func watchRows(_ symbols: [String]) -> (visible: [String], totals: [WatchMove: Int]) {
        let term = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let exact = term.uppercased()
        let sort = order
        let dates = self.dates
        let byChange = sort == "magnitude" || sort == "change"
        var totals: [WatchMove: Int] = [.all: 0]
        var moves: [String: Double] = [:]
        var list: [String] = []
        // Use one validated quote per symbol for counts, filtering and ordering.
        for symbol in symbols {
            guard asset == "All assets" || (asset == "Crypto") == symbol.contains("/") else { continue }
            let row = market ? store.quote(for: symbol) : nil
            guard term.isEmpty || symbol.localizedCaseInsensitiveContains(term)
                || row?.company?.name?.localizedCaseInsensitiveContains(term) == true else { continue }
            // Use the same symbol as the displayed row, including price-only
            // responses that omit the company object. Never treat missing as flat.
            let change = row?.dayMove(symbol: symbol)
            let category = WatchMove.category(change)
            totals[.all, default: 0] += 1
            totals[category, default: 0] += 1
            guard !market || direction == .all || direction == category else { continue }
            if byChange, let change { moves[symbol] = sort == "change" ? change : abs(change) }
            list.append(symbol)
        }
        if sort != "saved" {
            list.sort { a, b in
                if sort == "event" || sort == "review" {
                    let x = dates[a] ?? "9999", y = dates[b] ?? "9999"
                    if x != y { return x < y }
                }
                if byChange {
                    let x = moves[a] ?? -Double.infinity, y = moves[b] ?? -Double.infinity
                    if x != y { return x > y }
                }
                return a < b
            }
            // Compare a ticker once per row, never once per sort comparison.
            if !exact.isEmpty, let hit = list.firstIndex(where: { $0.uppercased() == exact }), hit > 0 {
                let symbol = list.remove(at: hit)
                list.insert(symbol, at: 0)
            }
        }
        return (list, totals)
    }
    var body: some View {
        let all = self.all
        let (list, totals) = watchRows(all)
        let held = Set(data.workspace.positions.filter { $0.assetType != "cash" }.map(\.symbol))
        ContentPage {
            header
            if all.isEmpty && writable { followButton }
            if !all.isEmpty {
                if market { moves(totals).sensoryFeedback(.selection, trigger: direction) }
                HStack(spacing: 6) {
                    SearchField(term: $query, prompt: "Filter watchlist")
                    sortMenu
                    if writable { followButton }
                }
                if asset != "All assets" {
                    Button(asset + " only", systemImage: "xmark.circle.fill") { asset = "All assets" }
                        .font(.footnote.weight(.medium)).frame(minHeight: 44).accessibilityHint("Clear asset filter")
                }
                if loadingDates && dates.isEmpty && !store.updatingPrices { WaitingLine("Checking dates") }
                if let dateIssue { RetryLine(message: dateIssue) { dateRetry += 1 } }
                if !loadingDates && dateIssue == nil && (order == "review" || order == "event") {
                    let name = order == "review" ? "review" : "earnings"
                    Caption(dates.isEmpty ? "No \(name) dates found. Showing symbols in order." : "Earliest \(name) dates first")
                }
                if market {
                    AurynTabs(items: layouts, selection: $layout)
                }
            }
            if let notice = store.priceMessage { RetryLine(message: notice) { store.reloadPrices() } }
            if let failure { Caption(failure) }
            if let removed, !all.contains(removed), writable {
                HStack {
                    Label(removed + " removed", systemImage: "bookmark.slash").font(.subheadline)
                    Spacer()
                    Button("Undo") { Task { await updateWatch(removed, follow: true) } }
                        .frame(minHeight: 44).disabled(store.writing || store.busy)
                }
            }
            if list.isEmpty {
                if all.isEmpty {
                    Text(writable ? "Follow your first company" : "No saved companies").font(.body.weight(.medium))
                    if writable { Caption("Open a company in Research and tap the bookmark to save it here.") }
                } else {
                    Caption("No companies match these filters.")
                    Button("Clear filters") { query = ""; direction = .all; asset = "All assets" }
                        .frame(minHeight: 44)
                }
            } else if market && layout == "Pace" && layouts.contains(layout) {
                PaceShelf(data: data, symbols: list, featured: true)
            } else {
                Surface(inset: 12, gap: 0) {
                    let titleLayout = type > .large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
                                                    : AnyLayout(HStackLayout(spacing: 8))
                    titleLayout {
                        HStack(spacing: 6) {
                            Text("\(list.count) of \(all.count) shown").monospacedDigit()
                            if store.updatingPrices || (loadingDates && !dates.isEmpty) {
                                ActivityMark().accessibilityLabel(store.updatingPrices ? "Updating prices" : "Checking dates")
                            }
                        }.frame(maxWidth: .infinity, minHeight: 24, alignment: .leading)
                        if market { Text(layout == "1M trends" ? "1M trend · Day change" : "Price · Day change") }
                    }.font(.caption.weight(.medium)).foregroundStyle(Paint.muted).padding(.bottom, 8)
                    LazyVGrid(columns: quoteColumns, alignment: .leading, spacing: 0) {
                        ForEach(list, id: \.self) { symbol in
                            quote(symbol, held: held.contains(symbol))
                        }
                    }
                }
                if !data.demo && market { Caption("Quotes may be delayed. Tap a company for its research and quote time.") }
            }
        }.refreshable { await refreshWatchlist() }
            .task(id: dateKey) { await loadDates() }
            .navigationDestination(isPresented: $finder) { WorkspaceSearch(data: data) }
            .confirmationDialog("Remove \(removing ?? "") from your watchlist?",
                                isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }),
                                titleVisibility: .visible, presenting: removing) { symbol in
                Button("Remove", role: .destructive) { Task { await updateWatch(symbol, follow: false) } }
                Button("Cancel", role: .cancel) {}
            }
    }
    @Environment(\.horizontalSizeClass) private var horizontal
    private var quoteColumns: [GridItem] {
        if horizontal == .regular && type <= .large {
            return [GridItem(.adaptive(minimum: 326), spacing: 24, alignment: .top)]
        }
        return [GridItem(.flexible())]
    }
    private func quote(_ symbol: String, held: Bool) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Divider()
            QuoteTile(symbol: symbol, row: store.quote(for: symbol), showTrend: layout == "1M trends",
                      held: held, showPrices: market, updating: store.updatingPrices)
                .contextMenu {
                    if writable {
                        Button("Remove from watchlist", systemImage: "bookmark.slash", role: .destructive) {
                            removing = symbol
                        }.disabled(store.busy || store.writing)
                    }
                }
            if let day = dates[symbol], order == "event" || order == "review" {
                Label((order == "event" ? "Earnings · " : "Review · ") + stampText(day), systemImage: "calendar")
                    .font(.caption.weight(.medium)).foregroundStyle(Paint.violet).padding(.bottom, 9)
            }
        }
    }
    private var header: some View {
        DeskHeading(title: "Watchlist")
    }
    private var followButton: some View {
        Button { finder = true } label: {
            Image(systemName: "plus").frame(width: 44, height: 44).contentShape(Rectangle())
        }.aurynGlass(cornerRadius: 22).accessibilityLabel("Find a company to follow")
    }
    private func moves(_ totals: [WatchMove: Int]) -> some View {
        // Keep the active controls in place as search and price updates land.
        let options = WatchMove.allCases.filter { $0 != .missing || $0 == direction || totals[$0] != nil }
        let columns = type.isAccessibilitySize ? 1 : (type > .xLarge ? 2 : options.count)
        let grid = Array(repeating: GridItem(.flexible(minimum: 0), spacing: 2), count: columns)
        return LazyVGrid(columns: grid, alignment: .leading, spacing: 4) {
            ForEach(options, id: \.self) { item in
                movementButton(item, count: totals[item] ?? 0)
            }
        }
        .animation(reduceMotion ? nil : .smooth(duration: 0.16), value: direction)
        .accessibilityElement(children: .contain).accessibilityLabel("Daily moves")
    }
    private func movementButton(_ item: WatchMove, count: Int) -> some View {
        let chosen = direction == item
        let layout = type.isAccessibilitySize ? AnyLayout(HStackLayout(spacing: 10))
                                              : AnyLayout(VStackLayout(spacing: 2))
        let shape = RoundedRectangle(cornerRadius: 12, style: .continuous)
        return Button { direction = item } label: {
            layout {
                Text("\(count)").font(.system(.title3, design: .rounded, weight: .bold))
                    .monospacedDigit().foregroundStyle(item.color)
                Text(item == .missing ? "Missing" : item.rawValue)
                    .font(.caption.weight(chosen ? .medium : .regular))
                    .foregroundStyle(chosen ? Paint.ink : Paint.muted)
                    .minimumScaleFactor(0.88)
            }
            .frame(maxWidth: .infinity, minHeight: 44)
            .padding(.vertical, 2)
            .background {
                if chosen {
                    shape.fill(item.color.opacity(0.11))
                        .overlay(alignment: .bottom) { Capsule().fill(item.color).frame(width: 18, height: 3) }
                        .matchedGeometryEffect(id: "move", in: watchSelection)
                        .allowsHitTesting(false)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityAddTraits(chosen ? .isSelected : [])
        .accessibilityLabel("\(count) \(item.rawValue)")
    }
    private var sortMenu: some View {
        Menu {
            Picker("Order", selection: Binding(get: { order }, set: { sortOverride = $0 })) {
                Text("Saved order").tag("saved")
                Text("Symbol").tag("name")
                if market {
                    Text("Day change").tag("change")
                    Text("Biggest moves").tag("magnitude")
                }
                if !data.demo { Text("Review date").tag("review") }
                if canUseEvents { Text("Upcoming earnings").tag("event") }
            }
            if !sortOverride.isEmpty { Button("Use account order") { sortOverride = "" } }
            Picker("Type", selection: $asset) {
                ForEach(["All assets", "Securities", "Crypto"], id: \.self) { Text($0).tag($0) }
            }
            if data.marketEnabled {
                Button("Refresh quotes", systemImage: "arrow.clockwise") { store.reloadPrices() }
                    .disabled(store.updatingPrices)
            }
        } label: {
            Image(systemName: asset == "All assets" && sortOverride.isEmpty ? "slider.horizontal.3" : "line.3.horizontal.decrease.circle.fill")
                .font(.body.weight(.medium)).frame(width: 44, height: 44)
                .aurynGlass(cornerRadius: 22, interactive: true)
        }.accessibilityLabel("Sort and filter watchlist").accessibilityValue(asset)
    }
    @MainActor private func updateWatch(_ symbol: String, follow: Bool) async {
        guard writable, !store.writing, !store.busy else { return }
        failure = nil
        do {
            try await store.save("workspace", values: ["op": follow ? "watch" : "unwatch", "symbol": symbol])
            removed = follow ? nil : symbol
            await store.refresh(forcePrices: follow)
        } catch { failure = failureText(error) }
    }
}

private struct HoldingScenario: View {
    let summary: PortfolioSummary
    @State private var ticker = ""
    @State private var move = -10.0
    var body: some View {
        // Resolve the selected holding once per drag sample, including when
        // the previously selected position disappears after a refresh.
        let selection = summary.weights.first(where: { $0.0 == ticker }) ?? summary.weights.first
        let selected = selection?.0 ?? ""
        DisclosureGroup {
            VStack(alignment: .leading, spacing: 8) {
                Picker("Holding", selection: Binding(get: { selected }, set: { ticker = $0 })) {
                    ForEach(summary.weights.indices, id: \.self) { i in
                        Text(summary.weights[i].0).tag(summary.weights[i].0)
                    }
                }.pickerStyle(.menu)
                ValueLine(selected + " price change", pct(move))
                Slider(value: $move, in: -50...50, step: 1)
                    .accessibilityLabel("Hypothetical price change for " + selected)
                    .accessibilityValue(pct(move))
                if let position = selection {
                    let delta = position.1 * move / 100
                    ValueLine("Change in value", money(delta))
                    ValueLine("New priced total", money(summary.value + delta))
                    Caption("Scenario only. Other prices stay fixed. Excludes cash, debt and unpriced holdings.")
                }
            }
        } label: {
            HStack(spacing: 10) {
                Image(systemName: "slider.horizontal.3").foregroundStyle(Paint.violet)
                VStack(alignment: .leading, spacing: 3) {
                    Text("What if a holding moves?").font(.subheadline.weight(.medium))
                    if let position = selection {
                        Caption(selected + " · " + weightText(position.1 / summary.value) + " of priced investments")
                    }
                }
            }.frame(minHeight: 44)
        }.font(.subheadline.weight(.medium)).padding(.vertical, 10)
    }
}
