import SwiftUI
import UIKit
import Charts

enum Lens: String, CaseIterable {
    case chart = "Chart", atlas = "Atlas", pace = "Pace", financials = "Business", valuation = "Value"
    case technicals = "Technicals", analysts = "Analysts", ownership = "Ownership", news = "News"
    case indicators = "Indicators", options = "Options", notes = "Notes", ask = "Ask"
    init(route: String) {
        switch route {
        case "Snapshot": self = .atlas
        case "Financials": self = .financials
        case "Thesis": self = .ownership
        case "Valuation": self = .valuation
        case "Advanced": self = .indicators
        default: self = Lens(rawValue: route) ?? .chart
        }
    }
    func allowed(_ data: Snapshot, _ symbol: String) -> Bool {
        let f = data.access.features
        switch self {
        case .chart: return true
        case .atlas: return f.overview == true
        case .pace, .technicals: return f.technicals == true
        case .financials: return f.financials == true || f.business == true
        case .valuation: return f.value == true
        case .analysts: return f.analysts == true && !symbol.contains("/")
        case .ownership: return (f.business == true || f.advanced == true) && !symbol.contains("/")
        case .news: return (data.demo || f.news == true) && !symbol.contains("/")
        case .indicators: return f.advanced == true || f.technicals == true
        case .options: return !data.demo && f.options == true && !symbol.contains("/")
        case .notes: return !data.demo
        case .ask: return data.demo || data.marketEnabled
        }
    }
}

extension Lens {
    var glyph: String {
        switch self {
        case .chart: return "chart.xyaxis.line"
        case .atlas: return "square.3.layers.3d"
        case .pace: return "metronome"
        case .financials: return "building.2"
        case .valuation: return "scale.3d"
        case .technicals: return "chart.bar.xaxis"
        case .analysts: return "person.2"
        case .ownership: return "person.3"
        case .news: return "newspaper"
        case .indicators: return "waveform.path.ecg"
        case .options: return "chart.line.uptrend.xyaxis"
        case .notes: return "note.text"
        case .ask: return "text.bubble"
        }
    }
    var accent: Color {
        switch self {
        case .atlas, .financials, .ownership: return Paint.green
        case .pace: return Paint.violet
        case .valuation, .notes: return Paint.amber
        default: return Paint.violet
        }
    }
}

// Tab placement is derived from the same selection that renders the report.
// A resized window or a swipe cannot strand the highlight on a hidden page.
struct LensBar: View {
    let list: [Lens]
    @Binding var selection: Lens
    var showAll: (() -> Void)? = nil
    var previous: Lens? = nil
    private var ordered: [Lens] {
        let first:[Lens] = [.pace,.atlas,.chart,.valuation]
        return first.filter { list.contains($0) } + list.filter { !first.contains($0) && $0 != .ask } + list.filter { $0 == .ask }
    }
    var body: some View {
        HStack(spacing:0) {
            if let previous, previous != selection, list.contains(previous) {
                Button { selection = previous } label: {
                    Image(systemName:"arrow.uturn.backward").frame(width:44,height:44)
                }.accessibilityLabel("Return to " + previous.rawValue)
            }
            ScrollViewReader { reader in
                ScrollView(.horizontal,showsIndicators:false) {
                    HStack(spacing:2) {
                        ForEach(ordered,id:\.self) { item in
                            Button { selection = item } label: {
                                Text(item.rawValue).font(.subheadline.weight(item == selection ? .bold : .medium))
                                    .foregroundStyle(item == selection ? Paint.violet : Paint.ink)
                                    .fixedSize().padding(.horizontal,11).frame(minHeight:36)
                                    .overlay(alignment:.bottom) { if item == selection { Capsule().fill(Paint.violet).frame(height:3).padding(.horizontal,9) } }.frame(minHeight:44).contentShape(Rectangle())
                            }.buttonStyle(.plain).id(item).accessibilityAddTraits(item == selection ? .isSelected : [])
                            .accessibilityIdentifier("lens."+item.rawValue)
                        }
                    }
                }.accessibilityIdentifier("research.strip").onChange(of:selection,initial:true) { _,item in reader.scrollTo(item) }
            }
            if let showAll {
                Button(action:showAll) {Image(systemName:"square.grid.2x2").frame(width:44,height:44)}
                    .accessibilityLabel("All research views").accessibilityIdentifier("lens.all")
            }
        }.padding(.horizontal,6).buttonStyle(.plain).aurynGlass(cornerRadius:23)
    }
}

struct ResearchMenu: View {
    let list: [Lens]
    @Binding var selection: Lens
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var textSize
    var body: some View {
        NavigationStack {
            ContentPage {
                group("Research", [.atlas, .pace, .chart, .valuation])
                group("Company", [.financials, .analysts, .ownership, .news])
                group("Trading", [.technicals, .indicators, .options])
                group("Workspace", [.notes, .ask])
            }.navigationTitle("Research views").navigationBarTitleDisplayMode(.inline)
                .toolbar { CloseButton() }
        }
    }
    @ViewBuilder private func group(_ heading: String, _ items: [Lens]) -> some View {
        let visible = items.filter { list.contains($0) }
        if !visible.isEmpty {
            Kicker(title: heading)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: textSize > .xLarge ? 230 : 145), spacing: 8)], spacing: 8) {
                ForEach(visible, id: \.self) { lens in
                    destination(lens)
                }
            }
        }
    }

    private func destination(_ lens: Lens) -> some View {
        let chosen = lens == selection
        let shape = RoundedRectangle(cornerRadius: 17, style: .continuous)
        let fill: Color = chosen ? lens.accent.opacity(0.12) : Paint.paper.opacity(0.86)
        return Button {
            selection = lens
            dismiss()
        } label: {
            HStack(spacing: 8) {
                Image(systemName: lens.glyph).font(.subheadline.weight(.medium))
                    .foregroundStyle(lens.accent).frame(width: 19).accessibilityHidden(true)
                Text(lens.rawValue).font(.subheadline.weight(chosen ? .medium : .regular))
                    .foregroundStyle(Paint.ink).multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                if chosen {
                    Image(systemName: "checkmark").font(.caption.weight(.medium))
                        .foregroundStyle(lens.accent).accessibilityHidden(true)
                }
            }
            .padding(.horizontal, 11).padding(.vertical, 7)
            .frame(maxWidth: .infinity, minHeight: 51, alignment: .leading)
            .background(fill, in: shape)
            .overlay(shape.strokeBorder(chosen ? lens.accent.opacity(0.35) : Paint.hairline, lineWidth: 0.6)
                .allowsHitTesting(false))
            .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityIdentifier("menu." + lens.rawValue)
            .accessibilityHint(lens.scope).accessibilityAddTraits(chosen ? .isSelected : [])
    }
}

// Measure each value column once across the complete visible sample, including
// its header. Rows share the same trailing edges even with negative figures,
// currency symbols or missing readings. Width is decided for the entire table.
struct MetricTable: View {
    let headers: [String]
    let rows: [[String]]
    let onSelect: ((Int) -> Void)?
    let highlighted: Int?
    let selectionHint: String
    let markers: [Color]
    let notes: [String?]
    @ScaledMetric(relativeTo: .footnote) private var size: CGFloat = 13
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.legibilityWeight) private var weight

    init(headers: [String], rows: [[String]], highlighted: Int? = nil,
         selectionHint: String = "Open details", markers: [Color] = [], notes: [String?] = [],
         onSelect: ((Int) -> Void)? = nil) {
        self.highlighted = highlighted
        self.selectionHint = selectionHint
        self.markers = markers
        self.notes = notes
        // Keep the original row indexes for taps and selection. A comparison
        // column with no reported readings adds nothing to the comparison.
        // Sparse columns retain their gaps, and an actual zero is a reading.
        let columns = headers.indices.filter { column in
            column == 0 || rows.contains { row in
                row.indices.contains(column) && !row[column].isEmpty && row[column] != "—"
            }
        }
        if !columns.isEmpty && columns.count < headers.count {
            self.headers = columns.map { headers[$0] }
            self.rows = rows.map { row in columns.map { row.indices.contains($0) ? row[$0] : "—" } }
        } else {
            self.headers = headers
            self.rows = rows
        }
        self.onSelect = onSelect
    }

    private func field(_ row: [String], _ column: Int) -> String {
        guard row.indices.contains(column), !row[column].isEmpty else { return "—" }
        return row[column]
    }

    // Highlight and disclosure changes often invalidate a parent without
    // changing the table. Retain only this view's last measurement, never
    // closures, selection or values from a different table in a global cache.
    private final class Measurements {
        var size: CGFloat = 0
        var bold = false
        var marked = false
        var headers = [String]()
        var rows = [[String]]()
        var widths = [CGFloat]()
    }
    @State private var measurements = Measurements()

    private func widths() -> [CGFloat] {
        let previous = measurements
        if previous.size == size, previous.bold == (weight == .bold),
           previous.marked == !markers.isEmpty, previous.headers == headers, previous.rows == rows {
            return previous.widths
        }
        let font = UIFont.monospacedDigitSystemFont(ofSize: size, weight: weight == .bold ? .bold : .medium)
        // Repeated placeholders, units and period labels share a measurement.
        // Keep this local so private values never outlive the rendered table.
        var widthsByText: [String: CGFloat] = [:]
        func measure(_ text: String) -> CGFloat {
            if let width = widthsByText[text] { return width }
            let width = ceil((text as NSString).size(withAttributes: [.font: font]).width) + 4
            widthsByText[text] = width
            return width
        }
        let result = headers.indices.map { column -> CGFloat in
            if column == 0 {
                var first = max(76, measure(headers[0]))
                // A strike, amount or date in the first column also needs
                // enough room. Longer descriptive labels can wrap normally.
                for row in rows {
                    let label = field(row, 0)
                    if label.contains(where: \.isNumber) && label.count <= 18 {
                        first = max(first, measure(label))
                    }
                }
                return first + (markers.isEmpty ? 0 : 12)
            }
            return rows.reduce(measure(headers[column])) { width, row in
                max(width, measure(field(row, column)))
            }
        }
        previous.size = size
        previous.bold = weight == .bold
        previous.marked = !markers.isEmpty
        previous.headers = headers
        previous.rows = rows
        previous.widths = result
        return result
    }

    private var facts: Bool {
        onSelect == nil && markers.isEmpty && notes.isEmpty &&
        (headers == ["Measure", "Value"] || headers == ["Field", "Value"])
    }

    var body: some View {
        if headers.count == 1, !rows.isEmpty {
            if onSelect != nil || !markers.isEmpty || notes.contains(where: { !($0 ?? "").isEmpty }) {
                table(nil)
            } else {
                Caption("No values reported for this comparison.")
            }
        } else if headers.count > 1, !rows.isEmpty {
            if type.isAccessibilitySize {
                table(nil)
            } else {
                let sizes = widths()
                ViewThatFits(in: .horizontal) {
                    table(sizes)
                    if headers.count >= 4 && type <= .xLarge {
                        // Keep a single header and aligned numbers when a
                        // comparison is wider than the phone in portrait.
                        ScrollView(.horizontal) {
                            table(sizes).fixedSize(horizontal: true, vertical: false)
                        }.scrollIndicators(.visible)
                            .scrollIndicatorsFlash(onAppear: true)
                            .accessibilityHint("Scroll horizontally for more columns")
                    } else {
                        table(nil)
                    }
                }
            }
        }
    }

    private func table(_ widths: [CGFloat]?) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            if let widths, !facts {
                line(headers, widths: widths, header: true, marker: nil)
                    .background {
                        RoundedRectangle(cornerRadius: 7, style: .continuous)
                            .fill(Paint.soft.opacity(0.68)).padding(.horizontal, -4)
                    }
                    .accessibilityAddTraits(.isHeader)
            }
            ForEach(rows.indices, id: \.self) { index in
                if index > 0 { Divider().opacity(0.58) }
                if let onSelect {
                    Button { onSelect(index) } label: {
                        entry(index, widths: widths)
                            .background(highlighted == index ? Paint.violet.opacity(0.09) : Color.clear,
                                        in: RoundedRectangle(cornerRadius: 9))
                    }.buttonStyle(.plain)
                        .accessibilityLabel(Text(verbatim: spoken(index)))
                        .accessibilityHint(Text(verbatim: selectionHint))
                } else {
                    entry(index, widths: widths)
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel(Text(verbatim: spoken(index)))
                }
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    private func note(_ index: Int) -> String? {
        notes.indices.contains(index) ? notes[index] : nil
    }

    private func spoken(_ index: Int) -> String {
        let row = rows[index]
        let fields = headers.indices.map { headers[$0] + " " + field(row, $0) }.joined(separator: ", ")
        if let context = note(index) { return fields + ", " + context }
        return fields
    }

    private func caption(_ note: String) -> some View {
        Text(verbatim: note).font(.caption).foregroundStyle(Paint.muted)
            .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
    }

    @ViewBuilder private func entry(_ index: Int, widths: [CGFloat]?) -> some View {
        let row = rows[index]
        let marker = markers.indices.contains(index) ? markers[index] : nil
        if let widths {
            line(row, widths: widths, header: false, marker: marker, context: note(index))
        } else if facts {
            ValueLine(field(row, 0), field(row, 1)).padding(.vertical, 3)
        } else {
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    if let marker { dot(marker) }
                    Text(verbatim: field(row, 0)).font(.subheadline.weight(.medium))
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                    if onSelect != nil { chevron }
                }
                if let context = note(index) { caption(context) }
                ForEach(1..<headers.count, id: \.self) { i in
                    let reading = field(row, i)
                    if reading != "—" || headers.count == 2 {
                        ValueLine(headers[i], reading)
                    }
                }
            }.multilineTextAlignment(.leading)
                .padding(.vertical, 8).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                .contentShape(Rectangle())
        }
    }

    private var chevron: some View {
        Image(systemName: "chevron.right").font(.caption2.weight(.medium))
            .foregroundStyle(Paint.muted).frame(width: 10).accessibilityHidden(true)
    }

    private func dot(_ color: Color) -> some View {
        Circle().fill(color).frame(width: 7, height: 7).accessibilityHidden(true)
    }

    private func line(_ row: [String], widths: [CGFloat], header: Bool, marker: Color?, context: String? = nil) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 5) {
                if !markers.isEmpty { dot(marker ?? .clear) }
                VStack(alignment: .leading, spacing: 3) {
                    Text(verbatim: field(row, 0)).multilineTextAlignment(.leading)
                        .foregroundStyle(header || facts ? Paint.muted : Paint.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    if let context { caption(context) }
                }
            }.frame(minWidth: widths[0], idealWidth: widths[0], maxWidth: .infinity, alignment: .leading)
            ForEach(1..<headers.count, id: \.self) { i in
                Text(verbatim: field(row, i)).multilineTextAlignment(.trailing)
                    .fixedSize(horizontal: true, vertical: true)
                    .frame(width: widths[i], alignment: .trailing)
            }
            if onSelect != nil { chevron.opacity(header ? 0 : 1) }
        }
        .font(.system(size: size, weight: header ? .medium : .regular))
        .monospacedDigit().foregroundStyle(header ? Paint.muted : Paint.ink)
        .padding(.vertical, header ? 5 : 6)
        .frame(minHeight: header ? 29 : (onSelect == nil ? 33 : 44))
        .contentShape(Rectangle())
    }
}

struct DecisionHero: View {
    let study: CompanyStudy
    @Environment(\.dynamicTypeSize) private var textSize
    private var decision: Datum { study.atlas["decision"] }
    private var edge: Datum { study.atlas["edge"] }
    private var risk: Bool { edge["riskReview"].raw as? Bool == true }
    private var severity: Color {
        switch decision["explanation"]["code"].string {
        case "insolvency", "funding", "deterioration": return Paint.loss
        default: return risk ? Paint.amber : Paint.ink
        }
    }

    var body: some View {
        let review = StudyReview(decision)
        let direction = StudyDirection(decision)
        let paused = risk || decision["explanation"]["code"].string == "growthReview"
        let detail = review.detail ?? decision["headline"].string ?? decision["explanation"]["detail"].string
        return ResearchPanel(inset: 14, gap: 8) {
            VStack(alignment: .leading, spacing: 6) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Label("Decision Atlas", systemImage: "diamond.fill").font(.footnote.weight(.semibold)).foregroundStyle(Paint.green)
                    Spacer(minLength: 0)
                    if let label = direction.context {
                        Text(label).font(.caption).foregroundStyle(Paint.muted)
                            .multilineTextAlignment(.trailing)
                    }
                }
                Text(verbatim: direction.action).font(.system(.title, design: .rounded, weight: .bold))
                    .foregroundStyle(paused ? Paint.amber : Paint.ink)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader).accessibilityIdentifier("atlas.reading")
                if paused {
                    Label("Contributions paused", systemImage: "pause.circle")
                        .font(.footnote.weight(.medium)).foregroundStyle(Paint.muted)
                }
            }
        } details: {
            if let title = review.title, title != direction.action, title != detail {
                Text(title).font(.subheadline.weight(.medium)).foregroundStyle(severity)
            }
            if let detail, !detail.isEmpty, ResearchCopy.guidance(detail) != direction.action {
                Text(verbatim: ResearchCopy.guidance(detail)).font(.subheadline)
                    .foregroundStyle(Paint.ink).fixedSize(horizontal: false, vertical: true)
            }
            if !paused, let other = direction.alternate, study.source["company"]["assetType"].string == "stock" {
                ValueLine(other.title, other.action).font(.footnote)
            }
            if decision["growthCandidate"].raw as? Bool == true,
               decision["explanation"]["code"].string != "financials" {
                GrowthEvidence(decision: decision)
            }
            periods
        }
    }

    private var columns: AnyLayout {
        if textSize > .xLarge { return AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) }
        return AnyLayout(HStackLayout(alignment: .top, spacing: 10))
    }

    @ViewBuilder private var periods: some View {
        let rows = edge["pacePeriods"].list.filter { parseStamp($0["date"].string) != nil && MonthlyZone.level($0) != nil }
        if !rows.isEmpty {
            Divider()
            columns {
                ForEach(0..<rows.count, id: \.self) { i in
                    period(rows[i])
                }
            }
        } else if !risk, let reason = edge["pacePresentation"]["detail"].string {
            Caption(ResearchCopy.guidance(reason))
        }
    }

    private func period(_ row: Datum) -> some View {
        let code = row["level"].text
        let tint = zoneInk(code)
        let label = row["key"].text == "forming" ? "Forming" : "Completed"
        return VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 5) {
                if row["level"].numeric != nil { PaceGem(color: tint).frame(width: 13, height: 13) }
                Text(label).foregroundStyle(Paint.muted)
                Text("P" + code).fontWeight(.medium).foregroundStyle(tint)
            }.font(.footnote)
            if let date = row["date"].string { Text(StudyDate.session(date)).font(.caption).foregroundStyle(Paint.muted) }
        }
        .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
    }
}

private struct GrowthEvidence: View {
    let decision: Datum
    private var figures: Datum { decision["brief"]["businessNumbers"] }
    private var criteria: [Datum] { decision["growthAssessment"]["requirements"].list }

    var body: some View {
        DisclosureGroup {
            if let date = decision["period"].string { Caption("Period ending " + StudyDate.session(date)) }
            ValueLine("Revenue growth", pct(figures["revenueGrowth"].numeric))
            ValueLine("Operating margin", figure(figures["operatingMargin"].numeric, "%"))
            if let currency = figures["currency"].string {
                ValueLine("Free cash flow", figure(figures["fcf"].numeric, "money", currency))
            }
            if let months = figures["runway"].numeric {
                ValueLine("Runway after capital spending", number(months, digits: 1) + " months")
            }
            ValueLine("Change in diluted shares", pct(figures["dilution"].numeric))
            checks
        } label: {
            Label("Growth and funding checks", systemImage: "chart.bar.xaxis")
                .font(.subheadline.weight(.medium))
        }.accessibilityIdentifier("atlas.growth")
    }

    @ViewBuilder private var checks: some View {
        let rows = criteria
        if !rows.isEmpty {
            Divider()
            Caption("A checkmark means the report meets the model’s threshold. An open circle means the threshold was missed or data is missing.")
            ForEach(0..<rows.count, id: \.self) { i in
                let met = rows[i]["met"].raw as? Bool == true
                HStack(alignment: .firstTextBaseline, spacing: 7) {
                    Image(systemName: met ? "checkmark.circle" : "circle")
                        .foregroundStyle(met ? Paint.green : Paint.muted)
                        .accessibilityLabel(met ? "Met" : "Unconfirmed")
                    Text(verbatim: rows[i]["label"].text).fixedSize(horizontal: false, vertical: true)
                }.font(.footnote).accessibilityElement(children: .combine)
            }
        }
    }
}

struct ClosingRange: View {
    let study: CompanyStudy
    private var primary: Color { Paint.ink }
    private var muted: Color { Paint.muted }
    private var accent: Color { Paint.violet }
    @State private var expanded = false
    private func prices(_ low: Double, _ last: Double, _ high: Double) -> some View {
        let left = money(low, study.currency, detail: low < 1)
        let close = money(last, study.currency, detail: last < 1)
        let right = money(high, study.currency, detail: high < 1)
        return ViewThatFits(in: .horizontal) {
            HStack(spacing: 4) {
                Text(left).fixedSize()
                Spacer(minLength: 0)
                Text("Last close " + close).foregroundStyle(accent).fixedSize()
                Spacer(minLength: 0)
                Text(right).fixedSize()
            }
            VStack(alignment: .leading, spacing: 3) {
                Text("Low " + left)
                Text("Last close " + close).foregroundStyle(accent)
                Text("High " + right)
            }
        }.font(.caption.monospacedDigit()).foregroundStyle(primary)
    }

    var body: some View {
        let c = study.model["closing"]
        if let low = c["low"].numeric, let high = c["high"].numeric, let last = c["last"].numeric {
            let fraction = high > low ? min(1, max(0, (last-low)/(high-low))) : 0.5
            Button { expanded.toggle() } label: {
                VStack(alignment: .leading, spacing: 5) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(c["label"].string ?? "Closing range").font(.caption.weight(.medium))
                        Spacer(minLength: 3)
                        Text(StudyDate.session(c["to"].string)).font(.caption)
                        Image(systemName: expanded ? "chevron.up" : "chevron.down").font(.caption2.weight(.medium))
                    }.foregroundStyle(muted)
                    GeometryReader { frame in
                        let width = max(0, frame.size.width-10)
                        Capsule().fill(Paint.hairline).frame(height: 4)
                            .overlay(alignment: .leading) {
                                Capsule().fill(LinearGradient(colors: [Paint.green, accent], startPoint: .leading, endPoint: .trailing))
                                    .frame(width: 5 + width*CGFloat(fraction))
                            }.overlay(alignment: .leading) {
                                Circle().fill(accent).frame(width: 10, height: 10)
                                    .overlay(Circle().strokeBorder(Paint.paper, lineWidth: 1.25))
                                    .offset(x: width*CGFloat(fraction))
                            }.frame(height: 10)
                    }.frame(height: 10).accessibilityHidden(true)
                    prices(low, last, high)
                    if expanded {
                        Text(StudyDate.session(c["from"].string) + " to " + StudyDate.session(c["to"].string) + " · " + study.currency)
                            .font(.footnote.weight(.medium)).padding(.top, 5)
                        Text("The marker shows the last completed session. The quote above can change during trading.").font(.footnote).foregroundStyle(muted)
                    }
                }.frame(minHeight: 44).contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityIdentifier("research.range")
                .accessibilityValue(expanded ? "Expanded" : "Collapsed")
        }
    }
}


private struct AtlasSignals: View {
    @EnvironmentObject private var store: Store
    let study: CompanyStudy
    let visible: [Lens]
    let openView: ((Lens) -> Void)?

    private var items: [Datum] {
        let prefs = store.preferences
        let categories = ["Business": "business", "Value": "valuation", "Momentum": "price", "Risk": "price", "Ownership": "ownership"]
        var seen = Set<String>()
        return study.model["reference"]["signals"].list.filter { signal in
            guard ResearchCopy.hasContent(signal["valueLabel"]) || signal["value"].numeric != nil,
                  let label = signal["label"].string, !label.isEmpty else { return false }
            if label == "Momentum", prefs.hiddenSignals.contains("technicals") { return false }
            if label == "Ownership", prefs.hiddenSignals.contains("institutions") { return false }
            if let key = categories[label], !prefs.visibleMetrics.contains(key) { return false }
            let metric = signal["metricLabel"].string ?? label
            return !metric.isEmpty && seen.insert(metric.lowercased()).inserted
        }
    }

    private func title(for signal: Datum) -> String {
        if let name = signal["metricLabel"].string {
            switch name.uppercased() {
            case "INSTITUTIONAL %": return "Institutional ownership"
            case "DRAWDOWN": return "Drawdown"
            default: return name
            }
        }
        let category = signal["label"].text
        let names = ["Business":"Revenue growth", "Value":"Base case", "Momentum":"RSI · 14",
                     "Catalysts":"Next earnings", "Ownership":"Owner trend", "Risk":"Risk"]
        return names[category] ?? category
    }

    private func line(_ signal: Datum, destination: Lens, linked: Bool) -> some View {
        let businessCurrency = study.model["reference"]["brief"]["businessNumbers"]["currency"].string
        let currency = signal["label"].text == "Business" ? (businessCurrency ?? study.currency) : study.currency
        let supplied = ResearchCopy.hasContent(signal["valueLabel"]) ? signal["valueLabel"].string : nil
        let amount = supplied ?? figure(signal["value"].numeric, signal["unit"].text, currency)
        let name = Text(title(for: signal)).foregroundStyle(Paint.ink)
        let value = Text(amount).fontWeight(.medium).monospacedDigit().foregroundStyle(Paint.ink)
        return HStack(alignment: .firstTextBaseline, spacing: 9) {
            Image(systemName: destination.glyph).foregroundStyle(destination.accent)
                .frame(width: 20).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        name.fixedSize()
                        Spacer(minLength: 0)
                        value.fixedSize()
                    }
                    VStack(alignment: .leading, spacing: 3) { name; value }
                }
                if store.preferences.detail == "advanced", let detail = signal["detail"].string {
                    Text(ResearchCopy.prose(detail)).font(.footnote).foregroundStyle(Paint.muted)
                }
            }.frame(maxWidth: .infinity, alignment: .leading)
            Image(systemName: "chevron.right").font(.caption.weight(.medium))
                .foregroundStyle(Paint.muted).opacity(linked ? 1 : 0).accessibilityHidden(true)
        }
        .font(.subheadline).multilineTextAlignment(.leading)
        .fixedSize(horizontal: false, vertical: true).padding(.vertical, 7)
        .frame(minHeight: 44).contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    var body: some View {
        let rows = items
        if !rows.isEmpty {
            Surface(inset: 12, gap: 0) {
                ForEach(rows.indices, id: \.self) { i in
                    if i > 0 { Divider().padding(.leading, 29) }
                    let item = rows[i]
                    let destination = Lens(route: item["target"].text)
                    if visible.contains(destination), destination != .atlas, let openView {
                        Button { openView(destination) } label: {
                            line(item, destination: destination, linked: true)
                        }.buttonStyle(.plain).accessibilityHint("Open " + destination.rawValue)
                    } else {
                        line(item, destination: destination, linked: false)
                    }
                }
            }
        }
    }
}

struct DecisionBody: View {
    let study: CompanyStudy
    var visible: [Lens] = []
    var openView: ((Lens) -> Void)? = nil

    var body: some View {
        let atlas = study.atlas
        AtlasSignals(study: study, visible: visible, openView: openView)
        AtlasHighlights(study: study)
        DecisionFactors(atlas: atlas)
        scoreAndCoverage
    }

    @ViewBuilder private var scoreAndCoverage: some View {
        let checks = study.model["reference"]["brief"]["checks"].list.filter { $0["label"].string != nil }
        let notes = coverageNotes(checks)
        let scored = !study.model["decision"]["lenses"].list.isEmpty
        let audited = !checks.isEmpty || !notes.isEmpty
        if scored || audited {
            Surface(inset: 12, gap: 5) {
                if scored { ScoreSummary(study: study).id(study.created) }
                if audited {
                    if scored { Divider() }
                    DisclosureGroup {
                        coverageRows(checks, notes)
                    } label: {
                        Label("Data checks", systemImage: "checklist")
                    }
                }
            }
        }
    }

    private func coverageRows(_ checks: [Datum], _ notes: [String]) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            ForEach(checks.indices, id: \.self) { i in
                let check = checks[i]
                if i > 0 { Divider() }
                ValueLine(check["label"].text, human(check["status"].text))
                if let detail = check["detail"].string, !detail.isEmpty {
                    Caption(parseStamp(detail) == nil ? ResearchCopy.guidance(detail) : stampText(detail))
                }
            }
            ForEach(notes, id: \.self) { note in Caption(note) }
            if let observed = study.source["retrievedAt"].string {
                Caption("Report retrieved " + stampText(observed))
            }
        }
    }

    private func coverageNotes(_ checks: [Datum]) -> [String] {
        var seen = Set(checks.compactMap { $0["detail"].string }.map { ResearchCopy.guidance($0) })
        return study.source["issues"].list.compactMap { item in
            guard let value = item.string ?? item["message"].string else { return nil }
            let text = ResearchCopy.prose(value).trimmingCharacters(in: .whitespacesAndNewlines)
            guard !text.isEmpty, seen.insert(text).inserted else { return nil }
            return text
        }
    }
}

private func availableMeasures(_ items: [Datum]) -> [Datum] {
    var keys = Set<String>()
    var labels = Set<String>()
    return items.filter { item in
        guard item["value"].numeric != nil,
              let key = item["key"].string?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(),
              let label = item["label"].string?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(),
              !["", "-", "—", "null", "undefined"].contains(key),
              !["", "-", "—", "null", "undefined"].contains(label),
              !keys.contains(key), !labels.contains(label) else { return false }
        keys.insert(key)
        labels.insert(label)
        return true
    }
}

private struct AtlasHighlights: View {
    let study: CompanyStudy
    @State private var showingAll = false
    @Environment(\.dynamicTypeSize) private var type

    private func highlights(_ items: [Datum]) -> [Datum] {
        let priority = ["revenue", "fcf", "netIncome", "operatingMargin", "roe", "roa", "operatingCashFlow"]
        let focus = items.filter { AtlasTopic.of($0) == .business }
        let pool = !focus.isEmpty ? focus : items
        return Array(pool.sorted {
            (priority.firstIndex(of: $0["key"].text) ?? priority.count) <
            (priority.firstIndex(of: $1["key"].text) ?? priority.count)
        }.prefix(4))
    }
    var body: some View {
        let items = availableMeasures(study.atlas["metrics"].list)
        let featured = highlights(items)
        let business = featured.contains { AtlasTopic.of($0) == .business }
        let brief = study.model["reference"]["brief"]["business"]
        if !featured.isEmpty {
            let layout = type > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 0))
                                        : AnyLayout(HStackLayout(alignment: .firstTextBaseline))
            VStack(alignment: .leading, spacing: 7) {
                layout {
                    Text(business ? "Business & growth" : "Key measures").font(.headline.weight(.medium)).foregroundStyle(Paint.ink)
                        .frame(maxWidth: .infinity, alignment: .leading).accessibilityAddTraits(.isHeader)
                    if items.count > featured.count {
                        Button {
                            showingAll = true
                        } label: {
                            Text("All \(items.count) measures").font(.footnote.weight(.medium))
                                .foregroundStyle(Paint.violet).frame(minHeight: 44)
                        }.accessibilityIdentifier("atlas.measures")
                    }
                }
                AtlasMeasureGrid(study: study, items: featured, title: business ? brief["title"].string : nil)
                if business, let reason = brief["reason"].string { Caption(reason) }
            }
            .sheet(isPresented: $showingAll) {
                AtlasMeasureSheet(study: study, items: items)
            }
        }
    }
}

private struct AtlasMeasureSheet: View {
    private struct Entry {
        let topic: AtlasTopic
        let searchable: String
        let metric: Measure
    }
    private let symbol: String
    private let index: [Entry]
    @State private var term = ""

    init(study: CompanyStudy, items: [Datum]) {
        symbol = study.symbol
        let source = AtlasMeasureSource(study: study)
        // Build the matching history and source links when opening the sheet,
        // keeping report traversal out of the search field's update path.
        index = items.map { item in
            let topic = AtlasTopic.of(item)
            let metric = source.measure(item)
            let text = [metric.label, item["key"].text, topic.rawValue].joined(separator: " ")
            return Entry(topic: topic, searchable: text, metric: metric)
        }
    }

    private var grouped: [AtlasTopic: [Measure]] {
        let query = term.trimmingCharacters(in: .whitespacesAndNewlines)
        var result: [AtlasTopic: [Measure]] = [:]
        for entry in index where query.isEmpty || entry.searchable.localizedCaseInsensitiveContains(query) {
            result[entry.topic, default: []].append(entry.metric)
        }
        return result
    }

    var body: some View {
        let matches = grouped
        NavigationStack {
            ContentPage {
                if matches.isEmpty { Caption("No measures match your search.") }
                ForEach(AtlasTopic.allCases, id: \.self) { topic in
                    if let rows = matches[topic] {
                        MeasureGrid(metrics: rows, title: topic.rawValue)
                    }
                }
            }
            .navigationTitle(symbol + " measures").navigationBarTitleDisplayMode(.inline)
            .searchable(text: $term, placement: .navigationBarDrawer(displayMode: .always), prompt: "Find a measure")
            .toolbar { CloseButton() }
        }
    }
}

private struct DecisionFactors: View {
    let atlas: Datum
    @State private var side = "Summary"

    private func rows(_ factors: [Datum], both: Bool) -> [Datum] {
        guard both else { return factors }
        let support = factors.filter { $0["side"].text == "buy" }
        let risks = factors.filter { $0["side"].text == "wait" }
        switch side {
        case "Supports": return support
        case "Risks": return risks
        default: return [support.first, risks.first].compactMap { $0 }
        }
    }

    private func unique(_ rows: [Datum], excluding existing: [String] = []) -> [String] {
        var seen = Set(existing.map { ResearchCopy.guidance($0) })
        return rows.compactMap { item in
            guard let value = item.string, !value.isEmpty else { return nil }
            let text = ResearchCopy.guidance(value)
            return seen.insert(text).inserted ? text : nil
        }
    }

    private var factors: [Datum] {
        var seen = Set<String>()
        return atlas["factors"].list.filter { item in
            guard let text = item["text"].string, !text.isEmpty else { return false }
            return seen.insert(ResearchCopy.guidance(text)).inserted
        }
    }
    var body: some View {
        let factors = self.factors
        let both = factors.contains { $0["side"].text == "buy" } && factors.contains { $0["side"].text == "wait" }
        let shown = factors.map { $0["text"].text }
        let changes = unique(atlas["decision"]["changeConditions"].list, excluding: shown)
        let risks = unique(atlas["decision"]["risks"].list, excluding: shown + changes)
        if !factors.isEmpty || !changes.isEmpty || !risks.isEmpty {
            Surface(gap: 10) {
                if !factors.isEmpty {
                    Text("What drives the decision").font(.headline.weight(.medium))
                        .foregroundStyle(Paint.ink).accessibilityAddTraits(.isHeader)
                    if both { AurynTabs(items: ["Summary", "Supports", "Risks"], selection: $side) }
                    reasons(rows(factors, both: both))
                }
                if !risks.isEmpty {
                    if both {
                        if side == "Risks" { warnings(risks) }
                    } else if factors.isEmpty {
                        warnings(risks)
                    } else {
                        Divider()
                        DisclosureGroup("Risk notes (\(risks.count))") { warnings(risks) }
                    }
                }
                if let first = changes.first { watch(first, others: Array(changes.dropFirst())) }
            }
        }
    }

    private func reasons(_ items: [Datum]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(items.indices, id: \.self) { i in
                let item = items[i]
                let plus = item["side"].text == "buy"
                HStack(alignment: .firstTextBaseline, spacing: 9) {
                    Image(systemName: plus ? "plus.circle.fill" : "minus.circle.fill")
                        .foregroundStyle(plus ? Paint.green : Paint.amber)
                        .accessibilityLabel(plus ? "Supports" : "Risk")
                    Text(verbatim: ResearchCopy.guidance(item["text"].text))
                        .foregroundStyle(Paint.ink).fixedSize(horizontal: false, vertical: true)
                }.font(.subheadline).accessibilityElement(children: .combine)
            }
        }
    }

    private func warnings(_ items: [String]) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(items, id: \.self) { item in
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Image(systemName: "exclamationmark.triangle").font(.footnote)
                        .foregroundStyle(Paint.amber).accessibilityLabel("Risk")
                    Caption(item)
                }.accessibilityElement(children: .combine)
            }
        }
    }

    private func watch(_ first: String, others: [String]) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Label("What to watch", systemImage: "eye").font(.subheadline.weight(.medium))
                .foregroundStyle(Paint.violet)
            Caption(first)
            if !others.isEmpty {
                DisclosureGroup("More review conditions") {
                    ForEach(others, id: \.self) { condition in Caption(condition) }
                }
            }
        }.frame(maxWidth: .infinity, alignment: .leading).padding(11)
            .background(Paint.violet.opacity(0.07), in: RoundedRectangle(cornerRadius: 14))
    }
}

private struct ScoreSummary: View {
    @EnvironmentObject private var store: Store
    @State private var alternate: Datum?
    let study: CompanyStudy
    @State private var showingScore = false
    var body: some View {
        let style = store.preferences.style
        let base = study.model["decision"]
        let result = style != "Balanced" && alternate?["style"].string == style ? alternate ?? base : base
        let count = result["lenses"].list.count
        if count > 0 {
            Button { showingScore = true } label: {
                HStack(spacing: 12) {
                    if let score = result["overall"].numeric {
                        let ink = score >= 7 ? Paint.green : score < 4 ? Paint.amber : Paint.violet
                        ZStack {
                            Circle().fill(ink.opacity(0.06))
                            Circle().stroke(Paint.soft, lineWidth: 5)
                            Circle().trim(from: 0, to: CGFloat(min(1, max(0, score / 10))))
                                .stroke(AngularGradient(colors: [ink.opacity(0.62), ink, ink], center: .center), style: .init(lineWidth: 5, lineCap: .round))
                                .rotationEffect(.degrees(-90))
                            Text(number(score, digits: 1)).font(.headline.monospacedDigit()).lineLimit(1).minimumScaleFactor(0.6)
                        }.frame(width: 52, height: 52).accessibilityLabel(number(score, digits: 1) + " out of ten")
                    }
                    VStack(alignment: .leading, spacing: 4) {
                        Text(result["overall"].numeric == nil ? "Score coverage" : (result["style"].string ?? "Balanced") + " score").font(.headline.weight(.medium))
                        Caption(result["scoredLenses"].text + " of \(count) categories scored")
                    }.multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right").font(.caption.weight(.medium)).foregroundStyle(Paint.muted)
                }.padding(.vertical, 5).contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityIdentifier("atlas.score").accessibilityHint("Explore categories and scoring styles")
            .task(id: style) {
                guard style != "Balanced", alternate?["style"].string != style else { return }
                let next = try? await study.result(.score(style))
                if !Task.isCancelled { alternate = next }
            }
            .sheet(isPresented: $showingScore) {
                NavigationStack {
                    ContentPage { ScoreBoard(study: study) }
                        .navigationTitle(study.symbol + " scores").navigationBarTitleDisplayMode(.inline)
                        .toolbar { CloseButton() }
                }
            }
        }
    }
}

private enum AtlasTopic: String, CaseIterable {
    case business = "Business & growth", balance = "Balance sheet", valuation = "Valuation"
    case timing = "Price & volume", ownership = "Ownership"
    static func of(_ item: Datum) -> Self {
        switch item["key"].text {
        case "cash", "debt", "netDebt", "currentRatio", "interestCoverage": return .balance
        case "institutions", "insiders": return .ownership
        case "ForwardPE", "TrailingPE", "EnterpriseValueRevenue", "PriceBookMRQ": return .valuation
        case "rsi", "ma50", "ma200", "atr", "relativeVolume", "momentum": return .timing
        default: return .business
        }
    }
}

private struct AtlasMeasureGrid: View {
    let study: CompanyStudy
    let items: [Datum]
    var title: String? = nil

    var body: some View {
        let source = AtlasMeasureSource(study: study)
        MeasureGrid(metrics: items.map(source.measure), title: title)
    }
}

private struct AtlasMeasureSource {
    let study: CompanyStudy

    private func context(_ item: Datum) -> String? {
        let date = item["period"].string
        switch AtlasTopic.of(item) {
        case .ownership:
            // A feed update is not the date of the owners' underlying filings.
            let evidence = study.source["evidence"]
            if let updated = evidence["updatedAt"].string, let day = parseStamp(updated),
               let retrieved = parseStamp(study.source["retrievedAt"].string), day <= retrieved {
                return "Dataset updated " + stampText(String(updated.prefix(10)))
            }
            return "Reported holdings"
        case .valuation:
            return date.map { "Dataset updated " + StudyDate.observation($0) } ?? "Market multiples"
        case .timing:
            if let last = study.model["advanced"]["asOf"].string { return "Through " + StudyDate.session(last) }
            return "Completed sessions"
        case .business, .balance:
            let parts = [item["periodBasis"].string, date.map { StudyDate.session($0) }, item["basis"].string, item["currency"].string]
            let text = parts.compactMap { $0 }.filter { $0 != "Provider" }.joined(separator: " · ")
            return text.isEmpty ? nil : text
        }
    }

    // Only show a trend when it ends at this exact reading. A derived growth
    // rate has no implied series, and an annual value can't borrow TTM points.
    private func trend(_ item: Datum) -> [StudyPoint] {
        let key = item["key"].text
        guard ["revenue", "fcf", "netIncome", "operatingCashFlow"].contains(key),
              let end = item["period"].string, let basis = item["basis"].string,
              let currency = item["currency"].string,
              let scope = ["Annual": "annual", "TTM": "ttm"][item["periodBasis"].text] else { return [] }
        let periods = study.model[scope].list.filter {
            $0["currency"].string == currency && $0["basis"].string == basis && $0["end"].text <= end
        }.sorted { $0["end"].text < $1["end"].text }.suffix(6)
        let points = periods.compactMap { row -> StudyPoint? in
            guard let date = row["end"].string, parseStamp(date) != nil, let n = row[key].numeric else { return nil }
            return StudyPoint(date: date, value: n, currency: currency, basis: basis)
        }
        guard points.count > 1, points.count == periods.count, Set(points.map(\.date)).count == points.count,
              points.last?.date == end, points.last?.value == item["value"].numeric else { return [] }
        return points
    }

    func measure(_ item: Datum) -> Measure {
        let addresses = (item["sourceUrls"].list + [item["sourceUrl"]]).compactMap(\.string)
        let links = Set(addresses.filter { PublisherLink($0) != nil }).sorted()
        return Measure(label: item["label"].text, unit: item["unit"].text,
                       currency: item["currency"].string ?? study.currency,
                       help: item["help"].text, series: trend(item), snapshot: item["value"].numeric,
                       context: context(item), sources: links, signed: ["revenueGrowth", "momentum"].contains(item["key"].text))
    }
}

struct FinancialDesk: View {
    let study: CompanyStudy
    let full: Bool
    @State private var frequency = "Annual"
    private var scope: String { frequency == "Trailing" ? "ttm" : frequency.lowercased() }
    var body: some View {
        if full {
            AurynTabs(items: ["Annual", "Quarterly", "Trailing"], selection: $frequency)
            FilingBridge(study: study, scope: scope).id(scope)
            FinancialHistory(study: study, scope: scope, frequency: frequency).id(study.created)
            EvidenceReceipt(study: study).id(study.symbol + study.source["retrievedAt"].text)
        }
        let facts = study.model["history"]
        let start = facts["start"].string
        let end = facts["end"].string
        let hasHistory = start != nil && end != nil
        if hasHistory || hasCompany {
            Surface(inset: 12, gap: 4) {
                if let start, let end {
                    if full {
                        DisclosureGroup {
                            overview(facts, start: start, end: end)
                        } label: {
                            Label("Business history", systemImage: "chart.bar")
                        }
                    } else {
                        Text("Business history").font(.headline.weight(.medium))
                        overview(facts, start: start, end: end)
                    }
                    if hasCompany { Divider() }
                }
                if hasCompany { company }
            }
        }
        if !full && !hasHistory {
            Caption("No annual business history is available for this listing.")
        }
    }

    private var hasCompany: Bool {
        let details = study.source["company"]
        let profile = study.source["evidence"]["profile"]
        return ["sector", "industry", "description"].contains { key in
            companyText(details, profile, key) != nil
        } || companySite(details, profile) != nil
    }

    private func companyText(_ details: Datum, _ profile: Datum, _ key: String) -> String? {
        for candidate in [details[key], profile[key]] {
            if let value = candidate.string?.trimmingCharacters(in: .whitespacesAndNewlines),
               !value.isEmpty, ResearchCopy.hasContent(candidate) { return value }
        }
        return nil
    }

    private func companySite(_ details: Datum, _ profile: Datum) -> PublisherLink? {
        PublisherLink(details["website"].string) ?? PublisherLink(profile["website"].string)
    }

    private func overview(_ facts: Datum, start: String, end: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            let range = start == end ? StudyDate.session(end) : StudyDate.session(start) + " – " + StudyDate.session(end)
            let currency = facts["currency"].string ?? study.currency
            Caption(range + " · " + currency)
            if let growth = facts["revenueCagr"].numeric { ValueLine("Annualized revenue growth", pct(growth)) }
            if let years = facts["profitYears"].numeric, let count = facts["profitObservations"].numeric, count > 0 {
                ValueLine("Profitable years", number(years) + " of " + number(count))
            }
            if let years = facts["cashYears"].numeric, let count = facts["cashObservations"].numeric, count > 0 {
                ValueLine("Years with positive free cash flow", number(years) + " of " + number(count))
            }
            if let change = facts["shareChange"].numeric { ValueLine("Change in share count", pct(change)) }
            annualTable(facts["rows"].list, currency: currency)
        }
    }

    @ViewBuilder private func annualTable(_ rows: [Datum], currency: String) -> some View {
        // Group the comparable series in pairs so the period remains visible
        // beside each value, including when Dynamic Type stacks the columns.
        let cash = [("revenue", "Revenue", "money"), ("fcf", "Free cash flow", "money")]
        let context = [("margin", "Op. margin", "%"), ("shares", "Shares", "")]
        let primary = cash.filter { field in rows.contains { $0[field.0].numeric != nil } }
        let other = context.filter { field in rows.contains { $0[field.0].numeric != nil } }
        if !primary.isEmpty { annualSeries(rows, fields: primary, currency: currency) }
        if !other.isEmpty {
            if primary.isEmpty { annualSeries(rows, fields: other, currency: currency) }
            else {
                DisclosureGroup(other.map { $0.1 }.joined(separator: " · ")) {
                    annualSeries(rows, fields: other, currency: currency)
                }.font(.subheadline)
            }
        }
    }

    private func annualSeries(_ rows: [Datum], fields: [(String,String,String)], currency: String) -> some View {
        let values: [[String]] = rows.reversed().compactMap { row in
            guard fields.contains(where: { row[$0.0].numeric != nil }) else { return nil }
            let cells = fields.map { field in figure(row[field.0].numeric, field.2, currency) }
            return [StudyDate.session(row["end"].string)] + cells
        }
        return MetricTable(headers: ["Period end"] + fields.map { $0.1 }, rows: values)
    }

    @ViewBuilder private var company: some View {
        let company = study.source["company"]
        let profile = study.source["evidence"]["profile"]
        let description = companyText(company, profile, "description")
        let sector = companyText(company, profile, "sector")
        let industry = companyText(company, profile, "industry")
        let site = companySite(company, profile)
        DisclosureGroup {
            VStack(alignment: .leading, spacing: 8) {
                if let sector { ValueLine("Sector", sector) }
                if let industry, industry != sector { ValueLine("Industry", industry) }
                if let description {
                    Text(verbatim: ResearchCopy.prose(description)).font(.subheadline)
                        .fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
                }
                if let site {
                    SourceButton(destination: site.url) {
                        Label(site.publisher, systemImage: "arrow.up.right.square").font(.subheadline)
                    }
                }
            }
        } label: {
            Label("About the company", systemImage: "building.2")
        }
    }
}

// Period parsing and citation validation scale with the whole filing history.
// Repeat those only for a new scope or a replacement study, never a keystroke.
private struct FinancialEntry: Sendable {
    let key: String
    let group: String
    let item: Measure

    static func load(_ study: CompanyStudy, scope: String) -> [Self] {
        let periods = study.model[scope].list.sorted { $0["end"].text < $1["end"].text }
        let priority = ["revenue", "margin", "netIncome", "eps", "fcf", "fcfMargin", "grossMargin", "netDebt"]
        let catalog = study.model["catalog"].list.sorted {
            (priority.firstIndex(of: $0["key"].text) ?? priority.count) < (priority.firstIndex(of: $1["key"].text) ?? priority.count)
        }
        var keys = Set<String>()
        let sourceLinks = periods.map { period -> [String] in
            let urls = (period["sourceUrls"].list + [period["sourceUrl"]]).compactMap { $0.string }
            return urls.filter { PublisherLink($0) != nil }
        }
        return catalog.compactMap { metric -> FinancialEntry? in
            let key = metric["key"].text, label = metric["label"].text
            guard !keys.contains(key), key != "—", label != "—" else { return nil }
            var sources = Set<String>()
            let points = periods.indices.compactMap { index -> StudyPoint? in
                let period = periods[index]
                guard let n = period[key].numeric, let date = period["end"].string else { return nil }
                sources.formUnion(sourceLinks[index])
                return StudyPoint(date: date, value: n, currency: period["currency"].string, basis: period["basis"].string)
            }
            guard !points.isEmpty else { return nil }
            keys.insert(key)
            let latest = points.last
            let note = latest.map { point in
                [StudyDate.session(point.date), point.basis, point.currency].compactMap { $0 }.filter { $0 != "Provider" }.joined(separator: " · ")
            }
            let item = Measure(label: label, unit: metric["unit"].text, currency: latest?.currency ?? study.currency,
                               help: metric["help"].text, series: points, context: note, sources: sources.sorted())
            return FinancialEntry(key: key, group: metric["group"].text, item: item)
        }
    }
}

private struct FinancialHistory: View {
    let study: CompanyStudy
    let scope: String
    let frequency: String
    @State private var prepared: [String: [FinancialEntry]] = [:]
    @State private var filter = "All"
    @State private var term = ""
    @Environment(\.dynamicTypeSize) private var type

    private func prepare(_ requested: String) async {
        guard !Task.isCancelled, prepared[requested] == nil else { return }
        let report = study
        let entries = await Task.detached(priority: .userInitiated) {
            FinancialEntry.load(report, scope: requested)
        }.value
        guard !Task.isCancelled else { return }
        prepared[requested] = entries
    }

    private var groups: [String] {
        let available = Set((prepared[scope] ?? []).map { $0.group })
        return ["All"] + ["Essentials", "Profitability", "Cash flow", "Balance sheet"].filter { available.contains($0) }
    }

    private func filtered(_ entries: [FinancialEntry], active: String) -> [Measure] {
        let search = term.trimmingCharacters(in: .whitespacesAndNewlines)
        return entries.compactMap { entry in
            guard active == "All" || active == entry.group else { return nil }
            guard search.isEmpty || entry.item.label.localizedCaseInsensitiveContains(search)
                    || entry.key.localizedCaseInsensitiveContains(search) else { return nil }
            return entry.item
        }
    }

    var body: some View {
        let options = groups
        let active = options.contains(filter) ? filter : "All"
        let stacked = type > .xLarge
        let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2)) : AnyLayout(HStackLayout())
        SectionTitle("Financial history")
        layout {
            SearchField(term: $term, prompt: "Find a measure")
            if options.count > 1 {
                Menu {
                    ForEach(options, id: \.self) { group in
                        Button { filter = group } label: {
                            if group == active { Label(group, systemImage: "checkmark") }
                            else { Text(group) }
                        }
                    }
                } label: {
                    Label(active, systemImage: "line.3.horizontal.decrease.circle")
                        .font(.subheadline).multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true).frame(minHeight: 44)
                }.accessibilityLabel("Statement").accessibilityValue(active)
            }
        }
        VStack(alignment: .leading, spacing: 0) {
            if let entries = prepared[scope] {
                let matches = filtered(entries, active: active)
                if entries.isEmpty {
                    Caption("No financial statements are available for this period.")
                } else if matches.isEmpty {
                    Caption("No measures match your search and filter.")
                } else {
                    MeasureGrid(metrics: matches, title: scope == "ttm" ? "Trailing 12 months" : frequency).id(scope)
                }
            } else {
                WaitingLine("Preparing financial history").frame(maxWidth: .infinity, minHeight: 88)
            }
        }.task(id: scope) {
            await prepare(scope)
            if !Task.isCancelled && !groups.contains(filter) { filter = "All" }
        }
    }
}

// Only the active family is formatted. Raw values remain in their original
// units and the same dated series powers each history detail.
private struct SignalStudio: View {
    let study: CompanyStudy
    let expanded: Bool
    @State private var group = "Trend"
    @State private var showingHelp = false
    @Environment(\.dynamicTypeSize) private var type

    private struct Reading: Identifiable {
        let key: String
        let title: String
        let value: Double
        let unit: String
        var id: String { key }
    }
    private struct Cluster {
        let title: String
        let icon: String
        let readings: [Reading]
        init(_ title: String, _ icon: String, _ fields: [Reading?]) {
            self.title = title
            self.icon = icon
            self.readings = fields.compactMap { $0 }
        }
    }

    private func read(_ section: String, _ key: String, _ title: String, _ unit: String = "") -> Reading? {
        guard let value = study.model[section][key].numeric else { return nil }
        return Reading(key: key, title: title, value: value, unit: unit)
    }

    private var trend: [Cluster] {
        let basics = Cluster("Price movement", "waveform.path.ecg", [
            read("technical", "cci", "Commodity channel · 20 sessions"),
            read("technical", "williamsR", "Williams %R · 14 sessions"),
            read("technical", "efficiency", "Efficiency · 10 sessions"),
            expanded ? read("professional", "z20", "Z-score · 20 sessions") : nil,
            expanded ? nil : read("technical", "mfi", "Money flow index · 14 sessions")
        ])
        guard expanded else { return [basics] }
        return [
            Cluster("Trend direction", "arrow.up.right.and.arrow.down.left", [
                read("expanded", "adx", "Strength (ADX)"),
                read("expanded", "plusDI", "Positive direction (+DI)"),
                read("expanded", "minusDI", "Negative direction (−DI)")
            ]),
            Cluster("Share of rising sessions", "chart.bar", [
                read("professional", "upPct20", "Last 20 sessions", "%"),
                read("professional", "upPct60", "Last 60 sessions", "%")
            ]),
            basics,
            Cluster("Stochastic oscillator", "waveform", [
                read("expanded", "stochasticK", "%K · 14 sessions"),
                read("expanded", "stochasticD", "%D · 3-session average")
            ])
        ]
    }

    private var risk: [Cluster] {
        [
            Cluster("From the closing peak", "chart.line.downtrend.xyaxis", [
                read("professional", "currentDrawdown", "Current drawdown", "%"),
                read("professional", "drawdownSessions", "Sessions since peak")
            ]),
            Cluster("Daily returns", "arrow.up.arrow.down", [
                read("professional", "worstDay", "Worst session", "%"),
                read("professional", "bestDay", "Best session", "%"),
                read("professional", "skew", "Skewness"),
                read("professional", "kurtosis", "Excess kurtosis")
            ]),
            Cluster("Opening gaps", "arrow.left.and.right", [
                read("professional", "gapFrequency", "Larger than 3%", "%"),
                read("professional", "gapFill", "Filled the same day", "%")
            ])
        ]
    }

    private var flow: [Cluster] {
        [
            Cluster("Volume and turnover", "chart.bar", [
                read("advanced", "relativeVolume", "Volume vs. prior 20 sessions", "ratio"),
                read("advanced", "averageDollarVolume", "Prior 20-session average turnover", "money"),
                read("expanded", "obv", "On-balance volume")
            ]),
            Cluster("Money flow", "waveform.path.ecg", [
                read("technical", "mfi", "Money flow index · 14 sessions"),
                read("professional", "cmf", "Chaikin flow · 20 sessions", "%"),
                read("advanced", "vwap", "Anchored VWAP", "money")
            ])
        ]
    }

    private var family: String { expanded ? group : "Trend" }
    private var sections: [Cluster] {
        let items = family == "Flow" ? flow : (family == "Risk" ? risk : trend)
        return items.filter { !$0.readings.isEmpty }
    }

    private var lossRows: [[String]] {
        guard family == "Risk" else { return [] }
        let stats = study.model["professional"]
        return ["95", "99"].compactMap { level -> [String]? in
            let threshold = stats["var" + level].numeric
            let average = stats["es" + level].numeric
            guard threshold != nil || average != nil else { return nil }
            return [level + "%", figure(threshold, "%"), figure(average, "%")]
        }
    }

    var body: some View {
        let blocks = sections
        let losses = lossRows
        Surface(gap: 8) {
            header
            if expanded {
                AurynTabs(items: ["Trend", "Risk", "Flow"], selection: $group)
            }
            if blocks.isEmpty && losses.isEmpty {
                Caption("This view needs more market history.")
            }
            if !losses.isEmpty { lossTable(losses) }
            ForEach(blocks.indices, id: \.self) { index in
                cluster(blocks[index]).padding(.top, index > 0 || !losses.isEmpty ? 6 : 0)
            }
        }
    }

    private var header: some View {
        let layout = type > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
                                    : AnyLayout(HStackLayout(alignment: .firstTextBaseline))
        return layout {
            HStack(spacing: 0) {
                Text("Indicators").font(.subheadline.weight(.medium)).foregroundStyle(Paint.ink)
                    .accessibilityAddTraits(.isHeader)
                Button { showingHelp = true } label: {
                    Image(systemName: "info.circle").foregroundStyle(Paint.violet)
                        .frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .accessibilityLabel("About " + family.lowercased() + " indicators")
                .popover(isPresented: $showingHelp) {
                    if type.isAccessibilitySize {
                        NavigationStack {
                            ScrollView {
                                Text(verbatim: explanation).font(.body).padding()
                            }.navigationTitle(family).navigationBarTitleDisplayMode(.inline)
                                .toolbar { CloseButton() }
                        }.presentationCompactAdaptation(.sheet)
                    } else {
                        Text(verbatim: explanation).font(.subheadline).lineSpacing(3)
                            .fixedSize(horizontal: false, vertical: true)
                            .frame(maxWidth: 280, alignment: .leading).padding()
                            .presentationCompactAdaptation(.popover)
                    }
                }
            }.frame(maxWidth: .infinity, alignment: .leading)
            if let day = study.model["technical"]["asOf"].string { Caption(StudyDate.session(day)) }
        }
    }

    private var explanation: String {
        switch family {
        case "Risk":
            return "Value at risk (VaR) marks a historical loss threshold. At 95% confidence, tail loss averages losses in the worst 5% of sessions."
        case "Flow":
            return "Relative volume compares the latest session with the prior 20. Anchored VWAP averages prices from the date shown, weighting each price by trading volume."
        default:
            return expanded
                ? "ADX measures trend strength. Compare the two directional indexes to see which direction led. Rising sessions count days that closed higher."
                : "The commodity channel index compares price with its recent average. Williams %R locates the close within its recent trading range."
        }
    }

    private func heading(_ title: String, _ icon: String) -> some View {
        HStack(spacing: 7) {
            Image(systemName: icon).foregroundStyle(Paint.violet).accessibilityHidden(true)
            Text(verbatim: title).foregroundStyle(Paint.ink)
        }.font(.footnote.weight(.medium)).accessibilityAddTraits(.isHeader)
    }

    private func lossTable(_ rows: [[String]]) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            heading("Historical daily loss", "chart.bar.xaxis")
            if let count = study.model["professional"]["count"].numeric, count > 1 {
                Caption(number(count - 1) + " daily returns")
            }
            MetricTable(headers: ["Confidence", "VaR", "Tail loss"], rows: rows)
        }
    }

    private func cluster(_ block: Cluster) -> some View {
        let rows = block.readings.map { item in
            [item.title, figure(item.value, item.unit, study.currency)]
        }
        return VStack(alignment: .leading, spacing: 3) {
            heading(block.title, block.icon)
            MetricTable(headers: ["Measure", "Value"], rows: rows)
            if block.readings.contains(where: { $0.key == "vwap" }),
               let start = study.model["advanced"]["anchorDate"].string {
                Caption("VWAP since " + StudyDate.session(start))
            }
        }
    }
}

struct IndicatorDesk: View {
    @State private var historyOpen = false
    let overview: Bool
    let study: CompanyStudy
    let advanced: Bool
    private var measures: [Measure] {
        study.model["indicators"].list.compactMap { d in
            let points = d["points"].list.compactMap { point -> StudyPoint? in
                guard let n = point["value"].numeric, let date = point["date"].string else { return nil }
                return StudyPoint(date: date, value: n)
            }
            guard !points.isEmpty, let name = d["label"].string else { return nil }
            return Measure(label: name, unit: d["unit"].text, currency: study.currency, help: d["note"].text,
                           series: points)
        }
    }

    var body: some View {
        if overview {
            TechnicalLevels(study: study, advanced: advanced)
            TrendLog(study: study)
            let levels = channels
            if !levels.isEmpty {
                DisclosureGroup("Price channels and momentum") {
                    MetricTable(headers: ["Indicator", "Value"], rows: levels)
                }
            }
        } else {
            SignalStudio(study: study, expanded: advanced)
            // Signal changes should never decode a full history behind a
            // closed disclosure. Inspect only the indicator descriptors here.
            if study.model["indicators"].list.contains(where: {
                $0["label"].string != nil && ($0["points"].raw as? [Any])?.isEmpty == false
            }) {
                DisclosureGroup("Indicator history", isExpanded: $historyOpen) {
                    if historyOpen {
                        let series = measures
                        if series.isEmpty { Caption("No dated readings are available.") }
                        else { MeasureGrid(metrics: series) }
                    }
                }.font(.subheadline.weight(.medium))
            }
            if advanced {
                let details = additional
                if !details.isEmpty {
                    DisclosureGroup("Additional indicators") {
                        MetricTable(headers: ["Indicator", "Value"], rows: details)
                    }
                }
            }
        }
    }

    private var channels: [[String]] {
        let price = study.model["price"]
        let technical = study.model["technical"]
        let fields: [(String, Datum)] = [
            ("MACD", price["macd"]), ("Signal line", price["signal"]), ("MACD histogram", price["histogram"]),
            ("Lower band", price["bands"]["low"]), ("Middle band", price["bands"]["mid"]),
            ("Upper band", price["bands"]["high"]), ("20-session channel low", technical["donchian20"]["low"]),
            ("20-session channel high", technical["donchian20"]["high"]),
            ("55-session channel low", technical["donchian55"]["low"]),
            ("55-session channel high", technical["donchian55"]["high"])
        ]
        return fields.compactMap { label, field in
            guard let amount = field.numeric else { return nil }
            return [label, figure(amount, "money", study.currency)]
        }
    }

    private var additional: [[String]] {
        let stats = study.model["professional"]
        let range = study.model["advanced"]
        let directional = study.model["expanded"]
        let fields: [(String, Datum, String)] = [
            ("Average true range · simple", range["atr"], "money"),
            ("Average true range · Wilder", directional["atr"], "money"),
            ("Band position", stats["percentB"], "%"),
            ("20-session average · 5-session change", stats["slope20"], "%"),
            ("Largest opening gap", range["largestGap"], "%"),
            ("Gaps larger than 3% · count", stats["gapFrequency"].numeric == nil ? .empty : stats["gapSample"], ""),
            ("Worst 5-session return", stats["worst5"], "%"),
            ("Annualized Parkinson volatility", stats["parkinson"], "%"),
            ("20-session on-balance volume", stats["obv20"], ""),
            ("Up/down volume · 20 sessions", stats["upDownVolume"], "ratio"),
            ("63-session return vs. benchmark", directional["relativeReturn"], "pp")
        ]
        return fields.compactMap { label, field, unit in
            guard let amount = field.numeric else { return nil }
            if unit == "pp" { return [label, number(amount) + " pp"] }
            return [label, figure(amount, unit, study.currency)]
        }
    }
}

private struct PaceMonths: View {
    let rows: [Datum]
    @Binding var chosen: String
    @Binding var zone: Int
    var body: some View {
        let active = rows.firstIndex { $0["month"].text == chosen } ?? max(0, rows.count - 1)
        ScrollViewReader { reader in
            ScrollView(.horizontal) {
                LazyHStack(spacing: 4) {
                    ForEach(rows.indices, id: \.self) { i in
                        month(rows[i], active: i == active).id(i)
                    }
                }.scrollTargetLayout()
            }
            .scrollIndicators(.hidden).scrollTargetBehavior(.viewAligned)
            .onChange(of: active, initial: true) { _, index in reader.scrollTo(index, anchor: .center) }
            .sensoryFeedback(.selection, trigger: chosen)
        }
    }
    private func month(_ row: Datum, active: Bool) -> some View {
        let reading = MonthlyZone.history(row)
        let level = reading?.level
        let label = level.map { "P" + String($0) } ?? "—"
        let ink = level.map { zoneInk(String($0)) } ?? Paint.muted
        let forming = reading?.forming == true
        return Button {
            chosen = row["month"].text
            if let level { zone = level }
        } label: {
            VStack(spacing: 5) {
                RoundedRectangle(cornerRadius: 3).fill(ink)
                    .frame(width: 9, height: level.map { CGFloat(6 + 4 * $0) } ?? 2)
                    .frame(height: 22, alignment: .bottom).accessibilityHidden(true)
                HStack(spacing: 3) {
                    Text(label)
                    if forming { Image(systemName: "clock").font(.caption2) }
                }.font(.subheadline.weight(.medium)).foregroundStyle(ink)
                    .accessibilityLabel(level == nil ? "Unavailable" : label + (forming ? ", forming" : ", completed"))
                if let day = parseStamp(row["month"].text + "-15") {
                    Text(day, format: .dateTime.month(.abbreviated).year()).font(.caption.monospacedDigit())
                } else { Text(row["month"].text).font(.caption) }
            }.fixedSize().padding(8).frame(minWidth: 60)
                .background(active ? ink.opacity(0.13) : Color.clear, in: RoundedRectangle(cornerRadius: 11))
                .contentShape(Rectangle()).accessibilityElement(children: .combine)
        }.buttonStyle(.plain).accessibilityAddTraits(active ? .isSelected : [])
            .accessibilityIdentifier("pace.month." + row["month"].text)
    }
}

struct PaceDesk: View {
    let study: CompanyStudy
    var body: some View {
        let all = study.model["pace"]["rows"].list
        if !all.isEmpty {
            PaceTimeline(study: study, all: all).id("timeline-\(study.created.timeIntervalSinceReferenceDate)")
        }
        let items = availableMeasures(study.atlas["metrics"].list)
        let business = items.filter { ["revenueGrowth", "operatingMargin", "fcfMargin", "cashConversion"].contains($0["key"].text) }
        let timing = items.filter { ["ma50", "ma200", "rsi", "momentum"].contains($0["key"].text) }
        if !business.isEmpty { AtlasMeasureGrid(study: study, items: business, title: "Business & growth") }
        if !timing.isEmpty { AtlasMeasureGrid(study: study, items: timing, title: "Price & momentum") }
        PaceEvidence(study: study)
        if !all.isEmpty {
            PaceSimulation(study: study).id("simulation-\(study.created.timeIntervalSinceReferenceDate)")
        }
    }
}

// Chart scrubbing and cost edits should update only the active panel.
private struct PaceTimeline: View {
    let study: CompanyStudy
    let all: [Datum]
    @State private var chosen = ""
    @State private var zone: Int
    @State private var months = 12

    init(study: CompanyStudy, all: [Datum]) {
        self.study = study
        self.all = all
        _zone = State(initialValue: Self.initialZone(all.last))
    }

    private static func initialZone(_ row: Datum?) -> Int {
        guard let row else { return 1 }
        return MonthlyZone.history(row)?.level ?? 1
    }

    var body: some View {
        history(all)
        outcomes(all)
    }

    @ViewBuilder private func history(_ all: [Datum]) -> some View {
        let rows = months == 0 ? all : Array(all.suffix(months))
        HStack {
            Text("Pace history").font(.headline.weight(.medium))
            Spacer(minLength: 4)
            if all.count > 12 {
                Picker("History", selection: $months) {
                    Text("12 months").tag(12)
                    if all.count >= 36 { Text("36 months").tag(36) }
                    if all.count != 36 { Text("All dates").tag(0) }
                }
            }
        }
        PacePath(rows: rows, study: study, month: $chosen, zone: $zone)
            .onChange(of: months) { _, _ in
                chosen = ""
                zone = Self.initialZone(rows.last)
            }
        PaceMonths(rows: rows, chosen: $chosen, zone: $zone).id(months)
    }

    @ViewBuilder private func outcomes(_ all: [Datum]) -> some View {
        let pace = study.model["pace"]
        SectionTitle("After entering a zone")
        Picker("Zone", selection: $zone) {
            ForEach(0..<5, id: \.self) { n in Text("P\(n)").tag(n) }
        }.aurynChoice(minimum: 242)
        let current = chosen.isEmpty ? all.last : (all.first { $0["month"].text == chosen } ?? all.last)
        let summary = pace["zones"].list.first { $0["zone"].numeric == Double(zone) }
        if let summary { PaceOutcomes(summary: summary, zone: zone) }
        if let current, let count = current["observations"].numeric, count > 0 {
            DisclosureGroup("Observations for " + current["month"].text) {
                ValueLine("Trading sessions", number(count))
                if let day = current["date"].string { ValueLine("Through", StudyDate.session(day)) }
                if let strongest = current["strongest"].numeric { ValueLine("Highest zone reached", "P" + number(strongest)) }
                if let touch = current["touched"].numeric { ValueLine("Intraday touch", "P" + number(touch)) }
            }
        }
    }
}

private struct PaceSimulation: View {
    let study: CompanyStudy
    @State private var expanded = false
    @State private var backtest: Datum?
    @State private var issue: String?
    @State private var pending = false
    @State private var fees = 10.0
    @State private var policy = "current-v7"

    var body: some View {
        Surface(inset: 12, gap: 4) {
            DisclosureGroup(isExpanded: $expanded) {
                if expanded {
                    VStack(alignment: .leading, spacing: 10) { simulation }
                }
            } label: {
                Label("Monthly purchase simulation", systemImage: "calendar")
                    .font(.subheadline.weight(.medium)).foregroundStyle(Paint.ink).frame(minHeight: 44)
            }
        }
    }

    @ViewBuilder private var simulation: some View {
        Caption("Compare a fixed $100 per month with the selected model. Past results exclude taxes.")
        Picker("Model", selection: $policy) {
            Text("Pace v7").tag("current-v7")
            Text("Pace v6").tag("current-v6")
            Text("Legacy").tag("legacy")
        }.aurynChoice(minimum: 227)
        .disabled(pending).onChange(of: policy) { _,_ in backtest = nil; issue = nil }
        Stepper("Trading cost · \(Int(fees)) bps", value: $fees, in: 0...200)
            .disabled(pending).onChange(of: fees) { _,_ in backtest = nil; issue = nil }
        Button(pending ? "Calculating…" : "Run comparison") {
            guard !pending else { return }
            pending = true
            Task {
                defer { pending = false }
                issue = nil
                do {
                    backtest = try await Calculations.shared.call(Datum(["mode":"backtest", "r": study.source.raw, "fee": fees, "policy":policy]))
                } catch { issue = "This history cannot support the selected model." }
            }
        }.buttonStyle(SolidAction())
        .disabled(pending)
        if let issue { Caption(issue) }
        if let backtest { SimulationResult(result: backtest) }
    }
}
