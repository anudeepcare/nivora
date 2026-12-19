import SwiftUI

struct QuoteShelf: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dynamicTypeSize) private var type
    let symbols: [String]
    var body: some View {
        let count = type > .xLarge ? 1 : (width == .regular && symbols.count >= 3 && symbols.count != 4 ? 3 : min(2, max(1, symbols.count)))
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(minimum: 0), spacing: 10), count: count), spacing: 10) {
            ForEach(symbols, id: \.self) { symbol in
                QuoteTile(symbol: symbol, row: store.quotes[symbol])
            }
        }
    }
    @Environment(\.horizontalSizeClass) private var width
}

struct QuoteTile: View {
    @EnvironmentObject private var store: Store
    let symbol: String
    let row: QuoteRow?
    @State private var trend: [StudyPoint] = []
    @State private var resolved = false
    var body: some View {
        TickerButton(symbol: symbol) {
            VStack(alignment: .leading, spacing: 5) {
                HStack {
                    CompanyMark(symbol: symbol, size: 26)
                    Text(symbol).font(.subheadline.bold())
                    Spacer(minLength: 2)

                }
                Text(row?.company?.name ?? " ").lineLimit(2, reservesSpace: true).font(.caption).foregroundStyle(.secondary)
                Text(row?.priceText ?? "—").font(.system(.title3, design: .rounded, weight: .bold))
                    .lineLimit(1).minimumScaleFactor(0.68).monospacedDigit()
                HStack(spacing: 4) {
                    Change(value: row?.change).font(.caption.bold())
                    Text("day").font(.caption).foregroundStyle(.secondary)
                }
                if trend.count > 1 {
                    let delta = (trend.last?.value ?? 0) - (trend.first?.value ?? 0)
                    Spark(series: trend, color: Paint.direction(delta), height: 39)
                    Text((row?.quote?.stale == true ? "Older · " : "1M · ") + stampText(trend.last?.date)).foregroundStyle(.secondary).font(.caption2)
                } else {
                    Group {
                        if resolved { Text("No monthly history").font(.caption).foregroundStyle(.secondary) }
                        else { ProgressView().controlSize(.small) }
                    }.frame(maxWidth: .infinity, minHeight: 39, alignment: .leading)
                    Caption(row?.quote?.stale == true ? "Older quote" : String((row?.quote?.asOf ?? "—").prefix(10)))
                }
            }.padding(13).frame(maxWidth: .infinity, alignment: .leading)
                .background(LinearGradient(colors: [Paint.direction(row?.change).opacity(0.07), Paint.paper], startPoint: .topLeading, endPoint: .bottom), in: RoundedRectangle(cornerRadius: 17))
                .overlay(RoundedRectangle(cornerRadius: 17).strokeBorder(Paint.hairline))
        }
        .task(id: symbol) {
            defer { if !Task.isCancelled { resolved = true } }
            guard let series = try? await store.history(symbol: symbol, range: "1M", force: false), !Task.isCancelled else { return }
            trend = series.candles.map { StudyPoint(date: $0.time, value: $0.close) }
        }
    }
}

struct MovementBoard: View {
    @EnvironmentObject private var store: Store
    let data: Snapshot
    let symbols: [String]
    private var up: Int { symbols.filter { (store.quotes[$0]?.change ?? 0) > 0 }.count }
    private var down: Int { symbols.filter { (store.quotes[$0]?.change ?? 0) < 0 }.count }
    @State private var expanded = false
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.horizontalSizeClass) private var width
    private var movers: [String] { expanded ? symbols : Array(symbols.prefix(3)) }
    var body: some View {
        let flat = symbols.count - up - down
        VStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Kicker(title: "Your companies", color: Paint.green)
                    Spacer()
                    Text("\(symbols.count) of \(data.symbols.count) with changes").font(.caption).foregroundStyle(.secondary)
                }
                let layout = type > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: 6))
                layout {
                    counter(up, "Up", "arrow.up.right", Paint.green)
                    counter(down, "Down", "arrow.down.right", Paint.loss)
                    counter(flat, "Flat", "minus", .secondary)
                }
                GeometryReader { box in
                    let unit = box.size.width / CGFloat(max(symbols.count, 1))
                    HStack(spacing: 0) {
                        Rectangle().fill(Paint.green).frame(width: unit * CGFloat(up))
                        Rectangle().fill(Paint.loss.opacity(0.86)).frame(width: unit * CGFloat(down))
                        Rectangle().fill(Color.secondary.opacity(0.18))
                    }.clipShape(Capsule())
                }.frame(height: 6).accessibilityHidden(true)
            }.padding(16)
                .background(LinearGradient(colors: [Paint.green.opacity(0.12), Paint.paper, Paint.violet.opacity(0.1)],
                                           startPoint: .topLeading, endPoint: .bottomTrailing))
            Divider()
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Text("Biggest moves").font(.headline).accessibilityAddTraits(.isHeader)
                    Spacer()
                    if symbols.count > 3 {
                        Button(expanded ? "Show fewer" : "See all \(symbols.count)") { expanded.toggle() }
                            .font(.footnote.bold()).frame(minHeight: 44)
                    }
                }.frame(minHeight: 44)
                if width == .regular && type <= .large && !expanded {
                    HStack(alignment: .top, spacing: 12) {
                        ForEach(movers, id: \.self) { s in
                            let row = store.quotes[s]
                            TickerButton(symbol: s) {
                                VStack(alignment: .leading, spacing: 7) {
                                    company(s, row)
                                    HStack {
                                        price(row)
                                        Spacer(minLength: 2)
                                        DeltaChip(value: row?.change)
                                    }
                                }.padding(10).background(Paint.soft.opacity(0.70), in: RoundedRectangle(cornerRadius: 13))
                            }
                        }
                    }.padding(.bottom, 10)
                } else {
                    ForEach(movers, id: \.self) { s in
                        let row = store.quotes[s]
                        if movers.first != s { Divider() }
                        TickerButton(symbol: s) {
                            ViewThatFits(in: .horizontal) {
                                HStack(spacing: 6) {
                                    company(s, row).frame(minWidth: 108, maxWidth: .infinity, alignment: .leading)
                                    price(row).fixedSize()
                                    DeltaChip(value: row?.change).frame(minWidth: 83, alignment: .trailing)
                                }
                                VStack(alignment: .leading, spacing: 6) {
                                    company(s, row)
                                    HStack { price(row); Spacer(); DeltaChip(value: row?.change) }
                                }
                            }.padding(.vertical, 9)
                        }
                    }
                }
            }.padding(.horizontal, 14).padding(.top, 3).padding(.bottom, 5)
        }.background(Paint.paper).clipShape(RoundedRectangle(cornerRadius: 21))
            .overlay(RoundedRectangle(cornerRadius: 21).strokeBorder(Paint.hairline))
    }
    private func counter(_ n: Int, _ label: String, _ icon: String, _ color: Color) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Image(systemName: icon).font(.caption.bold()).accessibilityHidden(true)
            Text(String(n)).font(.system(.title2, design: .rounded, weight: .bold)).monospacedDigit()
            Text(label).font(.caption.weight(.medium))
        }.foregroundStyle(color).frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)
    }
    private func company(_ s: String, _ row: QuoteRow?) -> some View {
        HStack(spacing: 9) {
            CompanyMark(symbol: s, size: 32)
            VStack(alignment: .leading, spacing: 3) {
                Text(s).font(.subheadline.bold())
                Text(row?.company?.name ?? "USD").font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
        }
    }
    private func price(_ row: QuoteRow?) -> some View {
        VStack(alignment: .trailing, spacing: 2) {
            Text(row?.priceText ?? "—").monospacedDigit().font(.subheadline.weight(.semibold))
            if row?.quote?.stale == true { Text("Older").font(.caption2).foregroundStyle(.secondary) }
        }
    }
}

struct HoldingsHero: View {
    @EnvironmentObject private var store: Store
    let data: Snapshot
    let summary: PortfolioSummary
    @State private var balances: BalanceResponse?
    @AppStorage("auryn.hideTotals") private var masked = false
    private func display(_ amount: Double) -> String { masked ? "•••••" : money(amount) }
    var body: some View {
        let managed = data.demo ? 600.0 : (balances?.balances?.managed_value ?? 0)
        let debt = data.demo ? 100.0 : (balances?.balances?.margin_debt ?? 0)
        let complete = (balances?.balances?.managed_value != nil || data.demo) && !summary.partialCash && summary.count == summary.priced
        let amount = complete ? summary.value + summary.cash + managed - debt : summary.value
        AuroraPanel {
            HStack {
                Text(complete ? (data.demo ? "Sample equity · USD" : "Net equity · USD") : "Priced investments · USD").font(.subheadline.weight(.medium))
                Spacer()
                if store.updatingPrices { ProgressView().controlSize(.small) }
                Button { masked.toggle() } label: {
                    Image(systemName: masked ? "eye.slash" : "eye").frame(width: 44, height: 44)
                }.accessibilityLabel(masked ? "Show totals" : "Hide totals")
            }
            Text(summary.priced > 0 || complete ? display(amount) : "—")
                .font(.system(.largeTitle, design: .rounded, weight: .bold)).monospacedDigit()
                .lineLimit(1).minimumScaleFactor(0.6).privacySensitive()
            if summary.basis > 0 && !masked {
                HStack {
                    Text(money(summary.change)).fontWeight(.medium)
                    Change(value: summary.change / summary.basis * 100)
                    Text("unrealized").foregroundStyle(.secondary)
                }.font(.subheadline).monospacedDigit()
            }
            if complete && !masked {
                Divider()
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 126), alignment: .topLeading)], spacing: 10) {
                    Readout(name: "Cash & managed", value: money(summary.cash + managed))
                    Readout(name: "Margin debt", value: money(debt))
                }
            }
            if complete && !masked && summary.value > 0 && summary.cash + managed >= 0 {
                let share = summary.value / (summary.value + summary.cash + managed)
                VStack(spacing: 6) {
                    HStack {
                        Text("Invested " + number(share * 100, digits: 1) + "%").foregroundStyle(Paint.violet)
                        Spacer()
                        Text("Cash & managed " + number((1 - share) * 100, digits: 1) + "%").foregroundStyle(Paint.green)
                    }.font(.caption.weight(.medium)).monospacedDigit()
                    GeometryReader { box in
                        Capsule().fill(Paint.green).overlay(alignment: .leading) {
                            Rectangle().fill(Paint.violet).frame(width: box.size.width * CGFloat(share))
                        }.clipShape(Capsule())
                    }.frame(height: 6)
                }.accessibilityElement(children: .combine).accessibilityHint("Before margin debt")
            }
            Caption("\(summary.priced) of \(summary.count) priced · \(summary.pricedWithCost) with cost" + (summary.older ? " · Older prices" : ""))
            if !complete {
                if !masked && !data.demo && balances != nil && balances?.balances?.managed_value == nil {
                    Caption("Record managed funds and margin debt in Cash to include them in net equity. Enter zero if you have none.")
                } else {
                    Caption("Total excludes cash, managed balances, debt and unpriced holdings.")
                }
            }
        }
        .task(id: data.received) {
            if !data.demo { balances = try? await store.request("account-balances") }
        }
    }
}
