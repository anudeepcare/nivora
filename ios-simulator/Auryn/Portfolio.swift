import SwiftUI

enum PositionMode: String, CaseIterable {
    case cost = "Holdings", market = "Market", returns = "Returns", allocation = "Weights"
    var columns: (String, String) {
        switch self {
        case .cost: return ("Units", "Avg. cost")
        case .market: return ("Price", "Value")
        case .returns: return ("Gain / loss", "Return")
        case .allocation: return ("Value", "Weight")
        }
    }
}

struct PortfolioSummary {
    let count: Int
    let priced: Int
    let value: Double
    let cash: Double
    let partialCash: Bool
    let older: Bool
    let pricedWithCost: Int
    let basis: Double
    let change: Double
    let weights: [(String, Double)]
    init(_ positions: [Workspace.Position], _ prices: [String: QuoteRow]) {
        var total = 0.0, known = 0.0, unrealized = 0.0, recordedCash = 0.0
        var securities = 0, matched = 0, covered = 0
        var stale = false, unknownCash = false
        var parts: [String: Double] = [:]
        for position in positions {
            if position.assetType == "cash" {
                if position.currency == "USD" { recordedCash += position.quantity } else { unknownCash = true }
                continue
            }
            securities += 1
            guard let row = prices[position.symbol], let price = row.price, position.quantity > 0 else { continue }
            let amount = price * position.quantity
            matched += 1
            total += amount
            parts[position.symbol, default: 0] += amount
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
        count = securities
        priced = matched
        older = stale
        pricedWithCost = covered
        basis = known
        change = unrealized
        weights = parts.map { ($0.key, $0.value) }.sorted { $0.1 == $1.1 ? $0.0 < $1.0 : $0.1 > $1.1 }
    }
}

private enum PositionSheet: String, Identifiable {
    case newPosition, balances, ledger
    var id: String { rawValue }
}

struct Positions: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dynamicTypeSize) private var size
    let data: Snapshot
    @Binding var query: String
    @Binding var mode: PositionMode
    @State private var filtering = false
    @State private var sheet: PositionSheet?
    @State private var edited: Workspace.Position?
    @State private var alphabetical = false
    @State private var tool: Module?

    private var rows: [Workspace.Position] {
        let matching = data.workspace.positions.filter { query.isEmpty || $0.symbol.localizedCaseInsensitiveContains(query) || store.quotes[$0.symbol]?.company?.name?.localizedCaseInsensitiveContains(query) == true }
        return alphabetical ? matching.sorted { $0.symbol < $1.symbol } : matching
    }
    private var modes: [PositionMode] {
        guard data.marketEnabled || data.demo else { return [.cost] }
        return data.access.features.portfolio ? PositionMode.allCases : [.cost, .market]
    }

    var body: some View {
        let summary = PortfolioSummary(data.workspace.positions, store.quotes)
        let display = modes.contains(mode) ? mode : .cost
        let filtered = rows
        GeometryReader { proxy in
            let width = min(1080, max(0, proxy.size.width - 36))
            let compact = width < 315 || size > .xLarge
            let wide = width >= 660 && !compact
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0, pinnedViews: [.sectionHeaders]) {
                    controls
                    if data.access.features.portfolio {
                        portfolioShortcuts.padding(.bottom,10)
                    }
                    if filtering || !query.isEmpty {
                        SearchField(term: $query, prompt: "Filter holdings").padding(.bottom, 10)
                    }
                    if data.marketEnabled || data.demo {
                        if data.access.features.portfolio && !data.workspace.positions.isEmpty {
                            HoldingsHero(data: data, summary: summary)
                            PaceShelf(data: data, symbols: filtered.map { $0.symbol }).padding(.top, 10)
                        }
                        if let message = store.priceMessage {
                            RetryLine(message: message) { store.reloadPrices() }
                        }
                        Picker("Portfolio view", selection: $mode) {
                            ForEach(modes, id: \.self) { item in Text(item.rawValue).tag(item) }
                        }.pickerStyle(.segmented).padding(.vertical, 10)
                    } else {
                        Caption(data.demo ? "Sample records · Fictional quantities and costs" : "Saved records · Market data is unavailable on this account.").padding(.bottom, 10)
                    }
                    if display == .allocation && summary.value > 0 {
                        AllocationRing(summary: summary).padding(.vertical, 10)
                        HoldingScenario(summary: summary)
                    }
                    if filtered.isEmpty {
                        Text(query.isEmpty ? "No holdings yet." : "No matching holdings.").foregroundStyle(.secondary).padding(.vertical, 24)
                    } else {
                        Section {
                            ForEach(filtered) { item in
                                let price = store.quotes[item.symbol]
                                let cells = PositionCells(item: item, price: price, mode: display, total: summary.value)
                                let label = Group {
                                    if display == .market && !compact && !cells.long && (wide || number(item.quantity, digits: 8).count <= 10) {
                                        HoldingsLine(item: item, price: price, total: summary.value, width: width, wide: wide)
                                    } else {
                                        positionLine(cells, width: width, compact: compact)
                                    }
                                }
                                Group {
                                    if item.assetType == "cash" {
                                        Button {
                                            if !data.demo { edited = item }
                                        } label: { label }
                                        .buttonStyle(.plain).disabled(data.demo)
                                    } else {
                                        TickerButton(symbol: item.symbol) { label }
                                    }
                                }
                                .contextMenu {
                                    if !data.demo {
                                        Button("Edit holding", systemImage: "pencil") { edited = item }
                                    }
                                }
                                Divider()
                            }
                        } header: {
                            VStack(spacing: 0) {
                                if display == .market && !compact {
                                    HoldingsLine(item: nil, price: nil, total: 0, width: width, wide: wide)
                                } else if compact {
                                    Text("Symbol · " + display.columns.0 + " · " + display.columns.1)
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                } else {
                                    columns("Symbol", display.columns.0, display.columns.1, width: width, tint: .secondary)
                                }
                                Divider().padding(.top, 7)
                            }.font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                                .padding(.top, 9).background(Paint.violet.opacity(0.055)).background(Paint.paper)
                        }
                    }
                    footer(display).padding(.top, 14).padding(.bottom, 40)
                }
                .frame(width: width).frame(maxWidth: .infinity)
            }.refreshable { await store.refresh() }.scrollDismissesKeyboard(.interactively)
        }
        .fullScreenCover(item: $tool) { NativeDestination(module: $0) }
        .sheet(item: $sheet) { which in
            switch which {
            case .newPosition: PositionEditor(item: nil)
            case .balances: BalancePage(summary: summary, showValue: data.marketEnabled && data.access.features.portfolio)
            case .ledger: LedgerPage()
            }
        }
        .sheet(item: $edited) { item in PositionEditor(item: item) }
    }

    private var controls: some View {
        HStack(spacing: 0) {
            TitleBar(name: "Portfolio", count: String(data.workspace.positions.count))
            Spacer()
            Button {
                filtering = !filtering && query.isEmpty
                if !filtering { query = "" }
            } label: {
                Image(systemName: filtering || !query.isEmpty ? "xmark" : "line.3.horizontal.decrease")
                    .frame(width: 44, height: 44)
            }.accessibilityLabel("Filter holdings")
            if !data.demo && data.access.preview == nil {
                Button { sheet = .newPosition } label: {
                    Image(systemName: "plus").frame(width: 44, height: 44)
                }.accessibilityLabel("Add holding")
            }
            Button { alphabetical.toggle() } label: {
                Image(systemName:alphabetical ? "textformat.abc" : "arrow.up.arrow.down").frame(width:44,height:44)
            }.accessibilityLabel(alphabetical ? "Restore saved order" : "Sort by symbol")
        }.padding(.vertical, 4)
    }

    private var portfolioShortcuts: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) { portfolioActions.fixedSize(horizontal: true, vertical: false) }
            HStack(spacing: 6) { portfolioActions.labelStyle(.titleOnly).fixedSize() }
            VStack(alignment:.leading,spacing:4) { portfolioActions }
        }.buttonStyle(.plain).font(.subheadline.weight(.semibold)).foregroundStyle(Paint.violet)
    }
    @ViewBuilder private var portfolioActions: some View {
        if data.marketEnabled || data.demo {
            portfolioAction("Performance","chart.xyaxis.line") { tool = .performance }
        }
        if !data.demo {
            portfolioAction("Transactions","list.bullet.rectangle") { sheet = .ledger }
            portfolioAction("Cash","banknote") { sheet = .balances }
        }
    }
    private func portfolioAction(_ title:String,_ symbol:String,perform:@escaping () -> Void) -> some View {
        Button(action:perform) {
            Label(title,systemImage:symbol)
                .padding(.horizontal,9).frame(minHeight:44)
                .background(Paint.violet.opacity(0.075),in:RoundedRectangle(cornerRadius:12))
                .contentShape(Rectangle())
        }.accessibilityIdentifier("portfolio." + title)
    }

    @ViewBuilder private func footer(_ display: PositionMode) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if display == .cost { Caption("Average costs use your recorded currency. A dash means the cost or currency is missing.") }
            if display != .cost { Caption("Indicative USD quotes may be delayed. Tap a symbol for its date. A dash means data is missing.") }
            if !data.demo {
                Caption("Records loaded " + data.received.formatted(date: .abbreviated, time: .shortened))
                Caption("Touch and hold a row to edit it.")
            }
        }
    }

    @ViewBuilder private func positionLine(_ cells: PositionCells, width: CGFloat, compact: Bool) -> some View {
        Group {
            if compact || cells.long {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 8) {
                        if cells.symbol != "Cash" { CompanyMark(symbol: cells.symbol, size: 28) }
                        Text(cells.symbol).font(.subheadline.bold())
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
                Text(symbol).fontWeight(.semibold)
            }.frame(width: width * 0.25, alignment: .leading)
            Text(left).frame(maxWidth: .infinity, alignment: .trailing)
            Text(right).foregroundStyle(tint).fontWeight(.medium).frame(width: width * 0.36, alignment: .trailing)
        }.minimumScaleFactor(0.83).padding(.vertical, 3)
    }
}

private struct HoldingsLine: View {
    let item: Workspace.Position?
    let price: QuoteRow?
    let total: Double
    let width: CGFloat
    let wide: Bool
    private var heading: Bool { item == nil }
    private var cash: Bool { item?.assetType == "cash" }
    private var value: Double? {
        guard let item else { return nil }
        if cash { return item.currency == "USD" ? item.quantity : nil }
        return price?.price.map { $0 * item.quantity }
    }
    private var gain: Double? {
        guard let value, let item, !cash, item.cost > 0, item.currency == "USD" else { return nil }
        return value - item.cost * item.quantity
    }
    private var weight: String {
        guard !cash, let value, total > 0 else { return "—" }
        return number(100 * value / total, digits: 1) + "%"
    }
    private var cost: String {
        guard let item, !cash, let code = item.currency, item.cost > 0 else { return "—" }
        return money(item.cost, code, detail: item.cost < 1)
    }
    private var units: String {
        guard let item else { return "" }
        if cash { return item.currency ?? "—" }
        return number(item.quantity, digits: 8) + (wide ? " @ " + cost : " units")
    }
    private var rate: String {
        guard let gain, let item, item.quantity > 0 else { return "—" }
        return pct(100 * gain / (item.cost * item.quantity))
    }
    private func cell(_ title: String, _ primary: String, _ secondary: String, _ fraction: CGFloat,
                      color: Color = .primary, detail: Color = .secondary, start: Bool = false) -> some View {
        VStack(alignment: start ? .leading : .trailing, spacing: 5) {
            Text(heading ? title : primary)
                .font(heading ? .caption.weight(.medium) : .subheadline.weight(.semibold))
                .foregroundStyle(heading ? Color.secondary : color)
            if !heading {
                Text(secondary).font(.caption).foregroundStyle(detail)
            }
        }.lineLimit(1).minimumScaleFactor(0.75)
            .frame(width: (width - (wide ? 32 : 16)) * fraction, alignment: start ? .leading : .trailing)
    }
    var body: some View {
        let leftWidth = max(0, width - (wide ? 32 : 16)) * (wide ? 0.29 : 0.30)
        HStack(spacing: 8) {
            if let item {
                HStack(spacing: 7) {
                    if !cash && (wide || (width >= 333 && item.symbol.count <= 5 && units.count <= 11)) {
                        CompanyMark(symbol: item.symbol, size: wide ? 32 : 26)
                    }
                    VStack(alignment: .leading, spacing: 5) {
                        Text(cash ? "Cash" : item.symbol).font(.subheadline.bold())
                        Text(units).font(.caption).foregroundStyle(.secondary)
                    }.lineLimit(2).minimumScaleFactor(0.85)
                }.frame(width: leftWidth, alignment: .leading)
            } else {
                Text("Holding").frame(width: leftWidth, alignment: .leading)
            }
            if wide { cell("Weight", weight, cash ? "" : "of priced", 0.11) }
            cell("Price", cash ? "—" : (price?.priceText ?? "—"), cash ? "" : pct(price?.change), wide ? 0.17 : 0.30,
                 detail: Paint.direction(price?.change))
            cell("Value", value.map { money($0) } ?? "—",
                 wide ? String((price?.quote?.asOf ?? "").prefix(10)) : (cash ? "" : rate + " vs cost"),
                 wide ? 0.21 : 0.40, detail: wide ? Color.secondary : Paint.direction(gain))
            if wide {
                cell("Unrealized", gain.map { money($0) } ?? "—", rate, 0.22, color: Paint.direction(gain), detail: Paint.direction(gain))
            }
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
        let current = price?.price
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
            second = cash && item.currency == "USD" ? money(item.quantity) : value.map { money($0) } ?? "—"
        case .returns:
            if let current, item.currency == "USD", item.cost > 0, !cash {
                let delta = current - item.cost
                first = money(delta * item.quantity)
                second = pct(delta / item.cost * 100)
                tint = Paint.direction(delta)
            } else { first = "—"; second = "—" }
        case .allocation:
            first = value.map { money($0) } ?? "—"
            if let value, total > 0 { second = number(value / total * 100) + "%" }
            else { second = "—" }
        }
    }
}

struct WatchPage: View {
    @EnvironmentObject private var store: Store
    let data: Snapshot
    @Binding var query: String
    @State private var sorting = 0
    @State private var showTrends = false
    @State private var direction = 0
    @Environment(\.dynamicTypeSize) private var type
    private var changes: [Double] { data.workspace.watchlist.compactMap { store.quotes[$0.symbol]?.change } }
    private func filterButton(_ label: String, _ number: Int, _ tag: Int, _ color: Color) -> some View {
        Button { direction = tag } label: {
            VStack(alignment: .leading, spacing: 3) {
                Text(label).font(.caption.weight(.medium))
                Text(String(number)).font(.system(.title3, design: .rounded, weight: .semibold))
            }.foregroundStyle(color).frame(maxWidth: .infinity, alignment: .leading).padding(10)
                .background(color.opacity(direction == tag ? 0.13 : 0.045), in: RoundedRectangle(cornerRadius: 14))
                .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(direction == tag ? color.opacity(0.62) : Paint.hairline))
        }.buttonStyle(.plain).accessibilityAddTraits(direction == tag ? .isSelected : [])
    }
    private var symbols: [String] {
        var list = data.workspace.watchlist.map(\.symbol).filter {
            query.isEmpty || $0.localizedCaseInsensitiveContains(query) ||
            store.quotes[$0]?.company?.name?.localizedCaseInsensitiveContains(query) == true
        }
        if direction != 0 {
            list = list.filter { ((store.quotes[$0]?.change ?? 0) * Double(direction)) > 0 }
        }
        if sorting == 1 { list.sort() }
        if sorting == 2 {
            list.sort { (store.quotes[$0]?.change ?? -.infinity) > (store.quotes[$1]?.change ?? -.infinity) }
        }
        return list
    }
    var body: some View {
        ContentPage {
            HStack {
                TitleBar(name: "Watchlist", count: String(data.workspace.watchlist.count))
                Spacer()
                Menu {
                    Picker("Order", selection: $sorting) {
                        Text("Saved order").tag(0)
                        Text("Symbol").tag(1)
                        if data.marketEnabled || data.demo { Text("Day change").tag(2) }
                    }
                } label: { Image(systemName: "arrow.up.arrow.down").frame(width: 44, height: 44) }
                    .accessibilityLabel("Sort watchlist")
            }
            if data.marketEnabled || data.demo {
                let layout = type.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout(spacing: 8))
                layout {
                    filterButton("Saved", data.workspace.watchlist.count, 0, Paint.violet)
                    filterButton("Gainers", changes.filter { $0 > 0 }.count, 1, Paint.green)
                    filterButton("Losers", changes.filter { $0 < 0 }.count, -1, Paint.loss)
                }
            }
            SearchField(term: $query, prompt: "Filter saved companies")
            if let notice = store.priceMessage { RetryLine(message: notice) { store.reloadPrices() } }
            if symbols.isEmpty {
                Caption(data.workspace.watchlist.isEmpty ? "Save companies with the bookmark in Research." : "No matches in this selection.")
            }
            if !symbols.isEmpty && (data.marketEnabled || data.demo) {
                PaceShelf(data: data, symbols: symbols)
                Picker("Watchlist layout", selection: $showTrends) {
                    Text("Quotes").tag(false)
                    Text("Month trends").tag(true)
                }.pickerStyle(.segmented)
            }
            if showTrends {
                QuoteShelf(symbols: symbols)
            } else {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: type > .xLarge ? 520 : 310), spacing: 22)], spacing: 0) {
                    ForEach(symbols, id: \.self) { symbol in
                        VStack(spacing: 0) {
                            CompanyLine(symbol: symbol, row: store.quotes[symbol]).padding(.vertical, 5)
                            Divider()
                        }
                    }
                }
            }
            if !data.demo {
                Caption("Quotes may be delayed. Tap a symbol for its date or to change its bookmark.")
            }
        }.refreshable { await store.refresh() }
    }
}

private struct HoldingScenario: View {
    let summary: PortfolioSummary
    @State private var ticker = ""
    @State private var move = -10.0
    private var selected: String {
        summary.weights.contains(where: { $0.0 == ticker }) ? ticker : (summary.weights.first?.0 ?? "")
    }
    var body: some View {
        DisclosureGroup("What if a holding moves?") {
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
                if let position = summary.weights.first(where: { $0.0 == selected }) {
                    let delta = position.1 * move / 100
                    ValueLine("Change in value", money(delta))
                    ValueLine("New priced total", money(summary.value + delta))
                    Caption("Scenario only. Other prices stay fixed. Excludes cash, debt and unpriced holdings.")
                }
            }
        }.font(.subheadline.weight(.medium)).padding(.vertical, 12)
    }
}
