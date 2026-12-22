import SwiftUI
import Charts

struct AllocationRing: View {
    let summary: PortfolioSummary
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var selected = ""
    @State private var angle: Double?

    private struct Slice: Identifiable {
        let id: String
        let amount: Double
        let color: Color
    }
    private var slices: [Slice] {
        let colors: [Color] = [Paint.violet, Paint.green, Paint.amber]
        var items = summary.weights.prefix(3).enumerated().map {
            Slice(id: $0.element.0, amount: $0.element.1, color: colors[$0.offset])
        }
        let remainder = summary.weights.dropFirst(3).reduce(0.0) { $0 + $1.1 }
        if remainder > 0 {
            items.append(Slice(id: "Others", amount: remainder, color: Paint.muted))
        }
        return items
    }
    private func weight(_ slice: Slice) -> String {
        number(100 * slice.amount / summary.value, digits: 1) + "%"
    }

    var body: some View {
        let items = slices
        let active = items.first { $0.id == selected } ?? items.first
        VStack(alignment: .leading, spacing: 8) {
            SectionTitle("Allocation")
            if let active {
                let layout = textSize > .large ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout(spacing: 12))
                layout {
                    Chart(items) { item in
                        SectorMark(angle: .value("Value", item.amount), innerRadius: .ratio(0.75),
                                   outerRadius: .ratio(item.id == active.id ? 1 : 0.92), angularInset: 1)
                            .cornerRadius(3)
                            .foregroundStyle(item.color)
                            .accessibilityLabel(Text(item.id))
                            .accessibilityValue(Text(weight(item)))
                    }
                    .chartAngleSelection(value: $angle)
                    .frame(width: 144, height: 144)
                    .overlay {
                        VStack(spacing: 3) {
                            Text(active.id).font(.caption.weight(.medium))
                            Text(weight(active)).font(.title3.weight(.medium)).monospacedDigit()
                        }.frame(width: 98).lineLimit(1).minimumScaleFactor(0.65)
                            .accessibilityHidden(true).allowsHitTesting(false)
                    }
                    .onChange(of: angle) { _, value in
                        guard let value else { return }
                        var sum = 0.0
                        for item in items {
                            sum += item.amount
                            if sum >= value { selected = item.id; break }
                        }
                    }
                    VStack(spacing: 0) {
                        ForEach(items) { item in
                            Button { selected = item.id } label: {
                                ViewThatFits(in: .horizontal) {
                                    HStack(spacing: 5) {
                                        Circle().fill(item.color).frame(width: 8, height: 8)
                                        Text(item.id).fixedSize()
                                        Spacer(minLength: 4)
                                        Text(weight(item)).fixedSize()
                                    }
                                    VStack(alignment: .leading) { Text(item.id); Text(weight(item)) }
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                }
                                .font(.subheadline.monospacedDigit())
                                .fontWeight(active.id == item.id ? .bold : .regular)
                                .padding(.horizontal, 6).frame(maxWidth: .infinity, minHeight: 44)
                                .background(item.id == active.id ? item.color.opacity(0.10) : Color.clear,
                                            in: RoundedRectangle(cornerRadius: 10))
                                .contentShape(Rectangle())
                            }.buttonStyle(.plain).accessibilityAddTraits(active.id == item.id ? .isSelected : [])
                        }
                    }
                }
                ValueLine(active.id, money(active.amount))
                Caption("Based on \(summary.priced) of \(summary.count) investments with USD prices. Excludes cash.")
            }
        }.sensoryFeedback(.selection, trigger: selected)
    }
}

// Explicit, zero-based chart coordinates keep the first and last sample
// at the plot edges. A solitary reading belongs at the center.
func observationDomain(_ count: Int) -> ClosedRange<Int> {
    guard count > 1 else { return -1...1 }
    return 0...(count - 1)
}

// Draw a bounded number of marks without replacing the observations used
// for touch selection, exact values, or moving averages. Indexes stay in the
// original time domain, even when one interval spans many observations.
private struct HistoryTrace {
    let prices: [Int]
    let volumes: [Int]
    let floorPrice: Double
    let supportsBars: Bool
    let sums: [Double]
    let reduced: Bool

    init(points: [PriceHistory.Point], overlays: Bool) {
        let count = points.count
        let budget = 512
        reduced = count > budget
        supportsBars = count <= 150 && points.allSatisfy {
            $0.open != nil && $0.high != nil && $0.low != nil
        }
        var priceIndices: [Int] = []
        var volumeIndices: [Int] = []
        var prefix: [Double] = []
        if overlays {
            prefix.reserveCapacity(count + 1)
            prefix.append(0)
        }
        var floor = Double.infinity
        // Two price extrema per interval, plus the first and last closes.
        let slots = (budget - 2) / 2
        let step = count > budget ? (count + slots - 1) / slots : 1
        for start in stride(from: 0, to: count, by: step) {
            let end = min(start + step, count)
            var low = start, high = start
            var peak: Int?
            var topVolume = -Double.infinity
            for i in start..<end {
                let price = points[i].close
                if price < points[low].close { low = i }
                if price >= points[high].close { high = i }
                if overlays {
                    prefix.append((prefix.last ?? 0) + price)
                    if let amount = points[i].volume, amount > topVolume {
                        topVolume = amount
                        peak = i
                    }
                }
            }
            floor = min(floor, points[low].close)
            let earlier = min(low, high), later = max(low, high)
            if start == 0 && earlier > 0 { priceIndices.append(0) }
            priceIndices.append(earlier)
            if later != earlier { priceIndices.append(later) }
            if end == count && later < count - 1 { priceIndices.append(count - 1) }
            if let peak { volumeIndices.append(peak) }
        }
        prices = priceIndices
        volumes = volumeIndices
        floorPrice = floor.isFinite ? floor : 0
        sums = prefix
    }

    func mean(at index: Int, period: Int) -> Double? {
        guard period > 0, index + 1 >= period, index + 1 < sums.count else { return nil }
        return (sums[index + 1] - sums[index + 1 - period]) / Double(period)
    }

    func meanIndices(period: Int) -> [Int] {
        guard period > 0, period < sums.count else { return [] }
        let start = period - 1
        return [start] + prices.filter { $0 > start }
    }
}

// Keep trace preparation below the equality check. Other panels and
// controls can redraw without scanning all candles. Point equality includes
// intra-series corrections, OHLC and volume, even when the dates match.
struct InteractiveHistory: View, Equatable {
    nonisolated static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.overlays == rhs.overlays && lhs.points == rhs.points
    }
    let points: [PriceHistory.Point]
    let overlays: Bool

    init(points: [PriceHistory.Point], overlays: Bool = false) {
        self.points = points
        self.overlays = overlays
    }
    var body: some View {
        HistoryChart(points: points, overlays: overlays)
    }
}

private struct HistoryChart: View {
    let points: [PriceHistory.Point]
    private let trace: HistoryTrace
    let overlays: Bool
    @State private var selected: Int?
    @State private var bars = false
    @State private var average = 0
    @State private var volume = false
    @State private var exact = false
    private var availableAverage: Int { overlays && average <= points.count ? average : 0 }
    @Environment(\.dynamicTypeSize) private var type

    init(points: [PriceHistory.Point], overlays: Bool = false) {
        self.points = points
        self.overlays = overlays
        trace = HistoryTrace(points: points, overlays: overlays)
    }

    var body: some View {
        let index = selected.flatMap { points.indices.contains($0) ? $0 : nil } ?? points.indices.last
        let supports = trace.supportsBars
        VStack(alignment: .leading, spacing: 8) {
            if let index {
                let point = points[index]
                HistoryPlot(points: points, trace: trace, overlays: overlays,
                            useBars: supports && bars, average: availableAverage, selected: $selected)
                    .equatable()
                if overlays && volume && !trace.volumes.isEmpty {
                    HistoryVolumePlot(points: points, indices: trace.volumes, selected: $selected)
                        .equatable()
                }
                HStack {
                    Caption(stampText(points.first?.time))
                    Spacer()
                    Caption(stampText(points.last?.time))
                }
                if trace.reduced {
                    Caption(volume && !trace.volumes.isEmpty
                            ? "The chart shows interval highs, lows and peak volume. Select a date for its actual readings."
                            : "The trace keeps interval highs and lows. Select a date for its actual readings.")
                }
                Divider()
                ViewThatFits(in: .horizontal) {
                    HStack {
                        reading(point, index: index).fixedSize()
                        Spacer()
                        if supports { stylePicker.frame(width: 160) }
                    }
                    VStack(alignment: .leading, spacing: 8) {
                        reading(point, index: index)
                        if supports { stylePicker }
                    }
                }
                if overlays && (points.count >= 20 || !trace.volumes.isEmpty) { controls }
                if point.open != nil || point.high != nil || point.low != nil || point.volume != nil {
                    excerpt(point)
                }
            }
        }
    }

    private var controls: some View {
        let layout = type.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
            : AnyLayout(HStackLayout(spacing: 6))
        return layout {
            if points.count >= 20 {
                Menu {
                    Picker("Simple moving average", selection: Binding(get: { availableAverage }, set: { average = $0 })) {
                        Text("No average").tag(0)
                        ForEach([20, 50, 100, 200], id: \.self) { n in
                            if n <= points.count { Text("SMA · \(n) bars").tag(n) }
                        }
                    }
                } label: {
                    Label(availableAverage == 0 ? "Average" : "SMA \(availableAverage)", systemImage: "waveform.path.ecg")
                        .foregroundStyle(Paint.amber).frame(minHeight: 44)
                }
                if !type.isAccessibilitySize { Spacer() }
            }
            if !trace.volumes.isEmpty {
                Toggle("Volume", isOn: $volume).toggleStyle(.button).tint(Paint.green)
            }
        }.font(.footnote.weight(.medium))
    }

    private func excerpt(_ point: PriceHistory.Point) -> some View {
        DisclosureGroup(isExpanded: $exact) {
            if exact {
                MetricTable(headers: ["Bar", "Value"], rows: exactRows(point))
            }
        } label: {
            Text("Exact values").font(.subheadline.weight(.medium)).frame(minHeight: 44)
        }
    }

    private func exactRows(_ point: PriceHistory.Point) -> [[String]] {
        var rows = [[String]]()
        if let open = point.open { rows.append(["Open", number(open, digits: 8)]) }
        if let high = point.high { rows.append(["High", number(high, digits: 8)]) }
        if let low = point.low { rows.append(["Low", number(low, digits: 8)]) }
        if let volume = point.volume { rows.append(["Volume", number(volume, digits: 8)]) }
        return rows
    }

    private var stylePicker: some View {
        Picker("Chart style", selection: $bars) {
            Text("Line").tag(false)
            Text("Candles").tag(true)
        }.aurynChoice(minimum: 160)
    }
    private func reading(_ p: PriceHistory.Point, index: Int) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Caption("Close · " + stampText(p.time))
            Text(number(p.close, digits: 8)).font(.headline.monospacedDigit())
            if overlays && volume && !trace.volumes.isEmpty && !exact {
                Text("Volume · " + figure(p.volume)).font(.footnote.monospacedDigit()).foregroundStyle(Paint.muted)
            }
            if availableAverage > 0 {
                let value = trace.mean(at: index, period: average).map { number($0, digits: 6) } ?? "—"
                Text("SMA \(average) · " + value).font(.footnote.monospacedDigit()).foregroundStyle(Paint.amber)
            }
        }
    }
}

// The binding belongs to this chart's stable parent. Only the cursor and
// readout need the selected index. Rebuilding hundreds of price and moving
// average marks for each drag sample wastes the frame budget.
private struct HistoryPlot: View, Equatable {
    let points: [PriceHistory.Point]
    let trace: HistoryTrace
    let overlays: Bool
    let useBars: Bool
    let average: Int
    @Binding var selected: Int?

    nonisolated static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.useBars == rhs.useBars && lhs.average == rhs.average &&
        lhs.overlays == rhs.overlays && lhs.points == rhs.points
    }

    var body: some View {
        let series = trace.meanIndices(period: average)
        let floorPrice = trace.floorPrice
        let line = Paint.direction((points.last?.close ?? 0) - (points.first?.close ?? 0))
        return Chart {
            ForEach(trace.prices, id: \.self) { i in
                let p = points[i]
                if useBars, let open = p.open, let high = p.high, let low = p.low {
                    let color = Paint.direction(p.close - open)
                    RuleMark(x: .value("Observation", i), yStart: .value("Low", low), yEnd: .value("High", high))
                        .foregroundStyle(color).lineStyle(StrokeStyle(lineWidth: 1))
                    RectangleMark(x: .value("Observation", i), yStart: .value("Body low", min(open, p.close)),
                                  yEnd: .value("Body high", max(open, p.close)), width: .ratio(0.65))
                        .foregroundStyle(color)
                } else {
                    AreaMark(x: .value("Observation", i), yStart: .value("Base", floorPrice),
                             yEnd: .value("Close", p.close))
                        .foregroundStyle(LinearGradient(colors: [line.opacity(0.20), line.opacity(0.005)],
                                                        startPoint: .top, endPoint: .bottom))
                    LineMark(x: .value("Observation", i), y: .value("Close", p.close)).foregroundStyle(line)
                        .lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                }
            }
            ForEach(series, id: \.self) { i in
                if let mean = trace.mean(at: i, period: average) {
                    LineMark(x: .value("Observation", i), y: .value("Mean", mean),
                             series: .value("Overlay","SMA")).foregroundStyle(Paint.amber)
                        .lineStyle(StrokeStyle(lineWidth: 1.6))
                }
            }
        }
        .chartXScale(domain: observationDomain(points.count))
        .chartYScale(domain: .automatic(includesZero: false))
        .chartXAxis(.hidden).chartXSelection(value: $selected)
        .chartOverlay { proxy in
            ChartReadingCursor(proxy: proxy, count: points.count, color: useBars ? Paint.violet : line,
                               selected: $selected) { points[$0].close }
                .allowsHitTesting(false).accessibilityHidden(true)
        }
        .chartYAxis {
            AxisMarks(position: .trailing, values: .automatic(desiredCount: 5)) { value in
                AxisGridLine(stroke: StrokeStyle(lineWidth: 1, dash: [3, 3])).foregroundStyle(Paint.hairline)
                AxisValueLabel().font(.caption2.monospacedDigit()).foregroundStyle(Paint.muted)
            }
        }
        .frame(height: 216)
        .accessibilityHint("Move across the chart to inspect a price, or open Dates and values.")
    }
}

// Panning updates the cursor and quote, leaving the bounded volume marks
// intact. The marker always represents the actual selected bar, even if the
// background was reduced to interval peaks for a long date range.
private struct HistoryVolumePlot: View, Equatable {
    let points: [PriceHistory.Point]
    let indices: [Int]
    @Binding var selected: Int?

    nonisolated static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.points == rhs.points && lhs.indices == rhs.indices
    }

    var body: some View {
        Chart(indices, id: \.self) { i in
            if let amount = points[i].volume {
                BarMark(x: .value("Observation", i), y: .value("Volume", amount))
                    .foregroundStyle(Paint.violet.opacity(0.48))
            }
        }
        .chartXScale(domain: observationDomain(points.count))
        .chartXAxis(.hidden).chartXSelection(value: $selected)
        .chartOverlay { proxy in
            ChartReadingCursor(proxy: proxy, count: points.count, color: Paint.green,
                               selected: $selected) { points[$0].volume }
                .allowsHitTesting(false).accessibilityHidden(true)
        }
        .chartYAxis {
            AxisMarks(position: .trailing, values: .automatic(desiredCount: 2)) { tick in
                AxisValueLabel {
                    if let value = tick.as(Double.self) {
                        Text(figure(value)).font(.caption2.monospacedDigit()).foregroundStyle(Paint.muted)
                    }
                }
            }
        }
        .frame(height: 58)
        .accessibilityLabel("Trading volume")
    }
}

struct ChartReadingCursor: View {
    let proxy: ChartProxy
    let count: Int
    let color: Color
    @Binding var selected: Int?
    let reading: (Int) -> Double?

    var body: some View {
        GeometryReader { geometry in
            let valid = selected.flatMap { (0..<count).contains($0) ? $0 : nil }
            let index = valid ?? (count - 1)
            if index >= 0, let anchor = proxy.plotFrame, let x = proxy.position(forX: index) {
                let frame = geometry[anchor]
                let center = frame.minX + x
                if valid != nil {
                    Path { path in
                        path.move(to: CGPoint(x: center, y: frame.minY))
                        path.addLine(to: CGPoint(x: center, y: frame.maxY))
                    }.stroke(Color.secondary.opacity(0.55), style: StrokeStyle(lineWidth: 1, dash: [4, 4]))
                }
                if let value = reading(index), let y = proxy.position(forY: value) {
                    Circle().fill(color).frame(width: 8, height: 8).position(x: center, y: frame.minY + y)
                }
            }
        }
    }
}
