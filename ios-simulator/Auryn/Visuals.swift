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
        let colors: [Color] = [Paint.violet, Paint.green, .orange]
        var items = summary.weights.prefix(3).enumerated().map {
            Slice(id: $0.element.0, amount: $0.element.1, color: colors[$0.offset])
        }
        let remainder = summary.weights.dropFirst(3).reduce(0.0) { $0 + $1.1 }
        if remainder > 0 {
            items.append(Slice(id: "Others", amount: remainder, color: .secondary))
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
                            Text(weight(active)).font(.title3.bold()).monospacedDigit()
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

struct InteractiveHistory: View {
    let points: [PriceHistory.Point]
    @State private var selected: Int?
    @State private var bars = false
    var overlays = false
    @State private var average = 0
    @State private var volume = false
    private var moving: [Double] {
        guard overlays, average > 0, points.count >= average else { return [] }
        var result = [Double]()
        var sum = 0.0
        for (i,p) in points.enumerated() {
            sum += p.close
            if i >= average { sum -= points[i-average].close }
            if i+1 >= average { result.append(sum/Double(average)) }
        }
        return result
    }
    private var supportsBars: Bool {
        points.count <= 150 && points.allSatisfy { $0.open != nil && $0.high != nil && $0.low != nil }
    }
    var body: some View {
        let index = selected.flatMap { points.indices.contains($0) ? $0 : nil } ?? points.indices.last
        let supports = supportsBars
        VStack(alignment: .leading, spacing: 8) {
            if let index {
                let point = points[index]
                plot(index, useBars: supports && bars)
                if overlays && volume {
                    Chart(points.indices,id: \.self) { i in
                        if let v = points[i].volume {
                            BarMark(x: .value("Bar",i),y: .value("Volume",v))
                                .foregroundStyle(i == index ? Paint.green : Paint.violet.opacity(0.37))
                        }
                    }.chartXAxis(.hidden).chartXSelection(value: $selected).frame(height: 58)
                }
                HStack {
                    Caption(stampText(points.first?.time))
                    Spacer()
                    Caption(stampText(points.last?.time))
                }
                Divider()
                ViewThatFits(in: .horizontal) {
                    HStack {
                        reading(point).fixedSize()
                        Spacer()
                        if supports { stylePicker.frame(width: 148) }
                    }
                    VStack(alignment: .leading, spacing: 8) {
                        reading(point)
                        if supports { stylePicker }
                    }
                }
                if overlays {
                    HStack {
                        Menu {
                            Picker("Simple moving average",selection: $average) {
                                Text("No average").tag(0)
                                ForEach([20,50,100,200],id: \.self) { n in
                                    Text("SMA · \(n) bars").tag(n).disabled(points.count < n)
                                }
                            }
                        } label: {
                            Label(average == 0 ? "Average" : "SMA \(average)",systemImage: "waveform.path.ecg")
                                .foregroundStyle(Paint.amber).frame(minHeight: 44)
                        }
                        Spacer()
                        if points.contains(where: { $0.volume != nil }) {
                            Toggle("Volume",isOn: $volume).toggleStyle(.button).tint(Paint.green)
                        }
                    }.font(.footnote.weight(.semibold))
                }
                if point.open != nil || point.volume != nil {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 66), spacing: 6, alignment: .leading)], spacing: 8) {
                        cell("Open", point.open)
                        cell("High", point.high)
                        cell("Low", point.low)
                        cell("Volume", point.volume, volume: true)
                    }.padding(10).background(Paint.soft.opacity(0.75), in: RoundedRectangle(cornerRadius: 13))
                    DisclosureGroup("Exact values") {
                        if let n = point.open { ValueLine("Open", number(n, digits: 8)) }
                        if let n = point.high { ValueLine("High", number(n, digits: 8)) }
                        if let n = point.low { ValueLine("Low", number(n, digits: 8)) }
                        if let n = point.volume { ValueLine("Volume", number(n, digits: 8)) }
                    }.font(.footnote)
                }
            }
        }
    }
    private var stylePicker: some View {
        Picker("Chart style", selection: $bars) {
            Text("Line").tag(false)
            Text("Candles").tag(true)
        }.pickerStyle(.segmented)
    }
    private func reading(_ p: PriceHistory.Point) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Caption(stampText(p.time))
            Text(number(p.close, digits: 6)).font(.headline.monospacedDigit())
        }
    }
    private func cell(_ title: String, _ value: Double?, volume: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.caption2).foregroundStyle(.secondary)
            if let value {
                Text(volume ? value.formatted(.number.notation(.compactName).precision(.significantDigits(1...4))) : number(value, digits: value < 1 ? 6 : 2))
                    .font(.footnote.weight(.semibold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.75)
            } else { Text("—") }
        }.accessibilityElement(children: .combine)
    }

    private func plot(_ index: Int, useBars: Bool) -> some View {
        let series = moving
        let floorPrice = points.map(\.close).min() ?? 0
        return Chart {
            ForEach(points.indices, id: \.self) { i in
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
                        .foregroundStyle(LinearGradient(colors: [Paint.violet.opacity(0.19), Paint.violet.opacity(0.01)],
                                                        startPoint: .top, endPoint: .bottom))
                    LineMark(x: .value("Observation", i), y: .value("Close", p.close)).foregroundStyle(Paint.violet)
                }
            }
            ForEach(series.indices, id: \.self) { i in
                LineMark(x: .value("Observation", i+average-1), y: .value("Mean", series[i]),
                         series: .value("Overlay","SMA")).foregroundStyle(Paint.amber)
                    .lineStyle(StrokeStyle(lineWidth: 1.6))
            }
            if selected != nil {
                RuleMark(x: .value("Selected", index)).foregroundStyle(Color.secondary.opacity(0.55))
                    .lineStyle(StrokeStyle(lineWidth: 1, dash: [4, 4]))
            }
            PointMark(x: .value("Observation", index), y: .value("Close", points[index].close))
                .foregroundStyle(Paint.violet).symbolSize(42)
        }
        .chartYScale(domain: .automatic(includesZero: false))
        .chartXAxis(.hidden).chartXSelection(value: $selected)
        .frame(height: 200)
        .accessibilityHint("Move across the chart to inspect a price, or open Dates and values.")
    }
}
