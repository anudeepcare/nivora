import SwiftUI

struct QuoteShelf: View {
    let symbols: [String]
    var wrapped = true
    var body: some View {
        if wrapped {
            Surface(inset: 14, gap: 0) { rows }
        } else { rows }
    }
    private var rows: some View {
        LazyVStack(spacing: 0) {
            ForEach(symbols, id: \.self) { symbol in
                VStack(spacing: 0) {
                    if symbol != symbols.first { Divider() }
                    ShelfQuote(symbol: symbol)
                }
            }
        }
    }
}

// Bind the live quote to its own row. Populated rows need no subscription
// to changes in the shared progress state for other symbols.
private struct ShelfQuote: View {
    @EnvironmentObject private var store: Store
    let symbol: String

    var body: some View {
        let row = store.quote(for: symbol)
        let waiting = row?.price == nil && store.updatingPrices
        QuoteTile(symbol: symbol, row: row, updating: waiting).equatable()
    }
}

struct QuoteTile: View, Equatable {
    @Environment(\.timeZone) private var quoteZone
    nonisolated static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.symbol == rhs.symbol && lhs.held == rhs.held && lhs.showTrend == rhs.showTrend &&
        lhs.showPrices == rhs.showPrices && lhs.updating == rhs.updating && lhs.row == rhs.row
    }

    @Environment(\.dynamicTypeSize) private var type
    let symbol: String
    let row: QuoteRow?
    var showTrend = true
    var held = false
    var showPrices = true
    let updating: Bool

    private var identity: some View {
        HStack(spacing: 9) {
            CompanyMark(symbol: symbol)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 5) {
                    Text(symbol).font(.subheadline.weight(.semibold)).lineLimit(2)
                    if held {
                        Image(systemName: "briefcase.fill").font(.caption2).foregroundStyle(Paint.green)
                            .accessibilityLabel("In portfolio")
                    }
                }
                if let name = row?.company?.name, !name.isEmpty {
                    Text(name).font(.caption).foregroundStyle(Paint.muted).lineLimit(2)
                }
            }
        }
    }
    private func price(_ amount: Double?) -> some View {
        VStack(alignment: .trailing, spacing: 4) {
            Text(amount.map { money($0, detail: $0 < 1) } ?? "—").font(.body.weight(.semibold)).monospacedDigit()
                .lineLimit(1).minimumScaleFactor(0.75)
            if amount != nil, let change = row?.dayMove(symbol: symbol) {
                let label = row?.quote?.stale == true ? "Last reported change " : "Day change "
                DeltaChip(value: change).accessibilityLabel(label + pct(change))
            }
        }
    }
    private func dateLabel(_ quote: QuoteRow?) -> some View {
        Group {
            if let quote {
                Text(quote.caption(at: Date(), symbol: symbol, timeZone: quoteZone))
                    .fixedSize(horizontal: false, vertical: true)
            } else if updating { Text("Updating price…") }
            else { Text("USD price unavailable") }
        }.font(.caption).foregroundStyle(Paint.muted)
    }
    var body: some View {
        // Validate the price once for the amount, change and quote date.
        let amount = showPrices ? row?.price : nil
        let quote = amount == nil ? nil : row
        let layout = type > .xxLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6))
                                    : AnyLayout(HStackLayout(spacing: 8))
        TickerButton(symbol: symbol) {
            VStack(alignment: .leading, spacing: 5) {
                layout {
                    identity.frame(maxWidth: .infinity, alignment: .leading)
                    if showPrices { price(amount).layoutPriority(1) }
                    else { Image(systemName: "chevron.right").font(.caption).foregroundStyle(Paint.muted) }
                }
                if showPrices {
                    layout {
                        dateLabel(quote).frame(maxWidth: .infinity, alignment: .leading)
                        if showTrend { QuoteTrend(symbol: symbol, quoteDay: quote?.chartDay(for: symbol)) }
                    }
                }
            }.padding(.vertical, 10).multilineTextAlignment(.leading)
        }
    }
}

// Quote-only rows create no history tasks. An offscreen trend can cancel
// during the short dwell period before it starts a chart request.
private struct QuoteTrend: View {
    @EnvironmentObject private var store: Store
    let symbol: String
    let quoteDay: String?
    private struct Key: Equatable {
        let symbol: String
        let received: Date?
    }
    private struct Reading {
        let key: Key
        let points: [StudyPoint]
        let loaded = Date()
    }
    @State private var reading: Reading?
    @Environment(\.dynamicTypeSize) private var type

    var body: some View {
        let key = Key(symbol: symbol, received: store.snapshot?.received)
        Group {
            if let reading, reading.key == key {
                trend(reading.points)
            } else {
                Color.clear.frame(height: 44).accessibilityHidden(true)
            }
        }
        .frame(maxWidth: type > .xxLarge ? .infinity : 118, minHeight: 48, alignment: .trailing)
        .task(id: key) {
            if let reading, reading.key == key, !reading.points.isEmpty,
               (0..<120).contains(Date().timeIntervalSince(reading.loaded)) { return }
            do { try await Task.sleep(for: .milliseconds(110)) } catch { return }
            guard !Task.isCancelled else { return }
            let series = try? await store.history(symbol: symbol, range: "1M", force: false)
            guard !Task.isCancelled else { return }
            var values = [String: Double]()
            for bar in series?.candles ?? [] where bar.close.isFinite && bar.close > 0 && !bar.time.isEmpty {
                values[bar.time] = bar.close
            }
            let points = values.keys.sorted().compactMap { day in
                values[day].map { StudyPoint(date: day, value: $0) }
            }
            reading = Reading(key: key, points: points)
        }
    }

    @ViewBuilder private func trend(_ points: [StudyPoint]) -> some View {
        if let first = points.first, let last = points.last, points.count > 1 {
            let delta = last.value - first.value
            let change = pct(100 * delta / first.value)
            let candleDay = String(last.date.prefix(10))
            let lastDay = stampText(candleDay)
            VStack(alignment: .trailing, spacing: 2) {
                Spark(series: points, color: Paint.direction(delta), height: 29)
                Text("1M · " + (candleDay == quoteDay ? change : lastDay))
                    .font(.caption2).monospacedDigit().foregroundStyle(Paint.muted)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("One month price trend, \(change) through \(lastDay)")
        } else {
            Text("No 1M history").font(.caption).foregroundStyle(Paint.muted)
        }
    }
}

// QuoteRow.change validates the currency, price and timestamp. Do that once
// per symbol before sorting, then reuse the values for the counters and bars.
struct DayMove: Identifiable {
    let symbol: String
    let change: Double
    let stale: Bool
    let observed: String
    var id: String { symbol }

    static func ranked(_ symbols: [String], quotes: [String: QuoteRow]) -> [DayMove] {
        let moves = symbols.compactMap { symbol -> DayMove? in
            guard let row = quotes[symbol], let change = row.dayMove(symbol: symbol), change.isFinite,
                  let stamp = row.quote?.asOf else { return nil }
            return DayMove(symbol: symbol, change: change, stale: row.quote?.stale == true, observed: stamp)
        }
        return moves.sorted {
            let left = abs($0.change), right = abs($1.change)
            return left == right ? $0.symbol < $1.symbol : left > right
        }
    }
}

struct MovementBoard: View {
    @Environment(\.timeZone) private var quoteZone
    @EnvironmentObject private var store: Store
    let data: Snapshot
    let symbols: [String]
    let moves: [DayMove]
    @State private var expanded = false
    @State private var heldOnly = false
    @AppStorage("auryn.hideTotals") private var masked = false
    private func drivers() -> HoldingDrivers? {
        guard !masked, data.access.features.portfolio else { return nil }
        var quotes = [String: QuoteRow]()
        for position in data.workspace.positions where position.assetType != "cash" {
            quotes[position.symbol] = store.quote(for: position.symbol)
        }
        let result = HoldingDrivers(positions: data.workspace.positions, quotes: quotes, sample: data.demo)
        return result.changes.isEmpty ? nil : result
    }
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let held = Set(data.workspace.positions.filter { $0.assetType != "cash" }.map(\.symbol))
        let filtered = heldOnly && !held.isEmpty
        let list = filtered ? moves.filter { held.contains($0.symbol) } : moves
        let count = filtered ? symbols.lazy.filter { held.contains($0) }.count : symbols.count
        let movers = list.prefix(expanded ? list.count : 3)
        // Keep News high on the page. Only the first three movers are scanned,
        // and metered accounts never consume a report on the Today screen.
        let paceSymbols: [String] = (data.automaticReports && data.access.features.technicals == true)
            ? list.prefix(3).map(\.symbol).sorted() : []
        let sharedDate = sharedCaption(list)
        VStack(alignment: .leading, spacing: 12) {
            breadth(list, date: sharedDate, total: count, filtered: filtered)
            Surface(inset: 14, gap: 0) {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 6) {
                        headline.fixedSize()
                        Spacer(minLength: 0)
                        actions(held: held, count: list.count).fixedSize()
                    }
                    VStack(alignment: .leading, spacing: 0) {
                        headline.padding(.top, 8)
                        actions(held: held, count: list.count)
                    }
                }.frame(minHeight: 44)
                if list.isEmpty {
                    Caption("No daily changes available for this selection.")
                }
                LazyVStack(spacing: 0) {
                    ForEach(movers) { move in
                        VStack(spacing: 0) {
                            if move.symbol != movers.first?.symbol { Divider() }
                            mover(move, dated: sharedDate == nil, held: held.contains(move.symbol))
                        }
                    }
                }
            }
        }
        .task(id: paceSymbols) {
            guard !paceSymbols.isEmpty else { return }
            do { try await Task.sleep(for: .milliseconds(350)) } catch { return }
            _ = await store.scanPace(paceSymbols, sample: data.demo)
        }
    }

    private func sharedCaption(_ moves: [DayMove]) -> String? {
        // Different trade times need separate clocks, even when their UTC
        // strings begin with the same date. Only a shared close can move up.
        guard let first = moves.first,
              moves.allSatisfy({ $0.observed == first.observed && $0.stale == first.stale && !$0.symbol.contains("/") }),
              let row = store.quote(for: first.symbol), let close = row.closeStamp,
              moves.dropFirst().allSatisfy({ store.quote(for: $0.symbol)?.closeStamp == close }) else { return nil }
        return row.caption(at: Date(), symbol: first.symbol, timeZone: quoteZone)
    }

    private var headline: some View {
        Text("Top movers").font(.headline).accessibilityAddTraits(.isHeader)
    }

    private func updateList(_ count: Int, _ update: () -> Void) {
        // Avoid animating hundreds of insertions when a large list is expanded.
        let motion: Animation? = reduceMotion || count > 15 ? nil : .smooth(duration: 0.22)
        withAnimation(motion) { update() }
    }

    private func actions(held: Set<String>, count: Int) -> some View {
        HStack(spacing: 10) {
            if !held.isEmpty, heldOnly || !held.isSuperset(of: symbols) {
                Button {
                    updateList(expanded ? moves.count : 3) {
                        heldOnly.toggle()
                        expanded = false
                    }
                } label: {
                    Text(heldOnly ? "All" : "Holdings")
                        .font(.caption.weight(.medium)).foregroundStyle(Paint.violet)
                        .padding(.horizontal, 10).frame(minHeight: 28)
                        .background(Paint.violet.opacity(0.08), in: Capsule())
                        .accessibilityLabel(heldOnly ? "Show all companies" : "Show my holdings")
                        .frame(minHeight: 44).contentShape(Rectangle())
                }.buttonStyle(.plain)
            }
            if count > 3 {
                Button(expanded ? "Show less" : "See all \(count)") {
                    updateList(count) { expanded.toggle() }
                }.font(.caption.weight(.medium)).frame(minHeight: 44)
            }
        }
    }
    private func breadth(_ list: [DayMove], date: String?, total: Int, filtered: Bool) -> some View {
        let up = list.lazy.filter { $0.change > 0 }.count
        let down = list.lazy.filter { $0.change < 0 }.count
        let flat = list.count - up - down
        let title = filtered ? "Your holdings" : "Your companies"
        let coverage = "\(list.count) of \(total) with changes"
        let layout = type > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 5))
                                    : AnyLayout(HStackLayout(spacing: 8))
        let personal = drivers()
        return AurynLead(tone: .today) {
            if let personal {
                DriverBreakdown(drivers: personal, featured: true)
                Divider().overlay(Paint.hairline.opacity(0.45))
            }
            layout {
                Text(title).font(.subheadline.weight(.semibold)).foregroundStyle(Paint.ink)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let date { Text(date).font(.caption).foregroundStyle(Paint.muted) }
            }
            if personal != nil && type <= .xLarge {
                HStack {
                    Text("\(up) up").foregroundStyle(Paint.green)
                    Spacer()
                    Text("\(down) down").foregroundStyle(Paint.loss)
                    Spacer()
                    Text("\(flat) flat").foregroundStyle(Paint.muted)
                }.font(.subheadline.weight(.semibold)).monospacedDigit()
            } else {
                layout {
                    counter(up, "Up", "arrow.up.right", Paint.green)
                    counter(down, "Down", "arrow.down.right", Paint.loss)
                    counter(flat, "Flat", "minus", Paint.muted)
                }
            }
            if !list.isEmpty {
                GeometryReader { box in
                    let width = box.size.width / CGFloat(list.count)
                    HStack(spacing: 0) {
                        Rectangle().fill(Paint.green).frame(width: width * CGFloat(up))
                        Rectangle().fill(Paint.loss).frame(width: width * CGFloat(down))
                        Rectangle().fill(Paint.muted.opacity(0.3))
                    }.clipShape(Capsule())
                }.frame(height: 6).accessibilityHidden(true)
            }
            if list.count < total { Text(coverage).font(.caption).foregroundStyle(Paint.muted) }
        }

        .accessibilityElement(children: .contain)
    }
    private func counter(_ count: Int, _ name: String, _ icon: String, _ color: Color) -> some View {
        let layout = type > .xLarge ? AnyLayout(HStackLayout(spacing: 10))
                                    : AnyLayout(VStackLayout(alignment: .leading, spacing: 2))
        return layout {
            Text(String(count)).font(.system(.title, design: .rounded, weight: .bold))
                .monospacedDigit().minimumScaleFactor(0.72)
                .contentTransition(reduceMotion ? .identity : .numericText())
            HStack(spacing: 4) {
                Image(systemName: icon).accessibilityHidden(true)
                Text(name)
            }.font(.footnote.weight(.medium))
        }
        .foregroundStyle(color).frame(maxWidth: .infinity, alignment: .leading)
    }
    private func completedPeriod(_ symbol: String, held: Bool) -> Datum? {
        guard data.access.features.technicals == true, let cached = store.paceRows[symbol],
              (0..<300).contains(Date().timeIntervalSince(cached.0)) else { return nil }
        return cached.1[held ? "signal" : "entrySignal"]["periods"].list.first { $0["key"].string == "confirmed" }
    }
    @ViewBuilder private func finishedPace(_ symbol: String, held: Bool) -> some View {
        if let period = completedPeriod(symbol, held: held), let code = period["code"].string,
           let n = period["level"].numeric, (0...4).contains(n), n.rounded() == n,
           code == "P" + String(Int(n)), let date = parseStamp(period["date"].string) {
            let ink = zoneInk(String(Int(n)))
            let month = date.formatted(.dateTime.month(.abbreviated))
            HStack(spacing: 4) {
                PaceGem(color: ink).frame(width: 10, height: 10)
                Text(month + " Pace · " + code).font(.caption2.weight(.semibold)).foregroundStyle(ink)
            }.padding(.horizontal, 6).padding(.vertical, 3).background(ink.opacity(0.08), in: Capsule())
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Last completed Pace, " + stampText(period["date"].string) + ", " + code)
        }
    }
    private func mover(_ move: DayMove, dated: Bool, held: Bool) -> some View {
        let symbol = move.symbol
        let row = store.quote(for: symbol)
        let delta = move.change
        let layout = type > .xxLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 5))
                                     : AnyLayout(HStackLayout(spacing: 6))
        return TickerButton(symbol: symbol) {
            layout {
                HStack(spacing: 7) {
                    CompanyMark(symbol: symbol, size: 36)
                    VStack(alignment: .leading, spacing: 4) {
                        ViewThatFits(in: .horizontal) {
                            HStack(spacing: 8) {
                                Text(symbol).font(.subheadline.weight(.semibold))
                                finishedPace(symbol, held: held)
                            }.fixedSize()
                            VStack(alignment: .leading, spacing: 3) {
                                Text(symbol).font(.subheadline.weight(.semibold))
                                finishedPace(symbol, held: held)
                            }
                        }
                        if dated, let row {
                            Text(row.caption(at: Date(), symbol: symbol, timeZone: quoteZone))
                                .font(.caption2).foregroundStyle(Paint.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }.frame(maxWidth: .infinity, alignment: .leading)
                VStack(alignment: .trailing, spacing: 4) {
                    Text(row?.priceText ?? "—").font(.system(.body, design: .rounded, weight: .semibold))
                        .lineLimit(1).minimumScaleFactor(0.75)
                    DeltaChip(value: delta)
                }.layoutPriority(1)
            }.monospacedDigit().frame(minHeight: 52).padding(.vertical, 7)
        }
    }
}

struct HoldingsHero: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dynamicTypeSize) private var type
    let data: Snapshot
    let summary: PortfolioSummary
    var balanceVersion = 0
    private struct BalanceKey: Equatable {
        let generation: UUID
        let received: Date
        let version: Int
        let retry: Int
    }
    // PageScroll intentionally discards scroll positions on tab changes.
    // Keep the last confirmed response one level above that boundary.
    struct SavedBalance {
        let generation: UUID
        let received: Date
        let version: Int
        let savedAt = Date()
        let response: BalanceResponse
    }
    @Binding var savedBalance: SavedBalance?
    @State private var balanceError = false
    @State private var retry = 0
    @AppStorage("auryn.hideTotals") private var masked = false

    @State private var activeTool = ""
    @State private var shock = -10.0
    private var activeBalances: BalanceResponse? {
        guard let loaded = savedBalance, loaded.generation == store.generation,
              loaded.version == balanceVersion, loaded.received == data.received else { return nil }
        return loaded.response
    }
    private var managed: Double? { data.demo ? 600 : activeBalances?.balances?.managed_value }
    private var debt: Double? { data.demo ? 100 : activeBalances?.balances?.margin_debt }
    private var funds: Double { summary.cash + (managed ?? 0) }
    private var assets: Double { summary.value + funds }
    private var complete: Bool {
        !summary.partialCash && summary.priced == summary.count && managed != nil && debt != nil
    }
    private var label: String {
        if complete { return data.demo ? "Sample net equity · USD" : "Net equity · USD" }
        return funds == 0 ? "Priced investments · USD" : "Priced assets & cash · USD"
    }
    private var total: String {
        if masked { return "•••••" }
        if summary.value == 0 && funds == 0 && (summary.count > 0 || summary.partialCash) { return "—" }
        return money(complete ? assets - (debt ?? 0) : assets)
    }
    private var coverage: String {
        let noun = summary.count == 1 ? "holding" : "holdings"
        let priced = summary.priced == summary.count ? "\(summary.count) \(noun)"
                                                     : "\(summary.priced) of \(summary.count) \(noun) priced"
        var text = summary.count == 0 ? "Cash and balances" : priced
        if let close = summary.sharedCloseLabel { text += " · " + close }
        else if summary.older { text += " · Includes prior prices" }
        if summary.partialCash { text += " · Non-USD cash excluded" }
        if !complete { text += " · Before margin debt" }
        return text
    }

    private var equity: some View {
        AurynLead(tone: .portfolio) {
            HStack(spacing: 6) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(label).font(.footnote.weight(.medium)).foregroundStyle(Paint.muted)
                    Text(total).font(.system(.largeTitle, design: .rounded, weight: .bold)).tracking(-0.8).monospacedDigit()
                        .foregroundStyle(!masked && complete && assets < (debt ?? 0) ? Paint.loss : Paint.ink)
                        .lineLimit(1).minimumScaleFactor(0.54).privacySensitive()
                }.frame(maxWidth: .infinity, alignment: .leading)
                Button { masked.toggle() } label: {
                    Image(systemName: masked ? "eye.slash" : "eye")
                        .font(.body.weight(.medium)).foregroundStyle(Paint.muted)
                        .frame(width: 44, height: 44).contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityLabel(masked ? "Show totals" : "Hide totals")
            }
            HStack(spacing: 6) {
                if store.updatingPrices { ActivityMark().accessibilityLabel("Updating prices") }
                Text(coverage).font(.caption).foregroundStyle(Paint.muted)
            }
            if !masked {
                if summary.basis > 0 {
                    Divider().overlay(Paint.hairline.opacity(0.45))
                    changeLine
                } else if summary.count > 0 {
                    Text("Unrealized return needs a USD price and a recorded USD cost.")
                        .font(.caption).foregroundStyle(Paint.muted)
                }
            }
        }
    }

    private var changeLine: some View {
        let change = summary.change / summary.basis * 100
        let ink = change < 0 ? Paint.loss : (change == 0 ? Paint.muted : Paint.green)
        let fullCoverage = summary.pricedWithCost == summary.lotCount
        let noun = summary.lotCount == 1 ? "lot" : "lots"
        let title = fullCoverage ? "Unrealized" : "Unrealized · \(summary.pricedWithCost) of \(summary.lotCount) \(noun) with cost"
        return ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) {
                Text(title).font(.footnote).foregroundStyle(Paint.muted).fixedSize()
                Spacer(minLength: 0)
                Text(money(summary.change)).fixedSize()
                Text(pct(change)).fixedSize()
            }
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.footnote).foregroundStyle(Paint.muted)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 8) {
                        Text(money(summary.change)).fixedSize()
                        Text(pct(change)).fixedSize()
                    }
                    VStack(alignment: .leading, spacing: 3) {
                        ReadingValue(value: money(summary.change))
                        ReadingValue(value: pct(change))
                    }
                }
            }
        }.font(.subheadline.weight(.medium)).monospacedDigit().foregroundStyle(ink)
            .privacySensitive().accessibilityElement(children: .combine)
    }

    private func tool(_ name:String,_ icon:String) -> some View {
        Button { activeTool = activeTool == name ? "" : name } label: {
            VStack(spacing:4) {
                Image(systemName:icon).font(.body)
                Text(name).font(.caption.weight(.semibold)).multilineTextAlignment(.center)
            }.foregroundStyle(activeTool == name ? Paint.green : Paint.ink)
             .frame(maxWidth:.infinity,minHeight:54)
             .background((activeTool == name ? Paint.green : Paint.muted).opacity(0.09),in:RoundedRectangle(cornerRadius:14))
        }.buttonStyle(.plain).accessibilityAddTraits(activeTool == name ? .isSelected : [])
    }
    var body: some View {
        let key = BalanceKey(generation: store.generation, received: data.received, version: balanceVersion, retry: retry)
        VStack(alignment: .leading, spacing: 0) {
            equity
            if !masked {
                VStack(alignment: .leading, spacing: 6) {
                    balancesLine
                    if summary.value > 0 || (assets > 0 && funds >= 0) {
                        LazyVGrid(columns:[GridItem(.adaptive(minimum:86),spacing:6)],spacing:6) {
                            if assets > 0 && funds >= 0 { tool("Cash", "banknote") }
                            if summary.value > 0 && !summary.weights.isEmpty { tool("X-ray","scope") }
                            if summary.value > 0 { tool("Stress test","waveform.path.ecg") }
                        }
                        if activeTool=="Cash" && assets > 0 && funds >= 0 { split }
                        if activeTool=="X-ray" && summary.value>0 && !summary.weights.isEmpty {
                            ExposureReview(summary:summary,sample:data.demo)
                        }
                        if activeTool=="Stress test" && summary.value>0 {
                            VStack(alignment:.leading,spacing:8) {
                            Text("Hypothetical change · " + number(shock, digits: 0) + "%").font(.subheadline)
                            Slider(value: $shock, in: -50...50, step: 1).tint(Paint.green).accessibilityLabel("Price change in percent")
                            Text("Change " + money(summary.value * shock / 100)).monospacedDigit()
                            Text("Resulting holdings " + money(summary.value * (1 + shock / 100))).monospacedDigit()
                            Caption("Uniform change to priced holdings only. Excludes cash, managed balances, debt and unpriced holdings.")
                            }.padding(.vertical, 6)
                        }
                    }
                    if balanceError {
                        RetryLine(message: "Managed funds and margin debt are unavailable.") { retry += 1 }
                    } else if !data.demo && activeBalances == nil {
                        WaitingLine("Reading balances")
                    } else if managed == nil || debt == nil {
                        Caption("Record managed funds and margin debt in Cash to include both in net equity. Enter zero if you have none.")
                    }
                }.padding(.horizontal, 15).padding(.vertical, 8)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Paint.paper, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
            .task(id: key) {
                guard !data.demo else { return }
                if activeBalances != nil, let savedBalance,
                   (0..<120).contains(Date().timeIntervalSince(savedBalance.savedAt)) { return }
                balanceError = false
                do {
                    let response: BalanceResponse = try await store.request("account-balances")
                    try Task.checkCancellation()
                    guard store.generation == key.generation else { return }
                    savedBalance = SavedBalance(generation: key.generation, received: key.received,
                                                version: key.version, response: response)
                } catch {
                    if !Task.isCancelled && store.generation == key.generation { savedBalance = nil; balanceError = true }
                }
            }
    }
    private var balancesLine: some View {
        let layout = type > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 7))
                                    : AnyLayout(HStackLayout(alignment: .top, spacing: 10))
        return layout {
            amount(managed == nil ? "Cash · USD" : "Cash & managed", money(funds))
            amount("Margin debt", debt.map { money($0) } ?? "—")
        }.frame(minHeight: 44).privacySensitive()
    }

    private func amount(_ title: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title).font(.caption).foregroundStyle(Paint.muted)
            ReadingValue(value: value).font(.subheadline.weight(.medium)).monospacedDigit()
                .foregroundStyle(Paint.ink)
        }.frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private var split: some View {
        let fraction = min(1, max(0, summary.value / assets))
        let layout = type > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 5))
                                    : AnyLayout(HStackLayout(spacing: 8))
        return VStack(alignment: .leading, spacing: 7) {
            layout {
                Text("Invested " + number(fraction * 100, digits: 1) + "%")
                    .foregroundStyle(Paint.violet).frame(maxWidth: .infinity, alignment: .leading)
                Text((managed == nil ? "Cash " : "Cash & managed ") + number((1 - fraction) * 100, digits: 1) + "%")
                    .foregroundStyle(Paint.green)
            }.font(.caption.weight(.medium)).monospacedDigit()
            GeometryReader { box in
                Capsule().fill(Paint.green).overlay(alignment: .leading) {
                    Rectangle().fill(Paint.violet).frame(width: box.size.width * CGFloat(fraction))
                }.clipShape(Capsule())
            }.frame(height: 7).accessibilityHidden(true)
            Text("Recorded assets before margin debt").font(.caption).foregroundStyle(Paint.muted)
        }.accessibilityElement(children: .combine)
    }
}

// Share the same ranking and basis across Today, Following and Portfolio.
struct DriverBreakdown: View {
    let drivers: HoldingDrivers
    var featured = false
    @AppStorage("auryn.hideTotals") private var masked = false
    @Environment(\.dynamicTypeSize) private var type
    @State private var expanded = false

    var body: some View {
        if !masked, let first = drivers.changes.first {
            VStack(alignment: .leading, spacing: 6) {
                Button {
                    expanded.toggle()
                } label: {
                    VStack(alignment: .leading, spacing: 5) {
                        HStack {
                            Text(drivers.changes.count < drivers.count ? "Portfolio move · partial estimate" : "Estimated portfolio move").font(.footnote.weight(.semibold))
                                .foregroundStyle(Paint.muted)
                            Spacer(minLength: 4)
                            Image(systemName: expanded ? "chevron.up" : "chevron.down")
                                .font(.caption.weight(.bold)).foregroundStyle(Paint.violet)
                        }
                        VStack(alignment: .leading, spacing: 4) {
                            netValue
                            coverage
                        }
                        if drivers.mixedPrices {
                            Label("Includes older prices", systemImage: "clock").font(.caption).foregroundStyle(Paint.amber)
                        }
                        if !expanded && abs(first.amount) >= 0.005 {
                            Divider().padding(.vertical, 3)
                            ViewThatFits(in: .horizontal) {
                                HStack {
                                    Text("Largest impact").foregroundStyle(Paint.muted)
                                    Spacer(minLength: 5)
                                    Text(first.id).foregroundStyle(Paint.ink)
                                    Text(HoldingDrivers.dollars(first.amount)).monospacedDigit()
                                        .foregroundStyle(first.amount < 0 ? Paint.loss : Paint.green)
                                }.fixedSize(horizontal: false, vertical: true).lineLimit(1)
                                    .fixedSize(horizontal: true, vertical: false)
                                Text("Largest impact · " + first.id + "  " + HoldingDrivers.dollars(first.amount))
                                    .fixedSize(horizontal: false, vertical: true)
                            }.font(.footnote.weight(.medium))
                        }
                    }.frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .contentShape(Rectangle())
                }.buttonStyle(.plain)
                    .accessibilityHint(expanded ? "Hide contributions" : "View estimated change by holding")
                if expanded {
                    let gross = drivers.changes.reduce(0.0) { $0 + abs($1.amount) }
                    if gross > 0 {
                        Caption(first.id + " accounts for " + number(100 * abs(first.amount) / gross, digits: 1) + "% of absolute moves before gains and losses offset.")
                    }
                    DeviceExplanation(evidence: drivers.changes.prefix(5).map { $0.id + " estimated move " + HoldingDrivers.dollars($0.amount) }.joined(separator:"\n"))
                    Text("Current units × reported price changes. Quote times may differ. Excludes trades, cash and quotes older than four days.")
                        .font(.caption).foregroundStyle(Paint.muted)
                        .fixedSize(horizontal: false, vertical: true)
                    ForEach(drivers.changes) { item in
                        TickerButton(symbol: item.id) {
                            VStack(alignment: .leading, spacing: 4) {
                                let layout = type > .xLarge ? AnyLayout(VStackLayout(alignment: .leading))
                                                            : AnyLayout(HStackLayout())
                                layout {
                                    Text(item.id).font(.subheadline.bold()).frame(maxWidth: .infinity, alignment: .leading)
                                    Text(HoldingDrivers.dollars(item.amount)).font(.subheadline.weight(.semibold))
                                        .foregroundStyle(Paint.direction(item.amount)).monospacedDigit()
                                }
                                impactBar(item.amount, peak: abs(first.amount))
                                Text((item.stale ? "Stale · " : "") + item.date.formatted(date: .abbreviated, time: .shortened))
                                    .font(.caption2).foregroundStyle(Paint.muted)
                            }.padding(.vertical, 5)
                        }
                    }
                }
            }
            .padding(featured ? 0 : 14)
            .background {
                if !featured {
                    RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Paint.paper)
                        .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous)
                            .fill(LinearGradient(colors: [Color.teal.opacity(0.075), .clear, Color.indigo.opacity(0.055)],
                                                 startPoint: .topLeading, endPoint: .bottomTrailing)))
                }
            }
            .privacySensitive()
        }
    }

    private var coverage: some View {
        Text(drivers.coverage).font(.caption).foregroundStyle(Paint.muted)
    }

    private var netValue: some View {
        Text(HoldingDrivers.dollars(drivers.net))
            .font(.system(featured ? .largeTitle : .title2, design: .rounded, weight: .bold))
            .monospacedDigit().foregroundStyle(Paint.direction(drivers.net))
            .lineLimit(1).minimumScaleFactor(0.55)
    }

    private func impactBar(_ value: Double, peak: Double) -> some View {
        GeometryReader { proxy in
            let half = proxy.size.width / 2
            let span = peak > 0 ? half * CGFloat(abs(value) / peak) : 0
            ZStack(alignment: .leading) {
                Capsule().fill(Paint.muted.opacity(0.18))
                Capsule().fill(Paint.direction(value)).frame(width: span)
                    .offset(x: value < 0 ? half - span : half)
                Rectangle().fill(Paint.muted).frame(width: 1).offset(x: half)
            }
        }.frame(height: 5).accessibilityHidden(true)
    }
}

private struct ExposureReview: View {
    let summary: PortfolioSummary
    let sample: Bool
    @State private var selected = ""
    @State private var shock = -10.0
    @State private var cash = ""
    private var concentration: String {
        let top = summary.weights.prefix(3).reduce(0.0) { $0 + $1.1 }
        return "Top three · " + number(100*top/summary.value,digits:1) + "% of priced holdings"
    }
    private var scope: String {
        String(summary.priced) + " of " + String(summary.count) + " priced · Excludes cash, debt and managed funds." + (summary.older ? " Includes prior prices." : "")
    }
    var body:some View {
        VStack(alignment:.leading,spacing:10) {
            let sum = summary.weights.reduce(0.0) { $0 + pow($1.1 / summary.value,2) }
            Text(concentration).font(.headline)
            if sum>0 { Caption("Equivalent to " + number(1/sum,digits:1) + " equal weights. Excludes correlations.") }
            Caption(scope)
            ForEach(Array(summary.weights.prefix(5).indices),id: \.self) { i in
                let holding = summary.weights[i]
                HStack {
                    Text(holding.0).font(.subheadline.bold()).frame(minWidth:76,alignment:.leading)
                    ProgressView(value:min(1,max(0,holding.1/summary.value))).tint(Paint.green)
                    Text(number(holding.1/summary.value*100,digits:1)+"%").monospacedDigit().frame(minWidth:62,alignment:.trailing)
                }
            }
            if let item = summary.weights.first(where: { $0.0 == selected }) ?? summary.weights.first {
                Picker("Test a change",selection: Binding(get:{item.0},set:{selected=$0})) {
                    ForEach(summary.weights.indices,id: \.self) { i in
                        Text(summary.weights[i].0).tag(summary.weights[i].0)
                    }
                }
                TextField("New cash in USD",text:$cash).keyboardType(.decimalPad).textFieldStyle(.roundedBorder)
                Slider(value:$shock,in:-90...100,step:1).tint(Paint.green).accessibilityLabel("Price change in percent")
                if let added = Double(cash.isEmpty ? "0" : cash), added>=0, added<=1e10 {
                    let weight = (item.1+added)/(summary.value+added)*100
                    Text("Weight after contribution · " + number(weight,digits:1) + "%")
                    Text(item.0 + " at " + number(shock,digits:0) + "% · " + money((item.1+added)*shock/100))
                    Caption("Hypothetical impact after adding cash, all other holdings flat.")
                } else { Caption("Enter a nonnegative dollar amount up to 10 billion.") }
            }
            PDFAction(title:"Private portfolio PDF") {
                let rows = summary.weights.map { $0.0 + " · " + money($0.1) + " · " + number(100*$0.1/summary.value,digits:2) + "%" }
                return ResearchPages(name:sample ? "Sample portfolio" : "Private portfolio",stamp:ISO8601DateFormatter().string(from:Date()),sections:[.init(title:"Portfolio X-ray",rows:[scope,concentration]+rows)])
            }
        }.padding(.vertical,6)
    }
}
