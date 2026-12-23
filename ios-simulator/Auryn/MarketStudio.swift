import SwiftUI
import Charts

struct TrendLog: View {
    let study: CompanyStudy
    @State private var count = 3
    private func table(_ rows: [Datum]) -> some View {
        let values: [[String]] = rows.prefix(count).map { row in
            [stampText(row["time"].string), figure(row["price"].numeric, "money", study.currency),
             figure(row["invalidation"].numeric, "money", study.currency)]
        }
        return MetricTable(headers: ["Session", "Close", "50-day SMA"], rows: values)
    }

    var body: some View {
        let rows = study.model["markers"].list.sorted { $0["time"].text > $1["time"].text }
        if !rows.isEmpty {
            Surface(gap: 8) {
                Text("Trend alignment").font(.headline.weight(.medium))
                Caption("Each run starts with the close above the 50-day average and the 50-day above the 200-day.")
                table(rows)
                if rows.count > 3 {
                    Button(count < rows.count ? "Earlier dates (\(rows.count - count))" : "Show latest three") {
                        count = count < rows.count ? count + 10 : 3
                    }.font(.subheadline.weight(.medium)).frame(minHeight: 44)
                }
            }
        }
    }
}

// Identity uses the exact reported value, independent of display rounding.
private func analystFingerprint(_ row: Datum, fields: [String]) -> String {
    fields.map { key in
        if let value = row[key].numeric { return String(value.bitPattern) }
        return row[key].string ?? ""
    }.joined(separator: "|")
}

struct EarningsBridge: View {
    let evidence: Datum
    var study: CompanyStudy? = nil

    private var nextReport: String? {
        let events = study?.model["reference"]["signals"].list ?? []
        return events.first { $0["label"].string == "Catalysts" }?["valueLabel"].string
    }

    private func reported(through date: String) -> [Datum] {
        var seen = Set<String>()
        return evidence["earnings"].list.filter { row in
            guard let reported = row["date"].string, parseStamp(reported) != nil,
                  row["actual"].numeric != nil, reported <= date else { return false }
            let fields = ["date", "period", "actual", "estimate", "surprise"]
            return seen.insert(analystFingerprint(row, fields: fields)).inserted
        }.sorted { $0["date"].text < $1["date"].text }
    }
    var body: some View {
        let snapshot = AnalystDates.observation(study) ?? evidence["updatedAt"].string
        let reports = reported(through: String((snapshot ?? "").prefix(10)))
        let quarters = study?.model["quarterly"].list ?? []
        let estimates = EstimatePeriod.collect(evidence, study: study, reports: reports, snapshot: snapshot)
        let current = estimates.filter(\.current)
        let history = estimates.filter { !$0.current }.sorted { $0.end > $1.end }
        if let day = nextReport, parseStamp(day) != nil {
            Label("Earnings scheduled for " + stampText(day), systemImage: "calendar")
                .font(.subheadline.weight(.medium)).foregroundStyle(Paint.violet)
        }
        if !reports.isEmpty {
            EarningsChart(reports: reports)
        } else if !quarters.isEmpty {
            FiledQuarters(quarters: quarters)
        }
        if !estimates.isEmpty {
            Surface(gap: 10) {
                HStack(alignment: .firstTextBaseline) {
                    Text("Analyst estimates").font(.headline.weight(.medium))
                    Spacer(minLength: 4)
                    if let stamp = evidence["updatedAt"].string { Caption(stampText(String(stamp.prefix(10)))) }
                }
                if !current.isEmpty {
                    EstimateTable(records: current)
                } else {
                    Caption("No current estimates for unreported periods.")
                }
                if !history.isEmpty {
                    Divider()
                    DisclosureGroup("Estimate archive (\(history.count))") {
                        VStack(alignment: .leading, spacing: 9) {
                            Caption("Past periods and estimates without a current, verified date or reporting basis.")
                            EstimateTable(records: history)
                        }.padding(.top, 6)
                    }.font(.subheadline.weight(.medium))
                }
            }
        } else if evidence.missing {
            Caption("This report has no analyst coverage.")
        }
        if let study, study.source["company"]["assetType"].string == "stock",
           study.source["demo"].raw as? Bool != true, !estimates.isEmpty {
            EstimateRevisions(study: study).id(study.created)
        }
    }
}

// The account document is shared with the website. Keep comparison and persistence
// eligibility in the same estimate-revisions module as the desktop application.
private struct EstimateRevisions: View {
    @EnvironmentObject private var store: Store
    let study: CompanyStudy
    @State private var version = 0
    @State private var report: Datum?
    @State private var readSession: UUID?
    @State private var problem: String?
    @State private var message: String?
    @State private var changing = false
    @State private var confirming = false
    private var key: String { "estimates-" + study.symbol }
    private var enabled: Bool {
        guard let account = store.snapshot else { return false }
        return account.marketEnabled && account.access.features.analysts == true &&
            account.access.preview == nil && store.signedIn && validTicker(study.symbol) &&
            study.source["demo"].raw as? Bool != true
    }
    var body: some View {
        Surface(gap: 9) {
            Label("Estimate changes", systemImage: "arrow.left.arrow.right")
                .font(.headline.weight(.medium)).foregroundStyle(Paint.ink)
            if !enabled {
                Caption("Saved comparisons require a signed-in account with analyst access. Samples and previews stay separate.")
            } else if let problem {
                RetryLine(message: problem) { version += 1 }
            } else if let report, readSession == store.generation {
                summary(report)
                if let message { Caption(message) }
            } else {
                WaitingLine("Checking saved estimates")
            }
        }
        .task(id: "\(store.generation)-\(enabled)-\(version)") { await load() }
        .confirmationDialog("Replace the saved estimates for \(study.symbol)?", isPresented: $confirming,
                            titleVisibility: .visible) {
            Button("Replace baseline", role: .destructive) { Task { await save() } }
            Button("Cancel", role: .cancel) {}
        } message: { Text("This replaces the one comparison point shared with your AURYN account.") }
    }

    @ViewBuilder private func summary(_ result: Datum) -> some View {
        let current = result["current"]
        let saved = result["baseline"]
        let rows = result["comparisons"].list
        if saved.missing {
            Caption("Save a private copy of the annual estimates and return to see how the figures change.")
        } else {
            ValueLine("Saved", stampText(saved["savedAt"].string))
            ValueLine("Earlier data", stampText(saved["observedAt"].string))
            if let source = saved["source"].string { Caption("Earlier source · " + source) }
        }
        if current.missing {
            Caption("A dated annual estimate in the reporting currency is required to save or compare.")
        } else {
            ValueLine("Current data", stampText(current["observedAt"].string))
            if !rows.isEmpty {
                ForEach(rows.indices, id: \.self) { i in
                    Divider()
                    let row = rows[i]["row"]
                    Text(row["period"].text + " · " + stampText(row["date"].string) + " · " + row["currency"].text)
                        .font(.subheadline.weight(.medium))
                    metric(rows[i], "eps", "EPS")
                    metric(rows[i], "revenue", "Revenue")
                }
                Caption("Only matching periods, dates, currencies and sources are comparable. EPS also requires the same accounting and share basis.")
            }
            Button(changing ? "Saving…" : (saved.missing ? "Save baseline" : "Replace baseline")) {
                if saved.missing { Task { await save() } }
                else { confirming = true }
            }.buttonStyle(.bordered).frame(minHeight: 44)
                .disabled(changing || store.busy || store.writing)
                .accessibilityIdentifier("estimates.save")
        }
    }

    @ViewBuilder private func metric(_ comparison: Datum, _ field: String, _ title: String) -> some View {
        let row = comparison["row"]
        let unit = row["currency"].text
        let prior = figure(comparison["baseline"][field].numeric, "money", unit)
        let latest = figure(row[field].numeric, "money", unit)
        if let reason = comparison[field + "Reason"].string {
            ValueLine(title + " now", latest)
            Caption(reason)
        } else {
            ValueLine(title, prior + " → " + latest)
            Text(comparison[field + "Change"].text).font(.footnote.weight(.medium)).foregroundStyle(Paint.violet)
                .frame(maxWidth: .infinity, alignment: .trailing)
        }
        if field == "eps", let basis = row["epsBasis"].string { Caption("Current basis · " + basis) }
    }

    private func fetch(session: UUID) async throws -> Datum {
        guard enabled, session == store.generation else { throw CancellationError() }
        let payload: Datum = try await store.request("documents", ["kind":"view"])
        try Task.checkCancellation()
        let docs = payload["documents"].list
        guard payload["documents"].raw is [Any] else { throw RequestFailure(code: 422) }
        let matches = docs.filter { $0["key"].string == key }
        guard matches.count <= 1, !matches.isEmpty || docs.count < 200 else { throw RequestFailure(code: 409) }
        let previous = matches.first?["body"]["estimateSnapshot"] ?? .empty
        guard matches.isEmpty || !previous.missing else { throw RequestFailure(code: 422) }
        let parameters: [String:Any] = ["mode":"estimates", "r":study.source.raw, "input":["previous":previous.raw]]
        let answer = try await Calculations.shared.call(Datum(parameters))
        guard enabled, session == store.generation else { throw CancellationError() }
        return answer
    }
    private func load() async {
        report = nil
        problem = nil
        readSession = nil
        message = nil
        guard enabled else { return }
        let session = store.generation
        do {
            let value = try await fetch(session: session)
            try Task.checkCancellation()
            report = value
            readSession = session
        } catch {
            if !Task.isCancelled && session == store.generation {
                problem = "The saved baseline couldn’t be verified. Saving is paused."
            }
        }
    }
    private func save() async {
        guard enabled, !changing, let session = readSession, store.generation == session,
              let report, !report["current"].missing else { return }
        changing = true
        message = nil
        defer { changing = false }
        do {
            // Re-read before replacing so an edit already made on another device is surfaced.
            let fresh = try await fetch(session: session)
            let options: JSONSerialization.WritingOptions = [.sortedKeys, .fragmentsAllowed]
            let seen = try JSONSerialization.data(withJSONObject: report["baseline"].raw, options: options)
            let latest = try JSONSerialization.data(withJSONObject: fresh["baseline"].raw, options: options)
            guard seen == latest, !fresh["current"].missing else {
                problem = "The baseline changed. Reload to review it before saving."
                return
            }
            guard enabled, store.generation == session else { return }
            let body: [String:Any] = ["name":study.symbol + " estimate baseline", "symbols":[study.symbol],
                                      "estimateSnapshot":fresh["current"].raw]
            try await store.save("documents", values:["kind":"view", "key":key, "body":body])
            guard enabled, store.generation == session else { return }
            await load()
            if problem == nil { message = "Annual estimate baseline saved." }
        } catch {
            if store.generation == session { problem = "Save unconfirmed. Reload before trying again." }
        }
    }
}

private struct EarningsChart: View {
    let reports: [Datum]
    @State private var cursor: Int?
    @State private var count = 8
    @Environment(\.dynamicTypeSize) private var type

    private func reportLabel(_ item: Datum) -> String {
        let date = item["date"].string
        if let period = item["period"].string, period.count == 10, parseStamp(period) != nil {
            return "Period ended " + stampText(period) + " · Reported " + stampText(date)
        }
        return "Reported " + stampText(date)
    }
    private func value(_ n: Double?) -> String {
        guard let n else { return "—" }
        // This feed reports per-share numbers without an explicit currency.
        return n.formatted(.number.precision(.fractionLength(2...4)))
    }
    var body: some View {
        let rows = Array(reports.suffix(count))
        if let last = rows.indices.last {
            let selected = cursor.flatMap { rows.indices.contains($0) ? $0 : nil } ?? last
            let item = rows[selected]
            let paired = rows.filter { $0["estimate"].numeric != nil }
            Surface(gap: 10) {
                HStack(alignment: .firstTextBaseline) {
                    Text("Earnings per share").font(.headline.weight(.medium))
                    Spacer(minLength: 4)
                    if reports.count > 4 {
                        Picker("Report history", selection: $count) {
                            Text("Last 4").tag(4)
                            Text(reports.count <= 8 ? "All" : "Last 8").tag(8)
                            if reports.count > 8 { Text("All").tag(reports.count) }
                        }.pickerStyle(.menu).font(.subheadline)
                            .onChange(of: count) { _,_ in cursor = nil }
                    }
                }
                Caption(reportLabel(item))
                let layout = type > .xxLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 9)) :
                    AnyLayout(HStackLayout(alignment: .top, spacing: 8))
                layout {
                    Readout(name: "Actual", value: value(item["actual"].numeric), color: Paint.green)
                    if !paired.isEmpty {
                        Readout(name: "Estimate", value: value(item["estimate"].numeric), color: Paint.violet)
                        let surprise = item["estimate"].numeric == 0 ? nil : item["surprise"].numeric
                        Readout(name: "Surprise", value: pct(surprise), color: Paint.direction(surprise))
                    }
                }
                if rows.count > 1 {
                    chart(rows, selected: selected)
                    HStack(spacing: 12) {
                        Label("Actual", systemImage: "square.fill").foregroundStyle(Paint.green)
                        if !paired.isEmpty { Label("Estimate", systemImage: "diamond.fill").foregroundStyle(Paint.violet) }
                    }.font(.caption.weight(.medium))
                    if !paired.isEmpty {
                        let beats = paired.filter { ($0["actual"].numeric ?? 0) > ($0["estimate"].numeric ?? 0) }.count
                        Caption("EPS beat estimates in \(beats) of \(paired.count) comparable reports.")
                    }
                    DisclosureGroup("Report history") {
                        earningsHistory(rows, hasEstimates: !paired.isEmpty)
                    }.font(.subheadline.weight(.medium))
                }
            }
        }
    }

    private func earningsHistory(_ rows: [Datum], hasEstimates: Bool) -> some View {
        let headers = hasEstimates ? ["Reported", "Actual", "Est.", "Surprise"] : ["Reported", "Actual"]
        let values: [[String]] = rows.reversed().map { row in
            var cells = [stampText(row["date"].string), value(row["actual"].numeric)]
            if hasEstimates {
                let estimate = row["estimate"].numeric
                let surprise = (estimate ?? 0) == 0 ? nil : row["surprise"].numeric
                cells.append(value(estimate))
                cells.append(pct(surprise))
            }
            return cells
        }
        return MetricTable(headers: headers, rows: values)
    }

    private func chart(_ rows: [Datum], selected: Int) -> some View {
        let labels = Array(Set([0, (rows.count - 1) / 2, rows.count - 1])).sorted()
        return Chart {
            RuleMark(y: .value("Zero", 0.0)).foregroundStyle(Color.secondary.opacity(0.35))
            ForEach(rows.indices, id: \.self) { i in
                if let actual = rows[i]["actual"].numeric {
                    BarMark(x: .value("Report", i), y: .value("Actual", actual), width: .ratio(0.6))
                        .foregroundStyle(Paint.green.opacity(i == selected ? 1 : 0.48)).cornerRadius(3)
                        .accessibilityLabel(Text("Actual, " + stampText(rows[i]["date"].string)))
                        .accessibilityValue(Text(value(actual)))
                    if let estimate = rows[i]["estimate"].numeric {
                        PointMark(x: .value("Report", i), y: .value("Estimate", estimate))
                            .symbol(.diamond).foregroundStyle(Paint.violet).symbolSize(48)
                            .accessibilityLabel(Text("Estimate, " + stampText(rows[i]["date"].string)))
                            .accessibilityValue(Text(value(estimate)))
                    }
                }
            }
        }
        .chartXAxis {
            AxisMarks(values: labels) { mark in
                if let index = mark.as(Int.self), rows.indices.contains(index),
                   let date = parseStamp(rows[index]["date"].string) {
                    AxisValueLabel { Text(date, format: .dateTime.month(.abbreviated).year(.twoDigits)) }
                }
            }
        }
        .chartXScale(range: .plotDimension(startPadding: 18, endPadding: 18))
        .chartXSelection(value: $cursor).frame(height: 148)
    }
}

// Filed values are a separate series. They may have a different accounting basis
// from the earnings feed and must never be used to fill in an analyst surprise.
private struct FiledQuarters: View {
    let quarters: [Datum]
    private func table(_ rows: [Datum], sales: Bool, earnings: Bool) -> some View {
        var headers = ["Period end"]
        if sales { headers.append("Revenue") }
        if earnings { headers.append("EPS") }
        let values: [[String]] = rows.map { row in
            let currency = row["currency"].string
            var cells = [stampText(row["end"].string)]
            if sales { cells.append(figure(row["revenue"].numeric, currency == nil ? "" : "money", currency ?? "")) }
            if earnings { cells.append(figure(row["eps"].numeric, currency == nil ? "" : "perShare", currency ?? "")) }
            return cells
        }
        return MetricTable(headers: headers, rows: values)
    }
    var body: some View {
        let rows = Array(quarters.filter { !$0["end"].missing && ($0["eps"].numeric != nil || $0["revenue"].numeric != nil) }.suffix(4).reversed())
        let sales = rows.contains { $0["revenue"].numeric != nil }
        let earnings = rows.contains { $0["eps"].numeric != nil }
        if !rows.isEmpty {
            Surface(gap: 8) {
                Text("Reported quarters").font(.headline.weight(.medium))
                Caption("Company filings · No comparable analyst estimates")
                table(rows, sales: sales, earnings: earnings)
            }
        }
    }
}

private struct EstimatePeriod: Identifiable {
    let id: Int
    let row: Datum
    let end: String
    let frequency: String
    let currency: String?
    let current: Bool
    var analysts: String? {
        guard let n = row["analysts"].numeric, n > 0, n.rounded() == n else { return nil }
        return number(n) + (n == 1 ? " analyst" : " analysts")
    }
    func value(_ field: String) -> String {
        guard let amount = row[field].numeric else { return "—" }
        if let currency { return figure(amount, "money", currency) }
        return figure(amount)
    }
    func range(_ field: String) -> String? {
        guard let lower = row[field + "Low"].numeric, let mid = row[field].numeric,
              let upper = row[field + "High"].numeric, lower <= mid, mid <= upper,
              field != "revenue" || lower >= 0 else { return nil }
        return value(field + "Low") + " – " + value(field + "High")
    }
    private static func frequency(_ item: Datum) -> String {
        let supplied = item["frequency"].text.lowercased()
        let period = item["period"].text.lowercased()
        if supplied.contains("quarter") { return "Quarterly" }
        if supplied.contains("annual") || supplied.contains("year") { return "Annual" }
        if period.range(of: #"^[+-]?\d+q$"#, options: .regularExpression) != nil { return "Quarterly" }
        if period.range(of: #"^([+-]?\d+y|fy\d{4})$"#, options: .regularExpression) != nil { return "Annual" }
        return "Other"
    }

    static func collect(_ evidence: Datum, study: CompanyStudy?, reports: [Datum], snapshot: String?) -> [EstimatePeriod] {
        let now = parseStamp(snapshot)
        let fresh = AnalystDates.current(evidence, asOf: snapshot)
        func filedThrough(_ key: String) -> String {
            let periods = study?.model[key].list ?? []
            return periods.filter { $0["eps"].numeric != nil || $0["revenue"].numeric != nil }
                .compactMap { $0["end"].string }.max() ?? ""
        }
        let lastActual = reports.compactMap { $0["period"].string }.filter { parseStamp($0) != nil }.max() ?? ""
        let cutoffs = ["Annual": filedThrough("annual"), "Quarterly": max(lastActual, filedThrough("quarterly"))]
        var seen = Set<String>()
        var observations = Set<String>()
        let fields = ["revenue", "revenueLow", "revenueHigh", "eps", "epsLow", "epsHigh", "analysts"]
        var values = [EstimatePeriod]()
        for (index, row) in evidence["estimates"].list.enumerated() {
            guard let end = row["date"].string, end.count == 10, let date = parseStamp(end),
                  row["revenue"].numeric != nil || row["eps"].numeric != nil else { continue }
            let kind = frequency(row)
            let unit = row["currency"].string?.uppercased()
            let currency = unit.flatMap { $0.range(of: #"^[A-Z]{3}$"#, options: .regularExpression) != nil ? $0 : nil }
            // The estimates table can show values in reported units without
            // assigning a currency. These rows never supply valuation inputs.
            let reporting = evidence["reportingCurrency"].string?.uppercased()
            let currencyMatches = currency == nil || reporting == nil || currency == reporting
            let days = now.map { date.timeIntervalSince($0) / 86_400 }
            let timely = days.map { (-120...1461).contains($0) } ?? false
            let unreported = cutoffs[kind].map { end > $0 } ?? false
            let code = row["period"].text.uppercased()
            let conflict = code.hasPrefix("FY") && code.count == 6 &&
                abs((Int(code.suffix(4)) ?? 0) - (Int(end.prefix(4)) ?? 0)) > 1
            let key = kind + end + (currency ?? "")
            let eligible = fresh && timely && unreported && currencyMatches && !conflict && (row["revenue"].numeric ?? 0) >= 0
            let fingerprint = analystFingerprint(row, fields: fields)
            guard observations.insert(key + "|" + fingerprint + "|" + String(eligible)).inserted else { continue }
            let current = eligible && seen.insert(key).inserted
            values.append(EstimatePeriod(id: index, row: row, end: end, frequency: kind, currency: currency, current: current))
        }
        return values.sorted { $0.end < $1.end }
    }
}

private struct EstimateTable: View {
    let records: [EstimatePeriod]
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.horizontalSizeClass) private var width
    @State private var selected = ""
    @State private var detail: EstimatePeriod?
    @State private var limit = 6

    var body: some View {
        let options = ["Annual", "Quarterly", "Other"].filter { key in records.contains { $0.frequency == key } }
        let active = options.contains(selected) ? selected : (options.first ?? "")
        let rows = records.filter { $0.frequency == active }
        VStack(alignment: .leading, spacing: 5) {
            if options.count > 1 {
                Picker("Fiscal period", selection: Binding(get: { active }, set: { selected = $0; limit = 6 })) {
                    ForEach(options, id: \.self) { Text($0).tag($0) }
                }.aurynChoice(minimum: 245).frame(minHeight: 44)
            } else {
                Text(active == "Other" ? "Unclassified periods" : active + " estimates")
                    .font(.footnote.weight(.medium)).foregroundStyle(Paint.muted)
            }
            periodTable(Array(rows.prefix(limit)))
            if rows.count > limit {
                Button("More periods") { limit += 8 }.frame(minHeight: 44)
            }
            if rows.contains(where: { $0.currency == nil }) {
                Caption("Figures without a currency symbol use the reported units.")
            }
        }.sheet(item: $detail) { item in
            NavigationStack {
                ContentPage {
                    Kicker(title: item.frequency + " · " + (item.currency ?? "Currency unavailable"))
                    Text("Period ending " + stampText(item.end)).font(.headline.weight(.medium))
                    if item.row["revenue"].numeric != nil {
                        ValueLine("Revenue", item.value("revenue"))
                        if let range = item.range("revenue") { ValueLine("Revenue range", range) }
                    }
                    if item.row["eps"].numeric != nil {
                        if item.row["revenue"].numeric != nil { Divider() }
                        ValueLine("Earnings per share", item.value("eps"))
                        if let range = item.range("eps") { ValueLine("EPS range", range) }
                    }
                    if let count = item.analysts { ValueLine("EPS coverage", count) }
                }.navigationTitle("Analyst estimates").navigationBarTitleDisplayMode(.inline)
                    .toolbar { CloseButton() }
            }.presentationDetents([.medium, .large])
        }
    }

    private func periodTable(_ rows: [EstimatePeriod]) -> some View {
        let sales = rows.contains { $0.row["revenue"].numeric != nil }
        let eps = rows.contains { $0.row["eps"].numeric != nil }
        let wide = width == .regular && type <= .xLarge
        let bounds = wide && rows.contains { $0.range("eps") != nil }
        let coverage = wide && rows.contains { $0.analysts != nil }
        let currencies = Set(rows.map { $0.currency ?? "" })
        var headers = ["Period end"]
        if sales { headers.append("Revenue") }
        if eps { headers.append("EPS") }
        if bounds { headers.append("EPS range") }
        if coverage { headers.append("EPS coverage") }
        let values: [[String]] = rows.map { item in
            let unit = currencies.count > 1 ? item.currency.map { " · " + $0 } ?? "" : ""
            var cells = [stampText(item.end) + unit]
            if sales { cells.append(item.value("revenue")) }
            if eps { cells.append(item.value("eps")) }
            if bounds { cells.append(item.range("eps") ?? "—") }
            if coverage { cells.append(item.analysts ?? "—") }
            return cells
        }
        return MetricTable(headers: headers, rows: values, selectionHint: "View coverage and estimate ranges",
                           onSelect: { detail = rows[$0] })
    }
}

struct OwnershipBoard: View {
    let input: Datum
    @State private var mode = "Held"
    @State private var term = ""
    @State private var showing = 6
    @Environment(\.dynamicTypeSize) private var type
    // Build keys once for the active list. In particular, opening the funds
    // tab should never parse and sort the entire insider history as well.
    private func funds(_ positions: [Datum]) -> [Datum] {
        let change = mode == "Change"
        let key = change ? "change" : "shares"
        return positions.compactMap { row -> (row: Datum, score: Double)? in
            guard term.isEmpty || row["name"].text.localizedCaseInsensitiveContains(term) else { return nil }
            let score = row[key].numeric.map { change ? abs($0) : $0 } ?? -1
            return (row, score)
        }.sorted { $0.score > $1.score }.map { $0.row }
    }

    private func transactions(_ trades: [Datum]) -> [Datum] {
        trades.compactMap { row -> (row: Datum, date: String)? in
            guard term.isEmpty || InsiderFiling.matches(row, term: term) else { return nil }
            return (row, row["transactionDate"].string ?? row["date"].string ?? "")
        }.sorted { $0.date > $1.date }.map { $0.row }
    }

    var body: some View {
        let ownership = input["ownership"]
        let hasOwners = ["institutions","insiders","float","outstanding"].contains { ownership[$0].numeric != nil }
        let fundCount = (input["holders"].raw as? [Any])?.count ?? 0
        let hasTrades = (input["insiders"].raw as? [Any])?.isEmpty == false
        let hasFunds = fundCount > 0
        let insiders = (mode == "Trades" && hasTrades) || !hasFunds
        let rows = insiders ? transactions(input["insiders"].list) : funds(input["holders"].list)
        if hasOwners {
            AuroraPanel(tint: Paint.green) {
                Text("Ownership mix").font(.body.weight(.medium)).foregroundStyle(Paint.ink)
                    .accessibilityAddTraits(.isHeader)
                share("Institutions", value: ownership["institutions"].numeric, ink: Paint.green)
                share("Insiders", value: ownership["insiders"].numeric, ink: Paint.violet)
                let layout = type > .xxLarge ? AnyLayout(VStackLayout(alignment: .leading)) :
                    AnyLayout(HStackLayout(alignment: .top))
                layout {
                    if let quantity = ownership["float"].numeric { Readout(name: "Public float", value: figure(quantity)) }
                    if let quantity = ownership["outstanding"].numeric { Readout(name: "Outstanding shares", value: figure(quantity)) }
                }
                VStack(alignment: .leading, spacing: 3) {
                    if let date = input["updatedAt"].string { Kicker(title: "Data as of " + stampText(date)) }
                    Caption("Filing dates vary and holdings can overlap.")
                }
            }
        }
        if hasFunds || hasTrades {
            Surface(gap: 8) {
                Text(insiders ? "Insider activity" : "Reported positions").font(.body.weight(.medium))
                    .foregroundStyle(Paint.ink).accessibilityAddTraits(.isHeader)
                if hasFunds {
                    Picker("Position view", selection: $mode) {
                        Text("Shares").tag("Held")
                        Text("Change").tag("Change")
                        if hasTrades { Text("Insiders").tag("Trades") }
                    }.aurynChoice(minimum: 248).frame(minHeight: 44).onChange(of: mode) { old, new in
                        if (old == "Trades") != (new == "Trades") { term = "" }
                        showing = 6
                    }
                }
                if insiders || fundCount > 5 || !term.isEmpty {
                    SearchField(term: $term, prompt: insiders ? "Find an insider" : "Find a fund or institution")
                        .onChange(of: term) { _,_ in showing = 6 }
                }
                if !insiders && mode == "Change" { Caption("Largest changes first, including decreases.") }
                if rows.isEmpty { Caption(insiders ? "No matching filings." : "No matching institutions.") }
                if insiders {
                    ForEach(0..<min(rows.count, showing), id: \.self) { i in
                        Divider()
                        InsiderFiling(row: rows[i])
                    }.id(term)
                } else {
                    positions(Array(rows.prefix(showing)))
                }
                if rows.count > showing {
                    Button("Show more (\(rows.count - showing))") { showing += 10 }
                        .font(.subheadline.weight(.medium)).frame(minHeight: 44)
                }
            }
        } else if !hasOwners {
            Caption("Ownership and trading disclosures are unavailable for this company.")
        }
    }
    @ViewBuilder private func share(_ title: String, value: Double?, ink: Color) -> some View {
        if let value {
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text(title)
                    Spacer()
                    Text(figure(value, "%")).fontWeight(.semibold).monospacedDigit().foregroundStyle(ink)
                }.font(.subheadline)
                if (0...100).contains(value) {
                    ProgressView(value: value, total: 100).tint(ink).accessibilityHidden(true)
                }
            }.accessibilityElement(children: .combine)
        }
    }

    private func positions(_ rows: [Datum]) -> some View {
        let stakes = rows.contains { $0["percent"].numeric != nil }
        let changes = rows.contains { $0["change"].numeric != nil }
        var headers = ["Holder", "Shares"]
        if stakes { headers.append("Stake") }
        if changes { headers.append("Change") }
        let values: [[String]] = rows.map { row in
            let day = row["date"].string.map { "\n" + stampText($0) } ?? ""
            var cells = [row["name"].text + day, figure(row["shares"].numeric)]
            if stakes { cells.append(figure(row["percent"].numeric, "%")) }
            if changes { cells.append(pct(row["change"].numeric)) }
            return cells
        }
        return MetricTable(headers: headers, rows: values)
    }
}

// Both the compact company feed and the full ownership report describe the
// same event. A gift may go either way. Never infer a sale from its sign.
// Code definitions: https://www.sec.gov/edgar/searchedgar/ownershipformcodes.html
private struct InsiderFiling: View {
    let row: Datum
    @State private var expanded = false

    private static let actions = [
        "P": "Purchase", "S": "Sale", "G": "Gift", "A": "Grant or acquisition",
        "D": "Transfer to issuer", "F": "Exercise price or tax payment",
        "M": "Exercise or conversion", "C": "Conversion", "I": "Discretionary transaction",
        "X": "Exercise", "O": "Exercise", "E": "Expiration", "H": "Expiration or cancellation",
        "L": "Small acquisition", "W": "Inheritance transfer", "Z": "Voting trust transfer",
        "K": "Equity swap", "U": "Tender offer", "J": "Other acquisition or disposal"
    ]

    private static func action(_ row: Datum) -> String {
        let code = row["transactionCode"].string ?? row["code"].string ?? ""
        let key = code.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        if let label = actions[key] { return label }
        if let label = row["transactionType"].string, ResearchCopy.show("transactionType", in: row) {
            return ResearchCopy.prose(label)
        }
        if let label = row["action"].string, ResearchCopy.show("action", in: row) {
            return ResearchCopy.prose(label)
        }
        if let label = row["securityTitle"].string, ["gift","purchase","sale"].contains(label.lowercased()) {
            return label
        }
        return "Transaction"
    }

    static func recognizes(_ row: Datum, dataset: String?) -> Bool {
        if dataset == "insiders" { return row["name"].string != nil || row["insiderName"].string != nil }
        return row["insiderName"].string != nil &&
            (row["transactionCode"].string != nil || row["sharesTransacted"].numeric != nil)
    }

    static func matches(_ row: Datum, term: String) -> Bool {
        action(row).localizedCaseInsensitiveContains(term) || row.keys.contains { key in
            !row[key].isGroup && ResearchCopy.show(key, in: row) && row[key].text.localizedCaseInsensitiveContains(term)
        }
    }

    // Keep filing calendar dates stable when a service serializes them as midnight UTC.
    private func day(_ stamp: String) -> String {
        let date = String(stamp.prefix(10))
        return parseStamp(date) == nil ? stamp : stampText(date)
    }

    private var transactionDate: String? {
        row["transactionDate"].string ?? row["date"].string
    }

    private var filedDate: String? {
        let filed = row["filingDate"].string ?? row["filedDate"].string ?? row["filed"].string ?? row["filedAt"].string
        if let filed { return "Filed " + day(filed) }
        if let report = row["reportDate"].string { return "Reported " + day(report) }
        if let event = row["transactionDate"].string, let date = row["date"].string, day(event) != day(date) {
            return "Record " + day(date)
        }
        return nil
    }
    private var role: String? {
        guard let role = row["insiderTitle"].string ?? row["title"].string, !role.isEmpty,
              role != row["insiderName"].string, role != row["name"].string else { return nil }
        return ResearchCopy.prose(role)
    }

    private var summary: some View {
        let name = row["insiderName"].string ?? row["name"].string ?? "Name unavailable"
        let action = Self.action(row)
        let count = row["sharesTransacted"].numeric ?? row["change"].numeric
        let quantity = count.map { n in
            let sign = row["sharesTransacted"].missing && n > 0 ? "+" : ""
            return sign + number(n, digits: 6) + (abs(n) == 1 ? " share" : " shares")
        }
        let when = transactionDate.map(day) ?? filedDate
        return VStack(alignment: .leading, spacing: 5) {
            MarketLine {
                Text(verbatim: ResearchCopy.prose(name)).font(.subheadline.weight(.medium))
            } detail: {
                if let when { Text(verbatim: when).font(.caption).foregroundStyle(Paint.muted).monospacedDigit() }
            }
            MarketLine {
                Text(verbatim: action).font(.footnote).foregroundStyle(Paint.muted)
            } detail: {
                if let quantity {
                    Text(verbatim: quantity).font(.footnote.weight(.medium)).monospacedDigit()
                        .foregroundStyle(Paint.violet)
                }
            }
        }.foregroundStyle(Paint.ink).padding(.vertical, 6)
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
            .accessibilityElement(children: .combine)
    }

    private func additionalFields(hasLink: Bool) -> Datum {
        var used = ["id", "retrievedAt", "insiderName", "name", "insiderTitle", "title",
                    "transactionDate", "filingDate", "filedDate", "filed", "filedAt"]
        let explicitFiling = ["filingDate", "filedDate", "filed", "filedAt"].contains { row[$0].string != nil }
        if !explicitFiling { used.append("reportDate") }
        if row["transactionDate"].string == nil || (!explicitFiling && row["reportDate"].string == nil) {
            used.append("date")
        }
        if row["totalValue"].numeric != nil { used.append("totalValue") }
        if row["sharesTransacted"].numeric != nil { used.append("sharesTransacted") }
        else if row["change"].numeric != nil { used.append("change") }
        if let basis = row["securityBasis"].string, !basis.isEmpty { used.append("pricePerShare") }
        for field in ["securityTitle", "transactionType", "action"] where row[field].string?.lowercased() == Self.action(row).lowercased() {
            used.append(field)
        }
        if hasLink { used.append("url") }
        return reportFields(row, omitting: used)
    }

    var body: some View {
        let link = PublisherLink(row["url"].string)
        let extra = additionalFields(hasLink: link != nil)
        Group {
            if extra.keys.isEmpty && link == nil && row["totalValue"].numeric == nil &&
                role == nil && (filedDate == nil || transactionDate == nil) { summary }
            else {
                DisclosureGroup(isExpanded: $expanded) {
                    if expanded {
                        // Keep original codes, true zero reported values and the
                        // underlying security in the filing, away from the headline.
                        if let role { ValueLine("Role", role) }
                        if let filedDate, transactionDate != nil { Caption(filedDate) }
                        if let amount = row["totalValue"].numeric {
                            ValueLine("Reported value", number(amount, digits: 6))
                        }
                        if !extra.keys.isEmpty { DetailTree(value: extra) }
                        EvidenceURL(row: row)
                    }
                } label: { summary }
            }
        }
    }
}

private struct PublicationList: View {
    let rows: [Datum]
    let symbol: String
    let kind: String
    @State private var term = ""
    @State private var limit = 12

    private var matches: [Datum] {
        var seen = Set<URL>()
        return rows.filter { item in
            if let link = PublisherLink(item["url"].string, allowHTTP: true), !seen.insert(link.url).inserted {
                return false
            }
            if term.isEmpty { return true }
            let fields = [item["cluster"]["title"], item["title"], item["publisher"], item["sourceName"],
                          item["form"], item["url"], item["ticker"], item["text"], item["category"]]
            return fields.contains { $0.string?.localizedCaseInsensitiveContains(term) == true }
        }
    }

    var body: some View {
        let items = matches
        LazyVStack(alignment: .leading, spacing: 0) {
            if rows.count > 12 || !term.isEmpty {
                SearchField(term: $term, prompt: "Find in coverage").padding(.bottom, 8)
                    .onChange(of: term) { _, _ in limit = 12 }
            }
            if items.isEmpty {
                Caption(term.isEmpty ? "No publications were returned." : "No matching publications.")
            }
            ForEach(0..<min(limit, items.count), id: \.self) { index in
                if index > 0 { Divider() }
                let item = items[index]
                if kind == "insights" {
                    InsightRow(item: item, symbol: symbol).id(item["id"].text)
                } else {
                    PublicationRow(row: item, symbol: symbol, kind: kind)
                        .id(item["id"].string ?? item["url"].string ?? String(index))
                }
            }
            if limit < items.count {
                Button("Show \(min(12, items.count - limit)) more") { limit += 12 }.frame(minHeight: 44)
            }
        }
    }
}

private struct InsightRow: View {
    let item: Datum
    let symbol: String
    private var sources: [PublisherLink] {
        var seen = Set<URL>()
        return item["sources"].list.compactMap { PublisherLink($0["url"].string) }
            .filter { seen.insert($0.url).inserted }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            let ticker = item["ticker"].string ?? symbol
            let category = item["category"].string?.capitalized ?? "Analysis"
            MarketLine {
                Kicker(title: [ticker, category].filter { !$0.isEmpty }.joined(separator: " · "), color: Paint.green)
            } detail: {
                if let stamp = item["generatedAt"].string, !stamp.isEmpty {
                    Text(stampText(stamp)).font(.caption).monospacedDigit().foregroundStyle(Paint.muted)
                }
            }
            if let text = item["text"].string {
                Text(verbatim: ResearchCopy.prose(text)).font(.subheadline).lineSpacing(2).textSelection(.enabled)
            } else {
                Caption("The full text isn’t available in this preview.")
            }
            let links = sources
            if !links.isEmpty {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(links) { link in
                        SourceButton(destination: link.url) {
                            Label(link.publisher, systemImage: "arrow.up.right")
                                .font(.footnote.weight(.medium)).foregroundStyle(Paint.violet)
                                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                                .contentShape(Rectangle())
                        }
                    }
                }
            }
            Branch(title: "Details", value: item)
        }.padding(.vertical, 9)
    }
}

private func publicationDate(_ value: Datum, milliseconds: Bool = false) -> String? {
    if let stamp = value.string, !stamp.isEmpty { return stamp }
    guard let number = value.numeric, number > 0 else { return nil }
    let time = milliseconds ? number / 1000 : number
    guard time < 253_402_300_800 else { return nil }
    return Date(timeIntervalSince1970: time).ISO8601Format()
}

private struct PublicationRow: View {
    let row: Datum
    let symbol: String
    let kind: String
    @State private var expanded = false

    private var title: String? {
        [row["cluster"]["title"], row["title"], row["publisher"], row["sourceName"]]
            .compactMap { $0.string?.trimmingCharacters(in: .whitespacesAndNewlines) }
            .first { !$0.isEmpty }.map { ResearchCopy.prose($0) }
    }
    private var byline: String {
        switch row["cluster"]["storySource"].string ?? row["source"].string {
        case "ORIGINAL": return "Editorial story"
        case "AI": return "AI-written story"
        default: return ResearchCopy.prose(row["form"].string ?? row["source"].string ?? "")
        }
    }
    private var stamp: String {
        publicationDate(row["published"]) ?? publicationDate(row["brokeAt"]) ?? row["date"].string ?? row["assembledAt"].string ?? ""
    }
    private var detailPath: String? {
        guard kind == "tickerStories" || kind == "stories",
              let id = row["id"].string,
              id.range(of: #"^[A-Za-z0-9_-]{1,128}$"#, options: .regularExpression) != nil else { return nil }
        let tickers = row["tickers"].list.compactMap(\.string)
        // Public searches can cover multiple companies. Keep requests tied to an explicitly tagged issuer.
        let ticker = kind == "tickerStories" || tickers.contains(symbol) ? symbol : (tickers.first ?? "")
        guard validTicker(ticker), !ticker.contains("/") else { return nil }
        return "stories/" + symbolPath(ticker) + "/" + id
    }
    var body: some View {
        if let link = PublisherLink(row["url"].string, allowHTTP: kind == "feed" || kind == "documents") {
            let label = title ?? link.publisher
            let source = [byline, link.publisher].filter { !$0.isEmpty && $0 != label }.joined(separator: " · ")
            SourceButton(destination: link.url) {
                NewsHeadline(symbol: "", date: stamp, publisher: source, headline: label, opensLink: true)
            }
        } else if let detailPath {
            DisclosureGroup(isExpanded: $expanded) {
                if expanded {
                    let assembled = publicationDate(row["cluster"]["clusteredAt"]) ?? row["assembledAt"].string
                    if let assembled { Caption("Assembled " + stampText(assembled)) }
                    if let count = row["cluster"]["clusterSize"].numeric {
                        Caption(number(count) + (count == 1 ? " source article" : " source articles"))
                    }
                    AnyView(ResourceView(path: detailPath)).padding(.bottom, 12)
                    Branch(title: "Story details", value: row)
                }
            } label: {
                NewsHeadline(symbol: "", date: stamp, publisher: byline, headline: title ?? "Read story")
            }
        } else {
            VStack(alignment: .leading, spacing: 0) {
                NewsHeadline(symbol: "", date: stamp, publisher: byline, headline: title ?? "Publication")
                Caption(ResearchCopy.prose(row["summary"].string ?? "No publisher link available.")).padding(.bottom, 10)
            }.textSelection(.enabled)
        }
    }
}

private struct StoryDetail: View {
    let data: Datum
    private var citations: [String] {
        data["citationLinks"].keys.filter { key in
            key.range(of: #"^doc[0-9]+$"#, options: .regularExpression) != nil &&
            PublisherLink(data["citationLinks"][key].string, allowHTTP: true) != nil
        }.sorted { $0.localizedStandardCompare($1) == .orderedAscending }
    }
    private func passage(_ key: String) -> String? {
        guard let text = data[key].string else { return nil }
        let prose = text.replacingOccurrences(of: #"!\[[^\]]*\]\([^)]*\)"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"\[([^\]]+)\]\([^)]*\)"#, with: "$1", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return prose.isEmpty ? nil : ResearchCopy.prose(prose)
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if data["archived"].raw as? Bool == true { Caption("Archived story") }
            if let summary = passage("summarizedContent") {
                Text(verbatim: summary).font(.subheadline.weight(.medium)).textSelection(.enabled)
            }
            if let narrative = passage("narrativeBody") {
                Text(verbatim: narrative).font(.subheadline).lineSpacing(3).textSelection(.enabled)
            }
            let sources = citations
            if !sources.isEmpty {
                Text("Original sources").font(.subheadline.weight(.medium))
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(sources, id: \.self) { key in
                        if let link = PublisherLink(data["citationLinks"][key].string, allowHTTP: true) {
                            SourceButton(destination: link.url) {
                                HStack {
                                    Text("[" + key + "] " + link.publisher)
                                    Spacer(minLength: 5)
                                    Image(systemName: "arrow.up.right")
                                }.font(.footnote.weight(.medium)).foregroundStyle(Paint.violet)
                            }
                        }
                    }
                }
            } else if passage("summarizedContent") == nil && passage("narrativeBody") == nil {
                Caption("No narrative or original sources were supplied for this story.")
            }
            ForEach(["bullishView", "bearishView"], id: \.self) { key in
                if let text = passage(key) {
                    Kicker(title: key == "bearishView" ? "Bearish perspective" : "Bullish perspective",
                           color: key == "bearishView" ? Paint.loss : Paint.green)
                    Text(verbatim: text).font(.subheadline).textSelection(.enabled)
                }
            }
            let timeline = data["timeline"].list
            if !timeline.isEmpty {
                DisclosureGroup("Updates and corrections") {
                    ForEach(timeline.indices, id: \.self) { index in
                        let change = timeline[index]
                        let stamp = publicationDate(change["publishedAt"], milliseconds: true)
                        Caption(stampText(stamp) + " · " + (change["updateType"].string ?? "Update"))
                        Text(verbatim: ResearchCopy.prose(change["content"].text)).font(.footnote).textSelection(.enabled)
                    }
                }
            }
        }
    }
}

struct PublicTopic: View {
    @EnvironmentObject private var store: Store
    let symbol: String
    @State private var text = ""
    @State private var days = 7
    @State private var kind = "links"
    @State private var publisher = "NEWS"
    @State private var response: Datum?
    @State private var error: String?
    @State private var pending = false
    private var query: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }
    var body: some View {
        Surface {
            Kicker(title: "Search publications",color: Paint.green)
            Picker("Type",selection: $kind) {
                Text("Links").tag("links")
                Text("Stories").tag("stories")
                Text("Channels").tag("feed")
            }.aurynChoice(minimum: 240).disabled(pending)
            if kind == "feed" {
                Picker("Channel",selection: $publisher) {
                    ForEach(["NEWS","REDDIT","X","SUBSTACK","YOUTUBE"],id: \.self) { Text($0).tag($0) }
                }.disabled(pending)
            } else {
                SearchField(term: $text,prompt: "Public topic, such as \(symbol) earnings").disabled(pending)
                    .onSubmit {
                        if (2...240).contains(query.utf16.count) && !pending { Task { await load() } }
                    }
                Picker("Look back",selection: $days) {
                    Text("7 days").tag(7)
                    Text("14 days").tag(14)
                }.aurynChoice(minimum: 159).disabled(pending)
                Caption("Only search public topics. Your query goes to the news provider and counts toward research usage.")
            }
            Button(pending ? "Retrieving…" : kind == "feed" ? "Check channel" : "Find coverage") {
                Task { await load() }
            }.buttonStyle(SolidAction()).disabled(pending || (kind != "feed" && !(2...240).contains(query.utf16.count)))
            if let error { Caption(error) }
            if let response {
                if response["preview"].raw as? Bool == true {
                    Caption(response["previewReason"].string ?? "Partial coverage")
                }
                PublicationList(rows: response["rows"].list, symbol: symbol, kind: kind)
            }
        }.onChange(of: kind + publisher + String(days) + text) { _,_ in response = nil; error = nil }
    }
    @MainActor private func load() async {
        guard !pending else { return }
        pending = true
        defer { pending = false }
        error = nil
        response = nil
        do {
            if kind == "feed" {
                response = try await store.request("publications/" + symbolPath(symbol),["source":publisher])
            } else {
                response = try await store.post("publication-search",["query":query,"kind":kind,"days":days])
            }
        } catch { self.error = failureText(error) }
    }
}

struct EvidenceURL: View {
    let row: Datum
    var body: some View {
        if let link = PublisherLink(row["url"].string) {
            SourceButton(destination: link.url) {
                Label(link.publisher, systemImage: "arrow.up.right")
                    .font(.footnote.weight(.medium)).foregroundStyle(Paint.violet)
            }
        }
    }
}

struct NewsLab: View {
    let symbol: String
    @State private var mode = "Headlines"
    @State private var metric = "mentions"
    @State private var days = "30"
    @State private var dimension = "source"
    @State private var shape = "distribution"
    var body: some View {
        AurynTabs(items: ["Headlines", "Stories", "Pulse", "Search"], selection: $mode)
        switch mode {
        case "Search": PublicTopic(symbol: symbol).id(symbol)
        case "Pulse":
            AuroraPanel(tint: Paint.green) {
                Kicker(title: "Conversation trends",color: Paint.green)
                Picker("Measure",selection: $metric) {
                    Text("Mentions").tag("mentions")
                    Text("Sentiment").tag("sentiment")
                    Text("Composite").tag("sentisense")
                    Text("Share of voice").tag("social_dominance")
                }
                Picker("Period",selection: $days) {
                    Text("30 days").tag("30")
                    Text("90 days").tag("90")
                }.aurynChoice(minimum: 156)
                ResourceView(path: "entity-metric-history/"+symbolPath(symbol),query: ["metric":metric,"days":days])
                    .id(metric+days)
            }
            if ["mentions","sentiment"].contains(metric) {
                Surface {
                    Picker("Group by",selection: $dimension) {
                        ForEach(["source","publisher","type"],id: \.self) { Text(human($0)).tag($0) }
                    }.aurynChoice(minimum: 258)
                    Picker("Breakdown",selection: $shape) {
                        Text("Distribution").tag("distribution")
                        Text("Time slices").tag("slices")
                    }
                    ResourceView(path: "entity-metric-breakdown/"+symbolPath(symbol),
                               query: ["metric":metric,"dimension":dimension,"mode":shape,"days":days])
                        .id(metric+dimension+shape+days)
                }
            }
        case "Stories":
            Surface {
                Text("Stories and sources").font(.headline.weight(.medium))
                Caption("Open a story for the full analysis and available citations.")
                ResourceView(path: "intelligence/" + symbolPath(symbol), query: ["dataset": "tickerStories"])
            }
        default:
            FeedPanel(symbols: [symbol], company: true)
            Surface(inset: 12, gap: 0) {
                SourceLane(title: "Source filings", path: "filings", query: ["symbol": symbol])
            }
        }
    }
}

struct SourcedAnswer: View {
    let answer: Datum
    var body: some View {
        let claims = answer["claims"].list
        let facts = answer["facts"].list
        let sources = answer["sources"].list
        let insights = answer["insights"].list.compactMap(\.string)
        if let pace = answer["paceNote"].string {
            VStack(alignment:.leading,spacing:6) {
                Kicker(title:"AURYN Pace",color:Paint.green)
                Text(pace).font(.body.weight(.medium)).fixedSize(horizontal:false,vertical:true)
                if answer["recordsOnly"].raw as? Bool == true { Caption("AI commentary could not be verified.") }
            }.frame(maxWidth:.infinity,alignment:.leading).padding(14).background(Paint.green.opacity(0.08),in:RoundedRectangle(cornerRadius:14))
        } else if answer["recordsOnly"].raw as? Bool == true {
            if let calculation = answer["calculation"].string {
                Text(calculation).font(.body).fixedSize(horizontal: false, vertical: true)
                Caption("Calculated from the reported figures. AI commentary unavailable.")
            } else if !insights.isEmpty {
                Caption("Only AURYN calculations are available. AI commentary could not be verified.")
            } else if let reason = answer["limitations"].list.first?.string, reason.hasPrefix("The latest quarter lacks") {
                Caption(reason)
            } else { Caption("The AI answer could not be verified. These are source records only.") }
        }
        ForEach(claims.indices, id: \.self) { i in
            let claim = claims[i]
            let ids = claim["evidenceIds"].list.compactMap(\.string)
            let records = sources.filter { ids.contains($0["id"].text) }
            let interpretation = claim["kind"].text == "interpretation"
            VStack(alignment:.leading,spacing:10) {
                if i == 0 || claims[i-1]["kind"].text != claim["kind"].text {
                    Kicker(title: i == 0 ? "In brief" : interpretation ? "Why it matters" : "Key takeaway",color: Paint.green)
                }
                Text(claim["text"].text).font(i == 0 ? .title3.weight(.medium) : .body).lineSpacing(4).fixedSize(horizontal:false,vertical:true).textSelection(.enabled)
                let previous = claims.prefix(i).flatMap { $0["evidenceIds"].list.compactMap(\.string) }
                let figures = records.filter { $0["value"].numeric != nil && !previous.contains($0["id"].text) }.prefix(2)
                ForEach(figures.indices, id: \.self) { j in
                    let row = figures[j]
                    if let v = row["value"].numeric {
                        let label = row["label"].text.components(separatedBy:" · ").first ?? ""
                        let title = label.replacingOccurrences(of:"([a-z])([A-Z])",with:"$1 $2",options:.regularExpression).capitalized
                        let amount = v.formatted(.number.notation(.compactName).precision(.significantDigits(1...4))) + " " + row["unit"].text
                        VStack(alignment:.leading,spacing:2) {
                            ValueLine(title,amount)
                            Text(stampText(row["period"].string)).font(.caption).foregroundStyle(.secondary)
                        }.padding(12).background(Paint.green.opacity(0.07),in:RoundedRectangle(cornerRadius:12))
                    }
                }
            }
        }
        ForEach(insights.indices,id: \.self) { i in
            VStack(alignment:.leading,spacing:5) {
                if i == 0 { Kicker(title:"AURYN calculations",color:Paint.green) }
                Text(insights[i]).font(.subheadline.weight(.medium)).monospacedDigit().lineSpacing(3).fixedSize(horizontal:false,vertical:true)
            }.frame(maxWidth:.infinity,alignment:.leading).padding(12).background(Paint.green.opacity(0.07),in:RoundedRectangle(cornerRadius:12))
        }
        if let stamp = answer["generatedAt"].string { Caption(stampText(stamp)) }
        let evidence = sources.isEmpty ? facts : sources
        if !evidence.isEmpty {
            DisclosureGroup("Sources (\(evidence.count))") {
                ForEach(evidence.indices,id: \.self) { i in
                    if i > 0 { Divider() }
                    citation(evidence[i])
                }
            }.font(.subheadline.weight(.medium))
        }
        if claims.isEmpty && facts.isEmpty && insights.isEmpty && answer["paceNote"].missing { Caption("No supported answer was returned for this question.") }
        let gaps = answer["limitations"].list.compactMap(\.string)
        if !gaps.isEmpty {
            DisclosureGroup("Coverage and limits") {
                ForEach(gaps.indices,id: \.self) { i in Caption(gaps[i]) }
            }
        }
        if let count = answer["publicNewsSearch"]["observations"].numeric { Caption("News results · "+String(Int(count))) }
    }
    @ViewBuilder private func citation(_ record: Datum) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            let metric = record["label"].text.components(separatedBy:" · ").filter { $0 != record["period"].text && $0 != "instant" }.joined(separator:" · ")
            let title = metric.replacingOccurrences(of:"([a-z])([A-Z])",with:"$1 $2",options:.regularExpression).capitalized
            if let value = record["value"].numeric {
                let usd = record["unit"].text == "USD"
                let digits = value.formatted(.number.notation(.compactName).precision(.significantDigits(1...4)))
                ValueLine(title,usd ? "$"+digits : digits+" "+record["unit"].text)
            } else { Text(title).font(.subheadline.weight(.medium)) }
            let dates = [record["period"].string.map { stampText($0) },record["filed"].string.map { "Filed "+stampText($0) }].compactMap { $0 }
            if let passage = record["passage"].string, let link = PublisherLink(record["url"].string) {
                SourceButton(destination: link.url) {
                    NewsHeadline(symbol: "", date: record["period"].string ?? "", publisher: link.publisher,
                                 headline: passage, opensLink: true)
                }
                if let filed = record["filed"].string { Caption("Checked " + stampText(filed)) }
            } else {
                if let passage = record["passage"].string {
                    Text(verbatim: ResearchCopy.prose(passage)).font(.footnote).textSelection(.enabled)
                }
                if !dates.isEmpty { Caption(dates.joined(separator: " · ")) }
                EvidenceURL(row: record)
            }
        }.frame(maxWidth: .infinity,alignment: .leading).padding(.vertical, 6)
    }
}

// Segment values refer to different accounting dimensions. Never sum across
// concepts, reporting periods or currencies, even when the member names match.
private struct SegmentReport: View {
    let records: [Datum]
    let conflicts: Int
    @State private var period = ""
    @State private var exact = false
    @State private var filter = ""

    private struct Dimension: Hashable {
        let axis: String
        let concept: String
        let unit: String
        init(_ row: Datum) {
            axis = row["axis"].string ?? ""
            concept = row["concept"].string ?? ""
            unit = row["unit"].string ?? ""
        }

        var title: String {
            let names = ["Geographic": "Geography", "ProductOrService": "Products and services"]
            return names[axis] ?? (axis.isEmpty ? "Segments" : human(axis))
        }
    }

    private func label(_ raw: String) -> String {
        // A readable label for XBRL tokens. Preserve acronyms and conventional names.
        let name = raw.hasSuffix("Member") && raw.count > 6 ? String(raw.dropLast(6)) : raw
        return ResearchCopy.prose(name.replacingOccurrences(of: "([a-z])([A-Z])", with: "$1 $2", options: .regularExpression))
    }

    private func amount(_ row: Datum) -> String {
        guard let value = row["value"].numeric else { return "—" }
        return exact ? number(value, digits: 6) : figure(value)
    }

    var body: some View {
        let periods = Set(records.compactMap { $0["period"].string }).sorted(by: >)
        let selected = periods.contains(period) ? period : (periods.first ?? "")
        let current = records.filter { $0["period"].string == selected }
        if conflicts > 0 {
            Caption("Excluded conflicting segment figures · \(conflicts)")
        }
        if current.isEmpty {
            Caption("No segment figures were reported for this period.")
        } else {
            toolbar(periods, selected: selected)
            if current.count > 8 || !filter.isEmpty { SearchField(term: $filter, prompt: "Find a segment") }
            breakdown(current)
        }
    }

    private func toolbar(_ dates: [String], selected: String) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack {
                periodControl(dates, selected: selected).fixedSize()
                Spacer(minLength: 8)
                precisionControl.fixedSize()
            }
            VStack(alignment: .leading, spacing: 0) {
                periodControl(dates, selected: selected)
                precisionControl
            }
        }.font(.subheadline.weight(.medium))
    }

    @ViewBuilder private func periodControl(_ dates: [String], selected: String) -> some View {
        if dates.count > 1 {
            Menu {
                ForEach(dates, id: \.self) { date in
                    Button { period = date; filter = "" } label: {
                        if date == selected { Label(stampText(date), systemImage: "checkmark") }
                        else { Text(stampText(date)) }
                    }
                }
            } label: {
                Label(stampText(selected), systemImage: "calendar").frame(minHeight: 44)
            }.accessibilityLabel("Reporting period").accessibilityValue(stampText(selected))
        } else { Caption("Period ending " + stampText(selected)) }
    }

    private var precisionControl: some View {
        Button(exact ? "Compact values" : "Full values") { exact.toggle() }
            .font(.footnote.weight(.medium)).frame(minHeight: 44)
    }

    @ViewBuilder private func breakdown(_ current: [Datum]) -> some View {
        let shown = current.filter { row in
            filter.isEmpty || ["member", "concept", "axis", "unit"].contains {
                label(row[$0].text).localizedCaseInsensitiveContains(filter)
            }
        }
        let groups = Dictionary(grouping: shown, by: { Dimension($0) })
        let order = groups.keys.sorted { a, b in
            (a.axis, a.concept, a.unit) < (b.axis, b.concept, b.unit)
        }
        if order.isEmpty { Caption("No matching segments for this period.") }
        ForEach(order, id: \.self) { dimension in
            let rows = groups[dimension] ?? []
            Surface(inset: 12, gap: 7) {
                Text(dimension.title).font(.subheadline.weight(.medium)).accessibilityAddTraits(.isHeader)
                if !dimension.concept.isEmpty { Caption(label(dimension.concept)) }
                MetricTable(headers: ["Segment", dimension.unit.isEmpty ? "Value" : dimension.unit],
                    rows: rows.map { [label($0["member"].text), amount($0)] })
            }
        }
    }
}

// Named disclosures replace unlabelled cards. Transaction and disclosure
// dates are distinct, and amountRange is always displayed as supplied.
private struct OfficialDisclosures: View {
    let records: [Datum]
    @State private var search = ""
    @State private var limit = 6

    // These are filing calendar days. A midnight timestamp must not
    // turn into the prior day on devices west of UTC.
    private func calendarDay(_ stamp: String?) -> String? {
        guard let stamp else { return nil }
        let day = String(stamp.prefix(10))
        guard day.count == 10, parseStamp(day) != nil else { return nil }
        return day
    }

    private func disclosure(_ row: Datum) -> String {
        calendarDay(row["disclosureDate"].string ?? row["disclosed"].string) ?? ""
    }

    private func matches(_ row: Datum) -> Bool {
        search.isEmpty || row.keys.contains {
            ResearchCopy.show($0, in: row) && row[$0].text.localizedCaseInsensitiveContains(search)
        }
    }

    var body: some View {
        let visible = records.filter(matches).map { (row: $0, filed: disclosure($0)) }
            .sorted { $0.filed > $1.filed }
        if records.isEmpty {
            Caption("No disclosures were returned for this company.")
        } else {
            Caption("Amounts are disclosed ranges. Dates show when the trade was reported.")
            if records.count > 8 || !search.isEmpty {
                SearchField(term: $search, prompt: "Find a member or transaction")
                    .onChange(of: search) { _, _ in limit = 6 }
            }
            if visible.isEmpty { Caption("No matching disclosures.") }
            else {
                Surface(inset: 12, gap: 5) {
                    ForEach(0..<min(limit, visible.count), id: \.self) { i in
                        if i > 0 { Divider() }
                        entry(visible[i].row, filed: visible[i].filed)
                    }
                    if visible.count > limit {
                        Button("Show more disclosures") { limit += 12 }.frame(minHeight: 44)
                    }
                }.id(search)
            }
        }
    }

    private func entry(_ row: Datum, filed: String) -> some View {
        let who = row["politicianName"].string ?? row["member"].string ?? "Name unavailable"
        let action = row["transactionType"].string ?? row["action"].string
        let traded = calendarDay(row["transactionDate"].string ?? row["traded"].string)
        let range = row["amountRange"].string
        let summary = [action, range, filed.isEmpty ? nil : stampText(filed)].compactMap { $0 }
        let other = reportFields(row, omitting: [
            "politicianName", "member", "transactionType", "action", "transactionDate", "traded",
            "disclosureDate", "disclosed", "chamber", "owner", "assetDescription", "id", "symbol", "amountRange"
        ])
        return DisclosureGroup {
            if let chamber = row["chamber"].string { ValueLine("Chamber", chamber.capitalized) }
            if let traded { ValueLine("Traded", stampText(traded)) }
            if let owner = row["owner"].string { ValueLine("Owner", owner) }
            if let asset = row["assetDescription"].string, !asset.isEmpty { Caption(ResearchCopy.prose(asset)) }
            if !other.keys.isEmpty { DetailTree(value: other) }
        } label: {
            VStack(alignment: .leading, spacing: 3) {
                Text(verbatim: ResearchCopy.prose(who)).font(.subheadline.weight(.medium)).foregroundStyle(Paint.ink)
                if !summary.isEmpty { Caption(ResearchCopy.prose(summary.joined(separator: " · "))) }
            }.frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                .contentShape(Rectangle()).accessibilityElement(children: .combine)
        }.padding(.vertical, 3)
    }
}

private func reportFields(_ row: Datum, omitting keys: [String]) -> Datum {
    var rest: [String: Any] = [:]
    for key in row.keys where !keys.contains(key) && ResearchCopy.show(key, in: row) {
        rest[key] = ResearchCopy.modelField(key, in: row).raw
    }
    return Datum(rest)
}

private struct CompanySupplement: View {
    let data: Datum
    @State private var filingLimit = 8
    @State private var expanded = false
    private var earnings: [Datum] {
        data["earnings"].list.filter { row in
            ["epsActual", "epsEstimate", "revenueActual", "revenueEstimate"].contains { row[$0].numeric != nil }
        }
    }

    var body: some View {
        let profile = reportFields(data["profile"], omitting: ["logo", "symbol", "retrievedAt"])
        let trades = data["insiders"].list.filter { ResearchCopy.hasContent($0) }
        let results = earnings
        let extra = reportFields(data, omitting: ["profile", "earnings", "insiders", "issues", "symbol", "retrievedAt", "source"])
        if !data["issues"].list.isEmpty { Caption("Some company information could not be retrieved.") }
        if profile.keys.isEmpty && results.isEmpty && trades.isEmpty && extra.keys.isEmpty {
            Caption("No additional company details are available.")
        } else {
            if !profile.keys.isEmpty {
                Surface {
                    if let name = profile["name"].string {
                        Text(verbatim: ResearchCopy.prose(name)).font(.subheadline.weight(.medium))
                    }
                    let fields = reportFields(profile, omitting: ["name"])
                    if !fields.keys.isEmpty { DetailTree(value: fields) }
                }
            }
            if !results.isEmpty { earningsTable(results) }
            if !trades.isEmpty {
                Surface {
                    DisclosureGroup("Insider filings (\(trades.count))") {
                        ForEach(0..<min(trades.count, filingLimit), id: \.self) { i in
                            if i > 0 { Divider() }
                            if InsiderFiling.recognizes(trades[i], dataset: "insiders") {
                                InsiderFiling(row: trades[i])
                            } else { DetailTree(value: trades[i]) }
                        }
                        if trades.count > filingLimit {
                            Button("Show more filings") { filingLimit += 12 }.frame(minHeight: 44)
                        }
                    }
                }
            }
            if !extra.keys.isEmpty { Branch(title: "Additional company information", value: extra) }
        }
    }

    private func reportDate(_ row: Datum) -> String {
        let date = stampText(row["date"].string)
        guard let hour = row["hour"].string, !hour.isEmpty else { return date }
        return date + " · " + ResearchCopy.prose(hour)
    }

    private func earningsTable(_ rows: [Datum]) -> some View {
        let visible = rows.prefix(expanded ? rows.count : 4)
        return Surface(inset: 12, gap: 6) {
            Text("Earnings reports").font(.subheadline.weight(.medium))
            if rows.contains(where: { $0["epsActual"].numeric != nil || $0["epsEstimate"].numeric != nil }) {
                MetricTable(headers: ["Report date", "EPS", "Estimate"], rows: visible.map { row in
                    [reportDate(row), figure(row["epsActual"].numeric), figure(row["epsEstimate"].numeric)]
                })
            }
            if rows.contains(where: { $0["revenueActual"].numeric != nil || $0["revenueEstimate"].numeric != nil }) {
                MetricTable(headers: ["Report date", "Revenue", "Estimate"], rows: visible.map { row in
                    [stampText(row["date"].string), figure(row["revenueActual"].numeric), figure(row["revenueEstimate"].numeric)]
                })
            }
            if rows.count > 4 {
                Button(expanded ? "Show fewer reports" : "All \(rows.count) reports") { expanded.toggle() }
                    .frame(minHeight: 44)
            }
        }
    }
}

private struct RecordSummary: View {
    let row: Datum
    let path: String
    let query: [String: String]
    private static let names = [
        "title","displayName","label","insiderName","politicianName","member","filerName","companyName","etfName",
        "name","headline","analyst","analystName","firm","formType","periodLabel","fiscalPeriod","company",
        "segment","product","issuer","assetDescription","ticker","symbol","description"
    ]
    private static let dates = [
        "filedDate","reportDate","date","publishedAt","brokeAt","asOfDate","periodEndDate",
        "snapshotDate","disclosureDate","period","filedAt","expiry"
    ]

    private func field(_ keys: [String]) -> String? {
        keys.first { row[$0].string != nil && ResearchCopy.show($0, in: row) }
    }

    private func amount(_ key: String) -> String {
        guard let value = row[key].numeric else { return row[key].text }
        if abs(value) >= 1_000_000 { return figure(value) }
        return number(value, digits: 6)
    }

    private func numbers(_ keys: [String]) -> some View {
        ForEach(keys, id: \.self) { key in
            ValueLine(human(key), amount(key))
        }
    }

    var body: some View {
        let isCall = row["actionType"].string != nil && row["firm"].string != nil
        let title = field(isCall ? Self.names.filter { $0 != "firm" } : Self.names)
        let when = field(Self.dates)
        let used = shownKeys(title, when)
        return content(title, when, used)
    }

    private func shownKeys(_ title: String?, _ when: String?) -> [String] {
        var used = [title, when].compactMap { $0 }
        if let title, let primary = row[title].string {
            for key in Self.names where row[key].string == primary { used.append(key) }
        }
        if row["summary"].string != nil { used.append("summary") }
        if row["actionType"].string != nil && row["firm"].string != nil {
            used += ["actionType","actionDate","fromGrade","toGrade","firm"]
        }
        if path == "politician-members" && query["q"] != nil && row["urlSlug"].string != nil && row["bioguideId"].string != nil {
            used += ["chamber", "state", "party"]
        }
        return used
    }

    private func content(_ title: String?, _ when: String?, _ used: [String]) -> some View {
        let other = reportFields(row, omitting: used + ["id", "timestamp", "retrievedAt", "urlSlug", "slug", "bioguideId"])
        let keys = other.keys.filter { other[$0].numeric != nil }
        let featured = Array(keys.prefix(3))
        let remainder = reportFields(other, omitting: featured + (PublisherLink(row["url"].string) == nil ? [] : ["url"]))
        return VStack(alignment: .leading, spacing: 6) {
            if let title {
                Text(verbatim: ResearchCopy.prose(row[title].text)).font(.subheadline.weight(.medium))
                    .fixedSize(horizontal: false, vertical: true)
            } else if !row.isGroup {
                Text(verbatim: ResearchCopy.prose(row.text)).font(.subheadline)
            }
            if let when { Caption(stampText(row[when].string)) }
            if let brief = row["summary"].string, brief != title.flatMap({ row[$0].string }),
               ResearchCopy.show("summary", in: row) {
                Text(verbatim: ResearchCopy.prose(brief)).font(.footnote)
            }
            if !featured.isEmpty { numbers(featured) }
            RecordLinks(path: path, query: query, row: row)
            EvidenceURL(row: row)
            if !remainder.keys.isEmpty {
                if title == nil || remainder.keys.count <= 2 { DetailTree(value: remainder) }
                else { Branch(title: "Report details", value: remainder) }
            }
        }.padding(.vertical, 4)
    }
}

// One table per report. Build cells for the visible batch only, and keep exact
// source values in the selected row without rendering a second copy inline.
private struct ReportGrid: View {
    struct Detail: Identifiable {
        let id: Int
        let title: String
        let value: Datum
    }
    let headers: [String]
    let records: [Datum]
    let empty: String
    var details = false
    var sharedContext = false
    var note: ((Datum) -> String?)? = nil
    let cells: (Datum) -> [String]
    @State private var limit = 6
    @State private var selection: Detail?
    @State private var term = ""

    private var filtered: [Datum] {
        let text = term.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return records }
        return records.filter { row in
            guard let fields = row.raw as? [String: Any] else { return false }
            return fields.contains { key, raw in
                let datum = Datum(raw)
                return !datum.isGroup && !datum.missing && datum.text.localizedCaseInsensitiveContains(text)
                    && ResearchCopy.show(key, in: row)
            }
        }
    }

    var body: some View {
        let matches = filtered
        let page = Array(matches.prefix(limit))
        if records.isEmpty { Caption(empty) }
        else {
            if records.count > 12 || !term.isEmpty {
                SearchField(term: $term, prompt: "Search \(records.count) records")
                    .onChange(of: term) { _, _ in limit = 6 }
            }
            if matches.isEmpty { Caption("No matching records.") }
            else {
                Surface(inset: 12, gap: 6) {
                    table(page)
                    if matches.count > limit {
                        Button("Show more (\(matches.count - limit))") { limit += 12 }.frame(minHeight: 44)
                    } else if limit > 6 && matches.count > 6 {
                        Button("Show fewer") { limit = 6 }.frame(minHeight: 44)
                    }
                }
                .sheet(item: $selection) { chosen in
                    NavigationStack {
                        ScrollView {
                            VStack(alignment: .leading, spacing: 10) {
                                DetailTree(value: chosen.value)
                            }.padding().frame(maxWidth: .infinity, alignment: .leading)
                        }.navigationTitle(chosen.title).navigationBarTitleDisplayMode(.inline)
                            .toolbar { CloseButton() }
                    }
                }
            }
        }
    }

    private func table(_ page: [Datum]) -> some View {
        let rows = page.map(cells)
        let notes: [String?] = note.map { describe in page.map(describe) } ?? []
        let select: (Int) -> Void = { i in
            guard page.indices.contains(i) else { return }
            let row = page[i]
            let title = rows[i].first ?? "Report"
            let headingKeys = ["name","title","label","periodLabel"].filter { key in
                guard let label = row[key].string else { return false }
                return ResearchCopy.prose(label) == title
            }
            let value = reportFields(row, omitting: ["symbol","ticker","retrievedAt","id"] + headingKeys)
            // A sparse record still needs content in its detail sheet.
            let fallback = Datum(Dictionary(zip(headers, rows[i]), uniquingKeysWith: { first, _ in first }))
            selection = Detail(id: i, title: title == "—" ? "Report" : title,
                               value: value.keys.isEmpty ? fallback : value)
        }
        let context = sharedContext && notes.count > 1 && notes.allSatisfy { $0 == notes[0] } ? notes[0] : nil
        return VStack(alignment: .leading, spacing: 6) {
            if let context { Caption(context) }
            MetricTable(headers: headers, rows: rows, notes: context == nil ? notes : [],
                        onSelect: details ? select : nil)
        }
    }
}

// Company data is a tagged envelope. Its unrelated collections are empty by
// design, so the selected dataset is authoritative, even for an empty result.
private struct CompanyReport: View {
    let path: String
    let query: [String:String]
    let value: Datum
    @State private var limit = 6
    @State private var product: String?
    @State private var term = ""
    private var symbol: String { query["symbol"] ?? value["symbol"].text }
    private var dataset: String { query["dataset"] ?? "profile" }

    // These fields are filing days. Midnight UTC must not shift to yesterday.
    private func reportDay(_ stamp: String?) -> String {
        guard let stamp, !stamp.isEmpty else { return "—" }
        let prefix = String(stamp.prefix(10))
        return parseStamp(prefix) == nil ? ResearchCopy.prose(stamp) : stampText(prefix)
    }

    var body: some View {
        if path == "company-products" { products }
        else if path == "research-coverage" {
            let covered = value["tickers"].list.contains { $0.string == symbol }
            Caption(covered ? "\(symbol) has operating metrics." : "No operating metrics listed for \(symbol).")
        } else if path == "market-context" { calendar }
        else if path == "company-data" { companyData }
        else if path == "product-entities" { productDetails }
        else if path == "product-app-history" { appHistory }
        else if path.hasPrefix("research-") { companyEvidence }
        else { intelligence }
    }

    @ViewBuilder private var companyEvidence: some View {
        if query["kind"] == "peers" {
            let peers = value["candidates"].list
            if !peers.isEmpty, let category = value["classification"].string {
                Caption("Similar market size · " + ResearchCopy.prose(category))
            }
            ReportGrid(headers: ["Company","Ticker","Market cap"], records: peers,
                       empty: "No comparable companies found for \(symbol).", details: true) { row in
                [ResearchCopy.prose(row["name"].text), row["symbol"].text, figure(row["marketCap"].numeric, "money")]
            }
            if !peers.isEmpty, let note = value["method"].string {
                DisclosureGroup("How peers are selected") { Caption(ResearchCopy.prose(note)) }
            }
        } else if query["kind"] == "clusters" {
            ReportGrid(headers: ["Last buy","Insiders","Shares"], records: value["clusters"].list,
                       empty: "No clusters of insider purchases reported for \(symbol).", details: true) { row in
                [reportDay(row["lastBuyDate"].string), row["insiderCount"].text, figure(row["totalShares"].numeric)]
            }
        } else {
            ReportGrid(headers: ["Period end","Move","Firms"], records: value["moves"].list,
                       empty: "No matching analyst calls for \(symbol).", details: true) { row in
                [reportDay(row["moveEndDate"].string), figure(row["movePct"].numeric, "%"), row["coveringFirms"].text]
            }
        }
    }

    @ViewBuilder private var productDetails: some View {
        let data = value["data"]
        let description = data["description"].string ?? data["about"].string
        let names = [("maker","Maker"),("family","Product family")]
        let facts = names.compactMap { key, label -> [String]? in
            guard let name = data[key]["name"].string else { return nil }
            let ticker = data[key]["ticker"].string ?? data[key]["listing"].string
            return [label, ResearchCopy.prose([name, ticker].compactMap { $0 }.joined(separator: " · "))]
        }
        let metrics = [("mentions","Mentions"),("sentiment","Sentiment"),("score","Composite score")]
        let scores = metrics.compactMap { key, label -> [String]? in
            guard let amount = data["metrics"][key].numeric else { return nil }
            return [label, figure(amount)]
        }
        if let description { Caption(ResearchCopy.prose(description)) }
        if let about = data["about"].string, about != description {
            DisclosureGroup("About the product") { Caption(ResearchCopy.prose(about)) }
        }
        if !facts.isEmpty || !scores.isEmpty { MetricTable(headers: ["Measure","Value"], rows: facts + scores) }
        else if description == nil { Caption("No additional product details.") }
    }

    private var appHistory: some View {
        var day = Date.FormatStyle().month(.abbreviated).day().year()
        day.timeZone = TimeZone(identifier: "America/New_York") ?? .current
        let style = day
        let rows = value["points"].list.filter { $0["timestamp"].numeric != nil && $0["value"].numeric != nil }
        return ReportGrid(headers: ["Date","Mean stars"], records: Array(rows.reversed()),
                          empty: "No written ratings in this period.") { row in
            let date = Date(timeIntervalSince1970: (row["timestamp"].numeric ?? 0) / 1000)
            return [date.formatted(style), figure(row["value"].numeric)]
        }
    }

    @ViewBuilder private var companyData: some View {
        let rows = value[dataset].list
        let currency = value["currency"].string
        switch dataset {
        case "profile":
            let profile = reportFields(value["profile"], omitting: ["logo","symbol","retrievedAt"])
            if profile.keys.isEmpty { Caption("No company profile is available for \(symbol).") }
            else {
                Surface(inset: 12, gap: 8) {
                    if let name = profile["name"].string {
                        Text(verbatim: ResearchCopy.prose(name)).font(.subheadline.weight(.medium))
                    }
                    let fields = reportFields(profile, omitting: ["name","description"])
                    if !fields.keys.isEmpty { DetailTree(value: fields) }
                    if let description = profile["description"].string, !description.isEmpty {
                        DisclosureGroup("Business description") {
                            Text(verbatim: ResearchCopy.prose(description)).font(.subheadline)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
            }
        case "earnings":
            if !rows.isEmpty { Caption(currency.map { "Earnings per share · " + $0 } ?? "Earnings per share") }
            ReportGrid(headers: ["Date","Actual","Estimate"], records: rows,
                       empty: "No earnings reports for \(symbol).", details: true, note: { row in
                row["surprise"].numeric.map { "Surprise " + pct($0) }
            }) { row in
                [reportDay(row["date"].string), figure(row["actual"].numeric), figure(row["estimate"].numeric)]
            }
        case "dividends":
            let amount = currency.map { "Per share · " + $0 } ?? "Per share"
            ReportGrid(headers: ["Ex-date",amount], records: rows, empty: "No dividend payments reported for \(symbol).") { row in
                let paid = row["amount"].numeric.map { number($0, digits: 8) } ?? "Unreported"
                return [reportDay(row["date"].string), paid]
            }
        case "splits":
            ReportGrid(headers: ["Date","Split"], records: rows, empty: "No stock splits reported for \(symbol).") { row in
                let ratio = row["description"].text
                let invalid = ["—", "undefined split", "null split", " split"].contains(ratio)
                return [reportDay(row["date"].string), invalid ? "Unreported" : ResearchCopy.prose(ratio)]
            }
        default:
            ReportGrid(headers: ["Announcement","Date"], records: rows, empty: "No announcements for \(symbol).") { row in
                [ResearchCopy.prose(row["title"].text), reportDay(row["date"].string)]
            }
        }
    }

    private var dividendDays: [String] {
        var seen = Set<String>()
        return value["rows"].list.compactMap { row in
            guard let stamp = row["date"].string, !stamp.isEmpty,
                  seen.insert(String(stamp.prefix(10))).inserted else { return nil }
            return stamp
        }
    }
    @ViewBuilder private var calendar: some View {
        let dates = dividendDays
        if let from = value["from"].string, let to = value["to"].string {
            Caption(reportDay(from) + " – " + reportDay(to))
        }
        if dates.isEmpty { Caption("No dividend dates for \(symbol) in this period.") }
        else {
            ForEach(dates, id: \.self) { date in ValueLine("Dividend date", reportDay(date)) }
            if value["truncated"].raw as? Bool == true { Caption("Partial calendar") }
        }
    }

    private var companyProducts: [Datum] {
        // A cached or mismatched response must never populate another company's disclosures.
        guard let requested = query["symbol"], !requested.isEmpty, value["symbol"].string == requested else { return [] }
        var seen = Set<String>()
        return value["products"].list.filter { row in
            guard let name = row["name"].string, !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                  let handle = row["handle"].string, !handle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            else { return false }
            for key in ["relatedStock", "symbol", "ticker"] where !row[key].missing {
                guard row[key].string == requested else { return false }
            }
            return seen.insert(handle).inserted
        }
    }

    @ViewBuilder private var products: some View {
        let all = companyProducts
        let matches = all.filter { term.isEmpty || $0["name"].text.localizedCaseInsensitiveContains(term) ||
            $0["category"].text.localizedCaseInsensitiveContains(term) }
        if all.isEmpty { Caption("No verified products or services for \(symbol).") }
        else {
            if all.count > 8 || !term.isEmpty {
                SearchField(term: $term, prompt: "Search products")
                    .onChange(of: term) { _, _ in limit = 6; product = nil }
            }
            if matches.isEmpty { Caption("No matching products.") }
            else {
                Surface(inset: 12, gap: 4) {
                    ForEach(0..<min(matches.count, limit), id: \.self) { index in
                        if index > 0 { Divider() }
                        productRow(matches[index]).id(matches[index]["handle"].text)
                    }
                    if matches.count > limit { Button("Show more products") { limit += 12 }.frame(minHeight: 44) }
                }
                if value["truncated"].raw as? Bool == true || (value["omittedHandles"].numeric ?? 0) > 0 {
                    Caption("Partial product coverage")
                }
            }
        }
    }

    private func productRow(_ row: Datum) -> some View {
        let handle = row["handle"].text
        let selected = Binding(get: { product == handle }, set: { product = $0 ? handle : nil })
        return DisclosureGroup(isExpanded: selected) {
            if product == handle {
                AnyView(ResourceView(path: "product-entities", query: ["mode":"detail","value":handle]))
                if row["trackedApp"].raw as? Bool == true {
                    AnyView(SourceLane(title: "App ratings · 30 days", path: "product-app-history",
                                       query: ["handle":handle,"metric":"app_rating","days":"30"]))
                }
            }
        } label: {
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: ResearchCopy.prose(row["name"].text)).font(.subheadline.weight(.medium))
                    .foregroundStyle(Paint.ink).fixedSize(horizontal: false, vertical: true)
                if let category = row["category"].string, !category.isEmpty,
                   category.caseInsensitiveCompare(row["name"].text) != .orderedSame {
                    Caption(ResearchCopy.prose(category))
                }
            }.frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
        }
    }

    static let supported = ["fundamentalsCurrent","fundamentalsAnnual","fundamentalsQuarterly",
                            "kpis","kpiTypes","etfHoldings","holders","ownershipHistory","shortInterest","shortVolume",
                            "estimates","consensusHistory","earningsReactions"]

    @ViewBuilder private var intelligence: some View {
        let data = value["data"]
        switch dataset {
        case "fundamentalsCurrent": trailing(data)
        case "fundamentalsAnnual","fundamentalsQuarterly": statements(data)
        case "kpis": operatingMetrics(data["kpis"].list)
        case "kpiTypes":
            let definitions = data.list.isEmpty ? data["results"].list : data.list
            ReportGrid(headers: ["Metric","Category"], records: definitions,
                       empty: "No metric definitions for \(symbol).", details: true) { row in
                [row["name"].text, row["category"].text]
            }
        case "etfHoldings":
            if data["partial"].raw as? Bool == true { Caption("Partial holdings") }
            ReportGrid(headers: ["Holding","Ticker","Weight"], records: data["holdings"].list,
                       empty: "No fund holdings for \(symbol).", details: true) { row in
                [row["name"].text, row["ticker"].text, figure(row["weightPct"].numeric, "%")]
            }
        case "estimates": estimates(data)
        case "consensusHistory":
            ReportGrid(headers: ["Date","Target","Analysts"], records: data["history"].list,
                       empty: "No target history for \(symbol).", details: true, note: { row in
                row["countsObserved"].raw as? Bool == false ? "Prior rating count" : nil
            }) { row in
                [reportDay(row["snapshotDate"].string), figure(row["targetMean"].numeric, "money"), row["numberOfAnalysts"].text]
            }
        case "earningsReactions":
            ReportGrid(headers: ["Report","Next close","Move"], records: data["reactions"].list,
                       empty: "No price reactions reported for \(symbol).", details: true) { row in
                [reportDay(row["reportDate"].string), figure(row["nextClose"].numeric), figure(row["movePct"].numeric, "%")]
            }
        default: ownership(data)
        }
    }

    @ViewBuilder private func trailing(_ data: Datum) -> some View {
        let keys = [("revenueTTM","Revenue",""),("epsTTM","EPS",""),("peTTM","P/E","ratio"),
                    ("psTTM","P/S","ratio"),("quartersIncluded","Quarters covered","")]
        let rows = keys.compactMap { item -> [String]? in
            guard let n = data[item.0].numeric else { return nil }
            return [item.1, figure(n, item.2)]
        }
        if data["available"].raw as? Bool == false || rows.isEmpty {
            Caption("Trailing results are unavailable for \(symbol).")
        } else {
            Surface(inset: 12, gap: 5) {
                if let code = data["reportedCurrency"].string { Caption("Reported in " + code) }
                MetricTable(headers: ["Measure","Value"], rows: rows)
            }
        }
    }

    private func statements(_ data: Datum) -> some View {
        let rows = data["periods"].list.sorted {
            ($0["periodEndDate"].string ?? "") > ($1["periodEndDate"].string ?? "")
        }
        return ReportGrid(headers: ["Period end","Revenue","Net income"], records: rows,
                          empty: "No filed statements for \(symbol).", details: true, sharedContext: true, note: { row in
            let code = row["reportedCurrency"].string ?? data["reportedCurrency"].string
            let months = row["periodMonths"].numeric.map { number($0) + " mo" }
            let labels = [code,months].compactMap { $0 }
            return labels.isEmpty ? nil : labels.joined(separator: " · ")
        }) { row in
            [reportDay(row["periodEndDate"].string), figure(row["revenue"].numeric), figure(row["netIncome"].numeric)]
        }
    }

    @ViewBuilder private func operatingMetrics(_ metrics: [Datum]) -> some View {
        let available = metrics.filter { series in series["values"].list.contains { $0["value"].numeric != nil } }
        if available.isEmpty { Caption("No operating metrics reported for \(symbol).") }
        else {
            ForEach(0..<min(limit, available.count), id: \.self) { i in
                let series = available[i]
                let title = series["name"].string ?? series["id"].string ?? "Operating metric"
                DisclosureGroup {
                    let points = series["values"].list.filter { $0["value"].numeric != nil }
                        .sorted { $0["date"].text > $1["date"].text }
                    ReportGrid(headers: ["Period","Value"], records: points, empty: "No reported values.", note: { point in
                        let estimate = point["isEstimate"].raw as? Bool == true ? "Estimate" : nil
                        let day = point["period"].string == nil ? nil : point["date"].string.map { reportDay($0) }
                        let labels = [day,estimate].compactMap { $0 }
                        return labels.isEmpty ? nil : labels.joined(separator: " · ")
                    }) { point in
                        [point["period"].string ?? reportDay(point["date"].string), figure(point["value"].numeric)]
                    }
                    if let reason = series["discontinuedNote"].string { Caption(ResearchCopy.prose(reason)) }
                    if ResearchCopy.show("sourceRef", in: series) {
                        DetailTree(value: Datum(["sourceRef": series["sourceRef"].raw]))
                    }
                } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: ResearchCopy.prose(title)).font(.subheadline.weight(.medium))
                        let stopped = series["discontinued"].raw as? Bool == true
                        let labels = [series["unit"].string,stopped ? "Discontinued" : nil].compactMap { $0 }
                        if !labels.isEmpty { Caption(labels.joined(separator: " · ")) }
                    }.frame(minHeight: 44)
                }
            }
            if available.count > limit { Button("Show more metrics") { limit += 12 }.frame(minHeight: 44) }
        }
    }

    @ViewBuilder private func estimates(_ data: Datum) -> some View {
        let forecasts = data["estimates"].list
        let actuals = data["surprises"].list.map { row -> Datum in
            let flag = row["surpriseFlag"]
            let withheld = flag.raw as? Bool == true || !(flag.string ?? "").isEmpty || (flag.numeric ?? 0) != 0
            return withheld ? reportFields(row, omitting: ["surprisePct"]) : row
        }
        if forecasts.isEmpty && actuals.isEmpty { Caption("No estimates for \(symbol).") }
        if !forecasts.isEmpty {
            Caption("Mean estimates · USD")
            ReportGrid(headers: ["Period","EPS","Revenue"], records: forecasts,
                       empty: "No estimates.", details: true) { row in
                [row["periodLabel"].string ?? reportDay(row["fiscalPeriodEnd"].string),
                 figure(row["estimateMean"].numeric), figure(row["revenueMean"].numeric)]
            }
        }
        if !actuals.isEmpty {
            DisclosureGroup("Reported earnings") {
                ReportGrid(headers: ["Report","EPS","Surprise"], records: actuals,
                           empty: "No earnings.", details: true) { row in
                    let surprise = figure(row["surprisePct"].numeric, "%")
                    return [reportDay(row["reportDate"].string), figure(row["actualEps"].numeric), surprise]
                }
            }
        }
    }

    @ViewBuilder private func ownership(_ data: Datum) -> some View {
        switch dataset {
        case "holders":
            let holders = data["holders"].list.map { row in
                row["comparisonStatus"].string == "AVAILABLE" ? row :
                    reportFields(row, omitting: ["sharesChange","sharesChangePct","changeType"])
            }
            if let date = data["reportDate"].string { Caption("Reported holdings · " + reportDay(date)) }
            if data["partial"].raw as? Bool == true { Caption("Partial holder list") }
            ReportGrid(headers: ["Institution","Shares","Class %"], records: holders,
                       empty: "No holdings reported for \(symbol).", details: true) { row in
                [row["filerName"].text, figure(row["shares"].numeric), figure(row["pctOfClassOutstanding"].numeric, "%")]
            }
        case "ownershipHistory":
            ReportGrid(headers: ["Period","Holders","Shares"], records: data["quarters"].list,
                       empty: "No institutional history for \(symbol).", details: true) { row in
                [row["label"].string ?? reportDay(row["reportDate"].string),
                 row["holderCount"].text, figure(row["totalInstitutionalShares"].numeric)]
            }
        case "shortInterest":
            ReportGrid(headers: ["Settled","Short interest","Days to cover"], records: data["dataPoints"].list,
                       empty: "No short interest reported for \(symbol).", details: true) { row in
                [reportDay(row["settlementDate"].string),figure(row["shortInterest"].numeric),figure(row["daysToCover"].numeric)]
            }
        default:
            ReportGrid(headers: ["Date","Short volume","Share"], records: data["dataPoints"].list,
                       empty: "No short volume reported for \(symbol).", details: true) { row in
                [reportDay(row["date"].string),figure(row["shortVolume"].numeric),figure(row["shortVolumeRatio"].numeric, "%")]
            }
        }
    }
}

// Keep source records available below the chart or story, including coverage metadata.
struct ResourceSummary: View {
    let path: String
    let query: [String:String]
    let value: Datum
    @State private var term = ""
    @State private var limit = 12
    private var companyReport: Bool {
        if path == "company-data" || path == "company-products" { return true }
        if path == "product-entities" && query["mode"] == "detail" { return true }
        if path == "product-app-history" && query["metric"] == "app_rating" { return true }
        if path.hasPrefix("research-context/") && query["kind"] == "peers" { return true }
        if path.hasPrefix("research-evidence/") { return true }
        if path == "market-context" && query["kind"] == "dividends" { return true }
        if path == "research-coverage" && query["kind"] == "kpis" && query["symbol"] != nil { return true }
        return path.hasPrefix("intelligence/") && CompanyReport.supported.contains(query["dataset"] ?? "")
    }
    private var rows: [Datum] {
        if query["dataset"] == "analystCoverage" {
            let analysts = value["data"]["coverage"].list.flatMap { $0["analysts"].list }
            if !analysts.isEmpty { return analysts }
        }
        for key in ["data","rows","items","results","institutions","members","events","records","articles","positions","stories","sectors"] {
            let items = value[key].list
            if !items.isEmpty { return items }
            let nested = value["data"][key].list
            if !nested.isEmpty { return nested }
        }
        return value.list
    }
    private func nextQuery(_ offset: Int) -> [String:String] {
        var next = query
        next["offset"] = String(offset)
        if path == "institution-directory" {
            let key = query["cik"] == nil ? "quarter" : "reportDate"
            next[key] = value[key].string
        }
        return next
    }
    private func matches(_ row: Datum) -> Bool {
        if term.isEmpty { return true }
        if let value = row.string { return value.localizedCaseInsensitiveContains(term) }
        if InsiderFiling.recognizes(row, dataset: query["dataset"]) { return InsiderFiling.matches(row, term: term) }
        return row.keys.contains { key in
            !row[key].isGroup && ResearchCopy.show(key, in: row) && row[key].text.localizedCaseInsensitiveContains(term)
        }
    }
    var body: some View {
        if path == "pace-record" && value["status"].string == "publication-disabled" {
            Caption("There are no published readings. Open a company in Research to see its monthly Pace history.")
        } else if let reason = ResearchCopy.unavailable(value) {
            Label(reason,systemImage:"info.circle").font(.subheadline).foregroundStyle(Paint.muted)
        } else {
            let insight = path == "stock-insights" || path == "market-insights"
            if ResearchCopy.preview(value) || (insight && value["preview"].raw as? Bool == true) {
                let reason = value["previewReason"].string?.trimmingCharacters(in: .whitespacesAndNewlines)
                if let reason, !reason.isEmpty { Caption(ResearchCopy.prose(reason)) }
                else { Caption("Preview · Partial coverage") }
            }
            if !value["commercialDisplay"].missing, let time = value["asOf"].string ?? value["retrievedAt"].string {
                Caption((value["asOf"].missing ? "Retrieved " : "As of ") + stampText(time))
            }
            content
        }
    }
    @ViewBuilder private var content: some View {
        let records = companyReport ? [] : rows
        let data = value["data"]
        if path == "billing" {
            let sub = value["subscription"]
            if sub.missing { Caption("No paid subscription on file. Any trial or owner access is shown above.") }
            else {
                ValueLine("Status", sub["status"].text.capitalized)
                if let end = sub["paid_until"].string { ValueLine("Paid through", stampText(end)) }
                if sub["cancel_at_period_end"].raw as? Bool == true { Caption("Renewal is off.") }
            }
        } else if companyReport {
            CompanyReport(path: path, query: query, value: value)
        } else if query["kind"] == "segments" {
            SegmentReport(records: records, conflicts: Int(exactly: value["conflicts"].numeric ?? 0) ?? 0)
        } else if query["dataset"] == "politicians" || path == "congress" {
            OfficialDisclosures(records: records)
        } else if path.hasPrefix("enrichment/") {
            CompanySupplement(data: value)
        } else if path == "market-context", query["kind"] == "treasury", !records.isEmpty {
            TreasuryShape(records: records,value:value)
        } else if path == "filings" {
            if !value["issues"].list.isEmpty { Caption("Some filings couldn’t be checked.") }
            if value["filings"].list.isEmpty { Caption("No filings returned for this company.") }
            else { PublicationList(rows: value["filings"].list, symbol: query["symbol"] ?? "", kind: "filings") }
        } else if query["dataset"] == "tickerStories" {
            let symbol = path.components(separatedBy: "/").last ?? ""
            PublicationList(rows: records, symbol: symbol, kind: "tickerStories")
        } else if query["dataset"] == "documents" {
            let symbol = path.components(separatedBy: "/").last ?? ""
            PublicationList(rows: data["documents"].list, symbol: symbol, kind: "documents")
        } else if path == "stock-insights" || path == "market-insights" {
            PublicationList(rows: records, symbol: query["symbol"] ?? "", kind: "insights")
        } else if path.hasPrefix("stories/") {
            StoryDetail(data: data)
            Branch(title: "Source records", value: value)
        } else if path.hasPrefix("entity-metric-history/") {
            let points = value["points"].list.compactMap { p -> StudyPoint? in
                guard let date = p["at"].string, let n = p["value"].numeric else { return nil }
                return StudyPoint(date:date,value:n)
            }
            let units = ["mentions":"Daily count","sentiment":"Polarity from −1 to +1","sentisense":"Composite score","social_dominance":"Fraction of public discussion"]
            let key = value["metric"].text
            MeasureGrid(metrics: [Measure(label:human(key),unit:"",currency:"",help:units[key] ?? "",series:points)])
            Branch(title: "Daily records",value: value)
        } else if !records.isEmpty {
            let visible = term.isEmpty ? records : records.filter(matches)
            if records.count > 8 || !term.isEmpty {
                SearchField(term: $term, prompt: "Find in \(records.count) results")
                    .onChange(of: term) { _, _ in limit = 12 }
            }
            if visible.isEmpty { Caption("No matching records.") }
            else {
                Surface(inset: 12, gap: 7) {
                    ForEach(0..<min(visible.count,limit),id: \.self) { i in
                        if i > 0 { Divider() }
                        if InsiderFiling.recognizes(visible[i], dataset: query["dataset"]) {
                            InsiderFiling(row: visible[i])
                        } else {
                            RecordSummary(row: visible[i], path: path, query: query)
                        }
                    }
                    if visible.count > limit { Button("Show more results") { limit += 16 }.frame(minHeight:44) }
                }.id(term)
            }
            if value["canNext"].raw as? Bool == true,
               ["analyst-market-activity","politician-activity","politician-members","analyst-person","institution-directory"].contains(path) {
                let offset = (Int(query["offset"] ?? "0") ?? 0) + (path == "analyst-person" ? 25 : 50)
                AnyView(SourceLane(title:"Next page",path:path,query:nextQuery(offset))).id(offset)
            }
            let extra = supplemental
            if !extra.keys.isEmpty { Branch(title:"Report context", value:extra) }
        } else if !value["commercialDisplay"].missing {
            if data.missing || (data.isGroup && data.keys.isEmpty && data.list.isEmpty) { Caption("No records for this period.") }
            else { DetailTree(value:data) }
        } else { DetailTree(value:value) }
    }
    private var supplemental: Datum {
        var extra: [String:Any] = [:]
        for key in value.keys where ResearchCopy.show(key,in:value) {
            if ["asOf","retrievedAt","canNext","offset","limit","page","symbol","ticker","kind","observedAt","totalCount"].contains(key) { continue }
            if value[key].raw is [Any] && ["data","rows","items","results","institutions","members","events","records","articles","positions","stories","sectors"].contains(key) { continue }
            if key == "data" && value[key].isGroup {
                var context: [String:Any] = [:]
                for field in value[key].keys where ResearchCopy.show(field,in:value[key]) {
                    if ["retrievedAt", "symbol", "ticker", "totalCount"].contains(field) { continue }
                    // The analysts are already listed above. Retain any group-level
                    // coverage dates and totals without duplicating every record.
                    if field == "coverage" && query["dataset"] == "analystCoverage" {
                        let groups = value[key][field].list
                        if groups.contains(where: { !$0["analysts"].list.isEmpty }) {
                            let metadata = groups.map { reportFields($0, omitting: ["analysts"]) }
                                .filter { !$0.keys.isEmpty }
                            if !metadata.isEmpty { context[field] = metadata.map(\.raw) }
                            continue
                        }
                    }
                    if !["rows","items","results","institutions","members","events","records","articles","positions","stories","sectors"].contains(field) {
                        context[field] = value[key][field].raw
                    }
                }
                if !context.isEmpty { extra["context"] = context }
            } else { extra[key] = value[key].raw }
        }
        return Datum(extra)
    }
}

struct RadarEvidence: View {
    let access: Access
    @State private var selected = ""
    @State private var days = "7"
    @State private var category = "Funds"
    @State private var term = ""
    @State private var search: String?
    @State private var window = "30"
    private var topics: [String] {
        var items: [String] = []
        if access.features.news == true { items.append("Calendar") }
        if access.features.analysts == true { items.append("Ratings") }
        if access.features.advanced == true { items += ["Ownership", "Directory"] }
        return items
    }
    private func icon(_ name: String) -> String {
        switch name {
        case "Calendar": return "calendar"
        case "Ratings": return "chart.line.uptrend.xyaxis"
        case "Ownership": return "building.columns"
        default: return "person.text.rectangle"
        }
    }
    var body: some View {
        if let first = topics.first {
            let current = selected.isEmpty ? first : selected
            SectionTitle("Market research")
            ResearchColumns {
                ForEach(topics, id: \.self) { item in
                    Button { selected = item } label: {
                        HStack(spacing: 7) {
                            Image(systemName: icon(item)).foregroundStyle(current == item ? .white : Paint.green)
                            Text(item).font(.subheadline.weight(.medium))
                        }.padding(.horizontal, 6).frame(maxWidth: .infinity, minHeight: 46)
                        .foregroundStyle(current == item ? Color.white : Color.primary)
                        .background(current == item ? Paint.violet : Paint.green.opacity(0.08), in: RoundedRectangle(cornerRadius: 13))
                    }.buttonStyle(.plain).accessibilityAddTraits(item == current ? .isSelected : [])
                }
            }
            Surface {
                switch current {
                case "Calendar":
                    Picker("Look ahead", selection: $days) {
                        Text("Next 7 days").tag("7")
                        Text("Next 30 days").tag("30")
                    }.aurynChoice(minimum: 243)
                    ReportSwitch(heading:"Upcoming events",items:[
                        ReportItem("IPOs","corporate-calendar",["kind":"ipos","days":days]),
                        ReportItem("Splits","corporate-calendar",["kind":"splits","days":days]),
                        ReportItem("Economy · 7d","market-context",["kind":"economy"]),
                        ReportItem("Treasuries","market-context",["kind":"treasury"])
                    ])
                case "Ratings":
                    Picker("Activity window",selection:$window) {
                        ForEach(["7","30","90"],id: \.self) { Text($0 + " days").tag($0) }
                    }.aurynChoice(minimum: 228)
                    ReportSwitch(heading:"Ratings",items:[
                        ReportItem("Changes","analyst-market-activity",["days":window,"mode":"changes","offset":"0"]),
                        ReportItem("All calls","analyst-market-activity",["days":window,"mode":"all","offset":"0"])
                    ])
                case "Ownership":
                    ReportSwitch(heading:"Institutional activity",items:[
                        ReportItem("Flows","institutional-flows"),
                        ReportItem("Activists","institutional-activists"),
                        ReportItem("Bonds","institution-quarterly",["view":"bonds"]),
                        ReportItem("Options","institution-quarterly",["view":"options"]),
                        ReportItem("Congress · 90d","politician-activity",["days":"90","offset":"0"])
                    ])
                default:
                    Picker("Search group",selection:$category) {
                        Text("Funds").tag("Funds")
                        Text("Congress").tag("Congress")
                        Text("Products").tag("Products")
                    }.aurynChoice(minimum: 261).onChange(of: category) { _,_ in search = nil; term = "" }
                    SearchField(term:$term,prompt: category == "Funds" ? "Institution name" : category == "Congress" ? "Member name" : "Product or app")
                    let cleaned = term.trimmingCharacters(in: .whitespacesAndNewlines)
                    Button("Find matches",systemImage:"magnifyingglass") { search = cleaned }
                        .buttonStyle(SolidAction()).disabled(!(2...100).contains(cleaned.count))
                    if let search {
                        if category == "Funds" { ResourceView(path:"institution-directory",query:["q":search]) }
                        else if category == "Congress" { ResourceView(path:"politician-members",query:["q":search,"offset":"0"]) }
                        else { ResourceView(path:"product-entities",query:["mode":"search","value":search]) }
                    }
                }
            }.id(current)
            if access.features.advanced == true && access.features.overview == true {
                Surface(gap:3) {
                    SourceLane(title:"Screening metrics",path:"screener-catalog",query:["kind":"fields"])
                    Divider()
                    SourceLane(title:"Predefined screens",path:"screener-catalog",query:["kind":"screens"])
                }
            }
        }
    }
}

private struct TreasuryShape: View {
    let records: [Datum]
    let value: Datum
    var body: some View {
        ValueLine("10Y minus 2Y", figure(value["spread10y2y"].numeric) + " pp")
        Caption(value["date"].text + " · US Treasury yields")
        Chart {
            ForEach(records.indices,id:\.self) { i in
                if let rate = records[i]["rate"].numeric {
                    LineMark(x:.value("Maturity", records[i]["tenor"].text),y:.value("Yield",rate))
                        .foregroundStyle(Paint.green).symbol(.circle)
                }
            }
        }.frame(height:156)
        ResearchColumns(minimum: 84) {
            ForEach(records.indices,id:\.self) { i in
                Readout(name:records[i]["tenor"].text,value:figure(records[i]["rate"].numeric,"%"))
            }
        }
    }
}

private struct RecordLinks: View {
    let path: String
    let query: [String:String]
    let row: Datum
    var body: some View {
        if path == "politician-members", query["q"] != nil,
           let slug = row["urlSlug"].string, let id = row["bioguideId"].string {
            Caption([row["chamber"].string,row["state"].string,row["party"].string].compactMap{$0}.joined(separator:" · "))
            AnyView(SourceLane(title:"Disclosed trades",path:path,query:["slug":slug,"bioguideId":id,"offset":"0"])).id(id)
        } else if path == "institution-directory",query["cik"] == nil, let cik = row["cik"].string {
            AnyView(SourceLane(title:"Reported holdings",path:path,query:["cik":cik])).id(cik)
            if cik.range(of: #"^[0-9]{1,10}$"#, options:.regularExpression) != nil {
                AnyView(SourceLane(title:"Fund profile",path:"institution/" + cik,query:["view":"profile"])).id("fund"+cik)
                AnyView(SourceLane(title:"Quarterly history",path:"institution/" + cik,query:["view":"history"])).id("period"+cik)
            }
        } else if path == "product-entities",query["mode"] == "search", let handle = row["handle"].string {
            AnyView(SourceLane(title:"Product detail",path:path,query:["mode":"detail","value":handle])).id(handle)
            AnyView(SourceLane(title:"App ratings · 30 days",path:"product-app-history",query:["handle":handle,"metric":"app_rating","days":"30"])).id("app"+handle)
        } else if query["dataset"] == "analystCoverage",let slug = row["slug"].string {
            AnyView(SourceLane(title:"Profile",path:"analyst-person",query:["slug":slug,"mode":"profile"])).id(slug)
            AnyView(SourceLane(title:"Rating history",path:"analyst-person",query:["slug":slug,"mode":"calls","offset":"0"])).id("calls"+slug)
        } else if let action = row["actionType"].string,let firm = row["firm"].string {
            Kicker(title: action + " · " + row["actionDate"].text,color:action == "UPGRADE" ? Paint.green : Paint.violet)
            ValueLine(firm,[row["fromGrade"].string,row["toGrade"].string].compactMap{$0}.joined(separator:" → "))
        }
    }
}
