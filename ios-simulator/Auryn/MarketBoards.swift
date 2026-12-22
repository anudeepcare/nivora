import SwiftUI

// Place short facts opposite their subject. If either would wrap in a
// narrow column, give them independent full-width lines instead.
struct MarketLine<Subject: View, Detail: View>: View {
    @ViewBuilder let subject: () -> Subject
    @ViewBuilder let detail: () -> Detail

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                subject().fixedSize()
                Spacer(minLength: 0)
                detail().fixedSize()
            }
            VStack(alignment: .leading, spacing: 3) {
                subject()
                detail()
            }.fixedSize(horizontal: false, vertical: true)
        }.multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
    }
}

// Keep the same 44-point slot while refreshing so controls and rows never
// jump as asynchronous loads begin and finish.
struct BoardRefresh: View {
    let busy: Bool
    let name: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Group {
                if busy { ActivityMark(immediate: true) }
                else {
                    Image(systemName: "arrow.clockwise")
                        .font(.subheadline.weight(.medium)).foregroundStyle(Paint.violet)
                }
            }.frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain).disabled(busy)
        .accessibilityLabel((busy ? "Updating " : "Refresh ") + name)
    }
}

struct EarningsBoard: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dynamicTypeSize) private var size
    @State private var busy = false
    @State private var issue = ""
    struct Receipt {
        let generation: UUID
        let received: Date?
        let report: Datum
        let cachedAt = Date()
    }
    // A new subtab resets its filter and scroll state, not already paid-for
    // reports. Never use the previous account or workspace snapshot.
    @Binding var results: [String: Receipt]
    private var current: Datum? {
        guard let entry = results[mode], entry.generation == store.generation,
              entry.received == store.snapshot?.received else { return nil }
        return entry.report
    }
    @State private var filter = ""
    @State private var recentLimit = 20
    @State private var nextLimit = 20
    @State private var requestToken: UUID?
    let mode: String
    private func rate(_ value: Datum) -> String {
        guard let value = value.numeric else { return "—" }
        return number(100 * value, digits: 1) + "%"
    }
    private var measures: AnyLayout {
        size > .large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
                       : AnyLayout(HStackLayout(alignment: .top, spacing: 10))
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if !issue.isEmpty { Caption(issue) }
            if let report = current {
                let stats = report["statistics"]
                if !stats.missing {
                    AuroraPanel {
                        if let start = stats["start"].string { Text("Week of " + stampText(start)).font(.headline.weight(.medium)) }
                        measures {
                            Readout(name: "Reports", value: stats["events"].text)
                            Readout(name: "Beat rate", value: rate(stats["beatRate"]))
                            Readout(name: "Coverage", value: rate(stats["coverage"]))
                        }
                        if stats["beatsFellRate"].numeric != nil {
                            ValueLine("Beats with a price decline", rate(stats["beatsFellRate"]))
                        }
                        if let reason = stats["reason"].string, !reason.isEmpty { Caption(reason) }
                    }
                    let shown = Set(["start", "events", "beatRate", "coverage", "beatsFellRate", "reason"])
                    let more = (stats.raw as? [String: Any] ?? [:]).filter { !shown.contains($0.key) }
                    if !more.isEmpty { Branch(title: "Counts and coverage", value: Datum(more)) }
                } else {
                    let recent = report["rows"].list
                    let next = report["upcoming"].list
                    if report["preview"].raw as? Bool == true { Caption("Limited preview") }
                    if let start = report["windowStart"].string, let end = report["windowEnd"].string {
                        Caption(stampText(start) + " – " + stampText(end))
                    }
                    if recent.isEmpty && next.isEmpty { Caption("No reports in this window.") }
                    else {
                        if recent.count + next.count > 6 || !filter.isEmpty {
                            SearchField(term: $filter, prompt: "Filter by ticker")
                        }
                        let reported = matching(recent)
                        let upcoming = matching(next)
                        if reported.isEmpty && upcoming.isEmpty { Caption("No matching companies.") }
                        if !reported.isEmpty { reports(reported, upcoming: false) }
                        if !upcoming.isEmpty { reports(upcoming, upcoming: true) }
                    }
                    if (report["omitted"].numeric ?? 0) > 0 { Caption(report["omitted"].text + " entries outside coverage.") }
                }
                HStack(spacing: 8) {
                    let received = report["retrievedAt"].string
                    let stamp = received.flatMap { $0.isEmpty ? nil : stampText($0) }
                    Caption(stamp.map { "Retrieved " + $0 + " · Selected coverage" } ?? "Selected coverage")
                        .frame(maxWidth: .infinity, alignment: .leading)
                    BoardRefresh(busy: busy, name: "earnings") {
                        Task { await load(mode) }
                    }
                }
            } else if busy {
                WaitingLine("Loading earnings").frame(minHeight: 44)
            } else if store.snapshot?.automaticReports != true || !issue.isEmpty {
                Button(issue.isEmpty ? "Load earnings" : "Retry") {
                    Task { await load(mode) }
                }.buttonStyle(SolidAction())
            }
            if store.snapshot?.automaticReports != true { Caption("Each request can count toward your research allowance.") }
        }
        .onChange(of: filter) { _, _ in recentLimit = 20; nextLimit = 20 }
        .task(id: store.snapshot?.received) {
            guard store.snapshot?.automaticReports == true else { return }
            if current != nil, let receipt = results[mode],
               (0..<120).contains(Date().timeIntervalSince(receipt.cachedAt)) { return }
            await load(mode, automatic: true)
        }
        .onDisappear { requestToken = nil; busy = false }
    }

    private func matching(_ items: [Datum]) -> [Datum] {
        let term = filter.trimmingCharacters(in: .whitespacesAndNewlines)
        return term.isEmpty ? items : items.filter { $0["ticker"].text.localizedCaseInsensitiveContains(term) }
    }

    @ViewBuilder private func reports(_ shown: [Datum], upcoming: Bool) -> some View {
        let limit = upcoming ? nextLimit : recentLimit
        SectionTitle((upcoming ? "Coming up" : "Reported") + " · " + String(shown.count))
        LazyVStack(alignment: .leading, spacing: 0) {
            ForEach(shown.indices.prefix(limit), id: \.self) { i in
                let row = shown[i]
                let ticker = row["ticker"].text
                TickerButton(symbol: ticker) {
                    VStack(alignment: .leading, spacing: 6) {
                        MarketLine {
                            Text(verbatim: ticker).font(.body.weight(.medium)).foregroundStyle(Paint.ink)
                        } detail: {
                            HStack(spacing: 7) {
                                if let date = row["date"].string {
                                    Kicker(title: stampText(date), color: Paint.green).monospacedDigit()
                                }
                                Image(systemName: "chevron.right").foregroundStyle(Paint.muted)
                                    .font(.caption2.weight(.medium)).accessibilityHidden(true)
                            }
                        }
                        if let title = row["headline"].string, !title.isEmpty {
                            Text(verbatim: title).font(.subheadline).fixedSize(horizontal: false, vertical: true)
                        }
                        if upcoming {
                            let confirmed = row["confirmed"].raw as? Bool == true
                            let session = row["session"].string?.replacingOccurrences(of: "_", with: " ").trimmingCharacters(in: .whitespaces) ?? ""
                            Caption((session.isEmpty ? "" : session + " · ") + (confirmed ? "Confirmed" : "Subject to change"))
                        } else { outcome(row) }
                    }.multilineTextAlignment(.leading).padding(.vertical, 11)
                }
                Divider()
            }
            if shown.count > limit {
                Button("Show \(min(shown.count - limit, 20)) more") {
                    if upcoming { nextLimit += 20 } else { recentLimit += 20 }
                }.font(.subheadline.weight(.medium)).frame(maxWidth: .infinity, minHeight: 44)
            }
        }
    }

    @ViewBuilder private func outcome(_ row: Datum) -> some View {
        let eps = row["eps"].numeric
        let estimate = row["estimate"].numeric
        let surprise = estimate == 0 ? nil : row["surprisePct"].numeric
        if eps != nil || estimate != nil || surprise != nil {
            measures {
                if let eps { measure("EPS", figure(eps)) }
                if let estimate { measure("Estimate", figure(estimate)) }
                if let surprise { measure("Surprise", pct(surprise), tint: Paint.direction(surprise)) }
            }
        }
        let period = row["period"].string
        let move = row["movePct"].numeric.map { (row["reactionKind"].string ?? "Price move") + " " + pct($0) }
        let facts = [period, move].compactMap { $0 }.filter { !$0.isEmpty }
        if !facts.isEmpty { Caption(facts.joined(separator: " · ")) }
    }

    @ViewBuilder private func measure(_ title: String, _ value: String, tint: Color = Paint.ink) -> some View {
        if size > .large {
            ValueLine(title, value).foregroundStyle(tint)
        } else {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.caption).foregroundStyle(Paint.muted)
                ReadingValue(value: value).font(.subheadline.weight(.medium)).monospacedDigit().foregroundStyle(tint)
            }.frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
        }
    }

    private func load(_ selection: String, automatic: Bool = false) async {
        guard !Task.isCancelled else { return }
        let generation = store.generation
        let received = store.snapshot?.received
        let token = UUID()
        requestToken = token
        busy = true
        issue = ""
        defer { if requestToken == token { busy = false } }
        do {
            let reply = try await store.readReport("earnings-analysis",["view":selection],refresh: !automatic && current != nil)
            try Task.checkCancellation()
            guard reply["view"].string == selection else { throw RequestFailure(code: 422) }
            guard requestToken == token, generation == store.generation,
                  received == store.snapshot?.received else { return }
            results[selection] = Receipt(generation: generation, received: received, report: reply)
        } catch { if !Task.isCancelled && selection == mode && requestToken == token { issue = failureText(error) } }
    }
}

struct SectorBoard: View {
    @EnvironmentObject private var store: Store
    @State private var response = Datum.empty
    @State private var period = "1M"
    @State private var relative = false
    @State private var loading = false
    @State private var errorText = ""
    @State private var expanded = false
    @State private var loadToken: UUID?

    @Environment(\.dynamicTypeSize) private var size
    private var sectorLayout: AnyLayout {
        size > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
                       : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 6))
    }

    private struct Sector {
        let symbol: String
        let name: String
        let change: Double
    }

    private func ranked(_ rows: [Datum]) -> [Sector] {
        let field = relative ? "relative" : "change"
        return rows.compactMap { row -> Sector? in
            guard let n = row["periods"][period][field].numeric,
                  let symbol = row["symbol"].string, !symbol.isEmpty else { return nil }
            let name = row["name"].string ?? ""
            return Sector(symbol: symbol, name: name.isEmpty ? symbol : name, change: n)
        }.sorted { $0.change == $1.change ? $0.symbol < $1.symbol : $0.change > $1.change }
    }

    var body: some View {
        DisclosureGroup(isExpanded: $expanded) {
            VStack(alignment: .leading, spacing: 12) {
                Picker("Sector returns", selection: $period) {
                    ForEach(["1W","1M","3M","1Y"], id: \.self) { Text($0).tag($0) }
                }.aurynChoice(minimum: 210)
                Toggle("Compare with SPY", isOn: $relative).font(.subheadline).frame(minHeight: 44)
                if !response.missing {
                    let rows = response["rows"].list
                    let sorted = ranked(rows)
                    let extent = sorted.reduce(0.001) { max($0, abs($1.change)) }
                    if sorted.isEmpty { Caption("No comparable sector prices for this period.") }
                    else {
                        let caption = relative ? "Difference in percentage points" : "Price return"
                        let date = response["asOf"].string.map { " · " + stampText($0) } ?? ""
                        Caption(caption + date)
                        if sorted.count < rows.count { Caption("\(sorted.count) of \(rows.count) sectors with data") }
                    }
                    ForEach(sorted.indices, id: \.self) { i in
                        let row = sorted[i]
                        let delta = row.change
                        TickerButton(symbol: row.symbol) {
                            VStack(alignment: .leading, spacing: 6) {
                                sectorLayout {
                                    Text(row.name).font(.subheadline.weight(.medium))
                                        .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                                    if row.name != row.symbol { Caption(row.symbol) }
                                    if size <= .xLarge { Spacer(minLength: 0) }
                                    ReadingValue(value: relative ? number(delta) + " pp" : pct(delta))
                                        .font(.subheadline.monospacedDigit()).foregroundStyle(Paint.direction(delta))
                                        .layoutPriority(1)
                                }
                                GeometryReader { box in
                                    let w = box.size.width / 2
                                    let length = w * CGFloat(abs(delta)/extent)
                                    ZStack(alignment: .leading) {
                                        Capsule().fill(Paint.soft)
                                        Capsule().fill(Paint.direction(delta)).frame(width: length)
                                            .offset(x: delta < 0 ? w-length : w)
                                        Rectangle().fill(Color.secondary).frame(width: 1).offset(x: w)
                                    }
                                }.frame(height: 6).accessibilityHidden(true)
                            }
                        }
                    }
                    if !rows.isEmpty { Branch(title: "Observation dates and returns", value: response["rows"]) }
                }
                if !errorText.isEmpty { Caption(errorText) }
                if loading { WaitingLine("Matching sector prices") }
                else { Button("Refresh sectors") { Task { await read() } }.buttonStyle(.bordered) }
            }.padding(.vertical, 12)
                .task(id: expanded) { if response.missing && expanded { await read() } }
        } label: {
            HStack(spacing: 10) {
                Glyph(name: "chart.bar.xaxis", color: Paint.green)
                Text("Sector performance").font(.subheadline.weight(.medium)).foregroundStyle(Paint.ink)
            }.frame(minHeight: 48)
        }.tint(Color.primary)
    }
    private func read() async {
        guard !Task.isCancelled else { return }
        let token = UUID()
        loadToken = token
        loading = true
        errorText = ""
        defer { if loadToken == token { loading = false } }
        do {
            let next: Datum = try await store.request("sector-performance")
            try Task.checkCancellation()
            guard loadToken == token else { return }
            response = next
        }
        catch { if !Task.isCancelled && loadToken == token { errorText = failureText(error) } }
    }
}
