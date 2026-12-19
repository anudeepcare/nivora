import SwiftUI

struct EarningsBoard: View {
    @EnvironmentObject private var store: Store
    @State private var busy = false
    @State private var issue = ""
    @State private var results: [String: Datum] = [:]
    @State private var filter = ""
    let mode: String
    private func rate(_ value: Datum) -> String {
        guard let value = value.numeric else { return "—" }
        return number(100 * value, digits: 1) + "%"
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if !issue.isEmpty { Caption(issue) }
            if let report = results[mode] {
                let stats = report["statistics"]
                if !stats.missing {
                    AuroraPanel {
                        Text("Week of " + stats["start"].text).font(.headline)
                        HStack {
                            Readout(name: "Reports", value: stats["events"].text)
                            Readout(name: "Beat rate", value: rate(stats["beatRate"]))
                            Readout(name: "Coverage", value: rate(stats["coverage"]))
                        }
                        ValueLine("Beats with a price decline", rate(stats["beatsFellRate"]))
                        if let reason = stats["reason"].string, !reason.isEmpty { Caption(reason) }
                    }
                    Branch(title: "Counts and coverage", value: stats)
                } else {
                    let recent = report["rows"].list
                    let next = report["upcoming"].list
                    if report["preview"].raw as? Bool == true { Caption("Limited preview") }
                    if !report["windowStart"].text.isEmpty {
                        Caption(report["windowStart"].text + " – " + report["windowEnd"].text)
                    }
                    if recent.isEmpty && next.isEmpty { Caption("No reports in this window.") }
                    else { SearchField(term: $filter, prompt: "Filter by ticker") }
                    if !recent.isEmpty { reports(recent, upcoming: false) }
                    if !next.isEmpty { reports(next, upcoming: true) }
                    if (report["omitted"].numeric ?? 0) > 0 { Caption(report["omitted"].text + " entries outside coverage.") }
                }
                Caption("Retrieved " + stampText(report["retrievedAt"].string) + " · Selected coverage")
            }
            if busy { ProgressView("Loading earnings") }
            else {
                Button(results[mode] == nil ? "Load earnings" : "Refresh earnings") {
                    Task { await load(mode) }
                }.buttonStyle(.borderedProminent).frame(minHeight: 44)
                if store.snapshot?.automaticReports != true { Caption("Each request can count toward your research allowance.") }
            }
        }.disabled(busy).task(id:mode) {
            filter = ""
            issue = ""
            if results[mode] == nil { await load(mode) }
        }
    }

    @ViewBuilder private func reports(_ items: [Datum], upcoming: Bool) -> some View {
        let shown = items.filter { filter.isEmpty || $0["ticker"].text.localizedCaseInsensitiveContains(filter) }
        SectionTitle(upcoming ? "Coming up" : "Reported")
        if shown.isEmpty { Caption("No matching companies.") }
        ForEach(shown.indices, id: \.self) { i in
            let row = shown[i]
            let ticker = row["ticker"].text
            TickerButton(symbol: ticker) {
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text(ticker).font(.headline)
                        Text(row["date"].text).font(.footnote).foregroundStyle(.secondary)
                        Spacer()
                        Image(systemName: "chevron.right").foregroundStyle(.secondary).font(.footnote)
                    }
                    if let title = row["headline"].string, !title.isEmpty {
                        Text(verbatim: title).font(.subheadline).multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if upcoming { Caption(row["session"].text + (row["confirmed"].raw as? Bool == true ? " · Confirmed" : " · Subject to change")) }
                    else {
                        HStack {
                            Readout(name: "EPS", value: figure(row["eps"].numeric))
                            Readout(name: "Estimate", value: figure(row["estimate"].numeric))
                            Readout(name: "Surprise", value: pct(row["surprisePct"].numeric), color: Paint.direction(row["surprisePct"].numeric))
                        }
                        Caption(row["period"].text + " · " + row["reactionKind"].text + " " + pct(row["movePct"].numeric))
                    }
                }
            }
            Divider()
        }
    }

    private func load(_ selection: String) async {
        guard !busy else { return }
        busy = true
        issue = ""
        defer { busy = false }
        do {
            let reply = try await store.readReport("earnings-analysis",["view":selection],refresh:results[selection] != nil)
            guard reply["view"].string == selection else { throw RequestFailure(code: 422) }
            results[selection] = reply
        } catch { if selection == mode { issue = failureText(error) } }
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

    private func reading(_ row: Datum) -> Double? {
        row["periods"][period][relative ? "relative" : "change"].numeric
    }

    var body: some View {
        DisclosureGroup(isExpanded: $expanded) {
            VStack(alignment: .leading, spacing: 12) {
                Picker("Sector returns", selection: $period) {
                    ForEach(["1W","1M","3M","1Y"], id: \.self) { Text($0).tag($0) }
                }.pickerStyle(.segmented)
                Toggle("Compare with SPY", isOn: $relative).font(.subheadline)
                if !response.missing {
                    let sorted = response["rows"].list.sorted { (reading($0) ?? -.infinity) > (reading($1) ?? -.infinity) }
                    let extent = max(0.001, sorted.compactMap { reading($0) }.map { abs($0) }.max() ?? 0)
                    Caption((relative ? "Difference in percentage points" : "Price return") + " · " + response["asOf"].text)
                    ForEach(sorted.indices, id: \.self) { i in
                        let row = sorted[i]
                        let symbol = row["symbol"].text
                        TickerButton(symbol: symbol) {
                            VStack(alignment: .leading, spacing: 6) {
                                HStack {
                                    Text(row["name"].text).font(.subheadline.weight(.medium))
                                    Caption(symbol)
                                    Spacer()
                                    if let n = reading(row) {
                                        Text(relative ? number(n) + " pp" : pct(n))
                                            .font(.subheadline.monospacedDigit()).foregroundStyle(Paint.direction(n))
                                    } else { Caption("—") }
                                }
                                GeometryReader { box in
                                    let w = box.size.width / 2
                                    let delta = reading(row) ?? 0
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
                    Branch(title: "Observation dates and returns", value: response["rows"])
                }
                if !errorText.isEmpty { Caption(errorText) }
                if loading { ProgressView("Matching sector prices") }
                else { Button("Refresh sectors") { Task { await read() } }.buttonStyle(.bordered) }
            }.padding(.vertical, 12)
                .task(id: expanded) { if response.missing && expanded { await read() } }
        } label: {
            HStack(spacing: 10) {
                Glyph(name: "chart.bar.xaxis", color: Paint.green)
                Text("Sector performance").font(.subheadline.weight(.medium)).foregroundStyle(.primary)
            }.frame(minHeight: 48)
        }.tint(Color.primary)
            .onAppear { if store.snapshot?.automaticReports == true && response.missing { expanded = true } }
    }
    private func read() async {
        guard !loading else { return }
        loading = true
        errorText = ""
        defer { loading = false }
        do { response = try await store.request("sector-performance") }
        catch { if !Task.isCancelled { errorText = failureText(error) } }
    }
}
