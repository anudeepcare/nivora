import SwiftUI
import Charts

struct SignalStudio: View {
    let study: CompanyStudy
    let expanded: Bool
    @State private var group = "Trend"
    private struct Signal: Identifiable {
        let source: String
        let key: String
        let name: String
        let unit: String
        var id: String { source + key }
        init(_ source: String, _ key: String, _ name: String, _ unit: String = "") {
            self.source = source
            self.key = key
            self.name = name
            self.unit = unit
        }
    }
    private var list: [Signal] {
        switch group {
        case "Risk":
            return [Signal("professional","var95","Daily VaR · 95%","%"),Signal("professional","es95","Tail loss · 95%","%"),
                    Signal("professional","var99","Daily VaR · 99%","%"),Signal("professional","es99","Tail loss · 99%","%"),
                    Signal("professional","currentDrawdown","Drawdown","%"),Signal("professional","drawdownSessions","Sessions since peak"),
                    Signal("professional","gapFrequency","Gaps over 3%","%"),Signal("professional","gapFill","Gap fills","%"),
                    Signal("professional","worstDay","Worst day","%"),Signal("professional","bestDay","Best day","%"),
                    Signal("professional","skew","Skew"),Signal("professional","kurtosis","Excess kurtosis")]
        case "Flow":
            return [Signal("technical","mfi","Money flow index"),Signal("expanded","obv","On-balance volume"),
                    Signal("professional","cmf","Chaikin money flow"),Signal("advanced","relativeVolume","Relative volume","ratio"),
                    Signal("advanced","vwap","Anchored VWAP","money"),Signal("advanced","averageDollarVolume","Daily turnover","money")]
        default:
            var result = [Signal("technical","cci","Commodity channel"),Signal("technical","williamsR","Williams %R"),
                          Signal("technical","mfi","Money flow index"),Signal("technical","efficiency","Efficiency")]
            if expanded {
                result += [Signal("expanded","adx","Trend strength · ADX"),Signal("professional","z20","20-day z-score"),
                           Signal("expanded","plusDI","Positive DI"),Signal("expanded","minusDI","Negative DI"),
                           Signal("professional","upPct20","Up days · 20","%"),Signal("professional","upPct60","Up days · 60","%"),
                           Signal("expanded","stochasticK","Stochastic %K"),Signal("expanded","stochasticD","Stochastic %D")]
            }
            return result
        }
    }
    var body: some View {
        let rows = list
        let ink = group == "Trend" ? Paint.violet : group == "Risk" ? Paint.amber : Paint.green
        if expanded {
            Picker("Indicator family", selection: $group) {
                ForEach(["Trend","Risk","Flow"], id: \.self) { Text($0).tag($0) }
            }.pickerStyle(.segmented)
        }
        ResearchColumns {
            ForEach(rows) { row in
                let n = study.model[row.source][row.key].numeric
                StudyTile(title: row.name, value: figure(n,row.unit,study.currency), ink: n == nil ? .secondary : ink)
            }
        }
        if group == "Risk" {
            Caption("VaR is a historical loss threshold. Tail loss averages observations beyond the threshold. A dash means the history is too short or unavailable.")
        } else if group == "Flow" {
            Caption("VWAP start · " + stampText(study.model["advanced"]["anchorDate"].string))
        } else { Caption("Last completed session · " + stampText(study.model["technical"]["asOf"].string)) }
    }
}

struct TrendLog: View {
    let study: CompanyStudy
    @State private var count = 5
    var body: some View {
        let rows = Array(study.model["markers"].list.reversed())
        if !rows.isEmpty {
            SectionTitle("Trend changes")
            Surface(gap: 9) {
                ForEach(0..<min(rows.count,count), id: \.self) { i in
                    let row = rows[i]
                    if i > 0 { Divider() }
                    HStack(alignment: .top,spacing: 10) {
                        Image(systemName: "diamond.fill").font(.caption2).foregroundStyle(Paint.violet).padding(.top,4)
                        VStack(alignment: .leading, spacing: 5) {
                            Text(row["label"].text).font(.subheadline.bold())
                            Caption(stampText(row["time"].string))
                            ResearchColumns(minimum: 112) {
                                Readout(name: "Close", value: figure(row["price"].numeric,"money",study.currency))
                                Readout(name: "Invalidation", value: figure(row["invalidation"].numeric,"money",study.currency), color: Paint.amber)
                            }
                        }
                    }
                }
                if rows.count > count { Button("Earlier changes") { count += 10 }.frame(minHeight: 44) }
            }
        }
    }
}

struct EarningsBridge: View {
    let evidence: Datum
    @State private var cursor: Int?
    @State private var frequency = "All"
    private var earnings: [Datum] {
        let items = evidence["earnings"].list.filter { $0["actual"].numeric != nil && $0["estimate"].numeric != nil }
        return Array(items.sorted { $0["date"].text < $1["date"].text }.suffix(12))
    }
    var body: some View {
        let rows = earnings
        if let last = rows.indices.last {
            let selected = cursor.flatMap { rows.indices.contains($0) ? $0 : nil } ?? last
            let item = rows[selected]
            Surface {
                Kicker(title: "Earnings per share", color: Paint.green)
                ValueLine(item["period"].text,stampText(item["date"].string))
                ResearchColumns(minimum: 86) {
                    Readout(name: "Actual", value: figure(item["actual"].numeric), color: Paint.green)
                    Readout(name: "Estimate", value: figure(item["estimate"].numeric), color: Paint.violet)
                    Readout(name: "Surprise", value: figure(item["surprise"].numeric,"%"))
                }
                Chart {
                    ForEach(rows.indices,id: \.self) { i in
                        if let actual = rows[i]["actual"].numeric, let estimate = rows[i]["estimate"].numeric {
                            BarMark(x: .value("Period",i),y: .value("Actual",actual),width: .ratio(0.54))
                                .foregroundStyle(Paint.green.opacity(selected == i ? 1 : 0.45))
                            PointMark(x: .value("Period",i),y: .value("Estimate",estimate))
                                .symbol(.diamond).foregroundStyle(Paint.violet).symbolSize(55)
                        }
                    }
                }.chartXAxis(.hidden).chartXSelection(value: $cursor).frame(height: 142)
                Caption("Bars show reported EPS. Diamonds show estimates. Select a period to inspect the figures.")
            }
        }
        let forecasts = evidence["estimates"].list
        if !forecasts.isEmpty {
            let options = ["All"] + Set(forecasts.compactMap { $0["frequency"].string }).sorted()
            let filtered = forecasts.filter { frequency == "All" || $0["frequency"].text == frequency }
            HStack {
                SectionTitle("Street estimates")
                Spacer()
                Picker("Frequency", selection: $frequency) {
                    ForEach(options, id: \.self) { Text(human($0)).tag($0) }
                }
            }
            ForEach(filtered.indices,id: \.self) { i in
                let record = filtered[i]
                Surface {
                    let unit = record["currency"].string ?? evidence["reportingCurrency"].string
                    ValueLine(record["period"].text,record["analysts"].text + " analysts")
                    ResearchColumns(minimum: 121) {
                        ForEach(["revenue","eps"],id: \.self) { k in
                            let label = k == "eps" ? "EPS" : "Revenue"
                            let amount = figure(record[k].numeric,unit == nil ? "" : "money",unit ?? "USD")
                            let band = figure(record[k + "Low"].numeric) + " – " + figure(record[k + "High"].numeric)
                            StudyTile(title: label, value: amount, ink: k == "eps" ? Paint.violet : Paint.green, detail: band)
                        }
                    }
                    Caption(record["frequency"].text + " · " + stampText(record["date"].string))
                }
            }
        }
    }
}

struct OwnershipBoard: View {
    let input: Datum
    @State private var mode = "Held"
    @State private var term = ""
    @State private var showing = 8
    private var funds: [Datum] {
        let filtered = input["holders"].list.filter { term.isEmpty || $0["name"].text.localizedCaseInsensitiveContains(term) }
        return filtered.sorted { lhs, rhs in
            if mode == "Change" { return abs(lhs["change"].numeric ?? 0) > abs(rhs["change"].numeric ?? 0) }
            return (lhs["shares"].numeric ?? 0) > (rhs["shares"].numeric ?? 0)
        }
    }
    var body: some View {
        let ownership = input["ownership"]
        let funds = self.funds
        let trades = input["insiders"].list.sorted { $0["date"].text > $1["date"].text }
        if !ownership.missing {
            AuroraPanel(tint: Paint.green) {
                Kicker(title: "Ownership mix", color: Paint.green)
                ResearchColumns(minimum: 121) {
                    Readout(name: "Institutions", value: figure(ownership["institutions"].numeric,"%"), color: Paint.green)
                    Readout(name: "Insiders",value: figure(ownership["insiders"].numeric,"%"), color: Paint.violet)
                    Readout(name: "Float",value: figure(ownership["float"].numeric))
                    Readout(name: "Outstanding",value: figure(ownership["outstanding"].numeric))
                }
                Caption("Reporting dates can differ. Holdings may overlap.")
            }
        }
        SectionTitle("Reported positions")
        Picker("Rank by", selection: $mode) {
            Text("Shares").tag("Held")
            Text("Change").tag("Change")
            Text("Insiders").tag("Trades")
        }.pickerStyle(.segmented).onChange(of: mode) { _,_ in showing = 8 }
        if mode == "Trades" {
            if trades.isEmpty { Caption("No insider filings were supplied for this company.") }
            ForEach(0..<min(showing,trades.count), id: \.self) { i in
                let item = trades[i]
                Surface {
                    Text(item["name"].text).font(.subheadline.bold())
                    Caption("Code " + item["code"].text + " · " + stampText(item["date"].string))
                    ResearchColumns(minimum: 115) {
                        Readout(name: "Share change", value: figure(item["change"].numeric), color: Paint.direction(item["change"].numeric))
                        Readout(name: "Reported price", value: figure(item["price"].numeric))
                    }
                    Caption("Filed " + stampText(item["filed"].string))
                }
            }
        } else {
            if input["holders"].list.count > 5 { SearchField(term: $term,prompt: "Find a fund or institution") }
            if funds.isEmpty { Caption(term.isEmpty ? "No institutional positions in this snapshot." : "No matching funds.") }
            let largest = funds.compactMap { $0["shares"].numeric }.max() ?? 0
            ForEach(0..<min(funds.count,showing),id: \.self) { i in
                let row = funds[i]
                Surface {
                    Text(row["name"].text).font(.subheadline.bold())
                    if largest > 0, let shares = row["shares"].numeric {
                        ProgressView(value: max(0,shares), total: largest).tint(Paint.green)
                            .accessibilityLabel("Shares relative to largest visible fund")
                    }
                    ResearchColumns(minimum: 86) {
                        Readout(name: "Shares", value: figure(row["shares"].numeric))
                        Readout(name: "Stake", value: figure(row["percent"].numeric,"%"))
                        Readout(name: "Change", value: pct(row["change"].numeric),color: Paint.direction(row["change"].numeric))
                    }
                    Caption(stampText(row["date"].string))
                }
            }
        }
        if (mode == "Trades" ? trades.count : funds.count) > showing { Button("Show more") { showing += 10 }.frame(minHeight: 44) }
    }
}

struct PublicTopic: View {
    @EnvironmentObject private var store: Store
    let symbol: String
    @State private var text = ""
    @State private var days = 7
    @State private var kind = "stories"
    @State private var publisher = "NEWS"
    @State private var response: Datum?
    @State private var error: String?
    @State private var pending = false
    private var query: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }
    var body: some View {
        Surface {
            Kicker(title: "Search publications",color: Paint.green)
            Picker("Type",selection: $kind) {
                Text("Stories").tag("stories")
                Text("Links").tag("links")
                Text("Channels").tag("feed")
            }.pickerStyle(.segmented).disabled(pending)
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
                }.pickerStyle(.segmented).disabled(pending)
                Caption("Only search public topics. Your query goes to the news provider and counts toward research usage.")
            }
            Button(pending ? "Retrieving…" : kind == "feed" ? "Check channel" : "Find coverage") {
                Task { await load() }
            }.buttonStyle(SolidAction()).disabled(pending || (kind != "feed" && !(2...240).contains(query.utf16.count)))
            if let error { Caption(error) }
            if let response {
                let rows = response["rows"].list
                if response["preview"].text == "Yes" { Caption(response["previewReason"].string ?? "Partial coverage") }
                if rows.isEmpty { Caption("No publications were returned.") }
                ForEach(rows.indices,id: \.self) { i in
                    let row = rows[i]
                    Divider()
                    if kind == "stories", let story = CoverageStory(row, preferred: symbol, search: true) {
                        StoryRow(story: story)
                    } else {
                        if let title = row["title"].string { Text(ResearchCopy.prose(title)).font(.subheadline.bold()).textSelection(.enabled) }
                        let label = row["publisher"].string ?? row["source"].text
                        Caption(ResearchCopy.prose(label) + " · " + stampText(row["published"].string ?? row["assembledAt"].string))
                        EvidenceURL(row: row)
                    }
                }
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
        if let address = row["url"].string, let url = URL(string: address), url.scheme?.lowercased() == "https",
           let host = url.host, !ResearchCopy.containsService(host), url.user == nil, url.password == nil {
            SourceButton(destination: url) {
                Label(host,systemImage:"doc.on.doc").font(.footnote.weight(.medium))
                    .foregroundStyle(Paint.violet).frame(minHeight: 44)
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
        Picker("Company news",selection: $mode) {
            ForEach(["Headlines","Stories","Pulse","Search"],id: \.self) { Text($0).tag($0) }
        }.pickerStyle(.segmented)
        switch mode {
        case "Search": PublicTopic(symbol: symbol)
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
                }.pickerStyle(.segmented)
                ResourceView(path: "entity-metric-history/"+symbolPath(symbol),query: ["metric":metric,"days":days])
                    .id(metric+days)
            }
            if ["mentions","sentiment"].contains(metric) {
                Surface {
                    Picker("Group by",selection: $dimension) {
                        ForEach(["source","publisher","type"],id: \.self) { Text(human($0)).tag($0) }
                    }.pickerStyle(.segmented)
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
            CompanyStoryList(symbol: symbol).id(symbol)
        default:
            FeedPanel(symbols: [symbol])
        }
    }
}

struct SourcedAnswer: View {
    let answer: Datum
    var body: some View {
        let claims = answer["claims"].list
        let facts = answer["facts"].list
        let sources = answer["sources"].list
        if let stamp = answer["generatedAt"].string { Caption(stampText(stamp)) }
        ForEach(claims.indices, id: \.self) { i in
            let claim = claims[i]
            let ids = claim["evidenceIds"].list.compactMap(\.string)
            let records = sources.filter { ids.contains($0["id"].text) }
            let interpretation = claim["kind"].text == "interpretation"
            AuroraPanel(tint: interpretation ? Paint.amber : Paint.green) {
                Kicker(title: interpretation ? "Interpretation" : "Answer",color: interpretation ? Paint.amber : Paint.green)
                Text(claim["text"].text).font(.body).textSelection(.enabled)
                if !records.isEmpty {
                    DisclosureGroup("Evidence · \(records.count)") {
                        ForEach(records.indices,id: \.self) { j in citation(records[j]) }
                    }.font(.subheadline.bold())
                }
            }
        }
        if !facts.isEmpty {
            SectionTitle("Reported figures")
            ForEach(facts.indices,id: \.self) { i in Surface { citation(facts[i]) } }
        }
        if claims.isEmpty && facts.isEmpty { Caption("No supported answer was returned for this question.") }
        let gaps = answer["limitations"].list.compactMap(\.string)
        if !gaps.isEmpty {
            Surface {
                Kicker(title:"Limits",color:Paint.amber)
                ForEach(gaps.indices,id: \.self) { i in Caption(gaps[i]) }
            }
        }
        if !answer["publicNewsSearch"].missing { Branch(title: "Public search details",value: answer["publicNewsSearch"]) }
    }
    @ViewBuilder private func citation(_ record: Datum) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(record["label"].text).font(.subheadline.bold())
            if let value = record["value"].numeric {
                Text(number(value,digits: 6) + " " + record["unit"].text).font(.headline.monospacedDigit())
            }
            if let passage = record["passage"].string { Text(passage).font(.footnote).textSelection(.enabled) }
            Caption(record["period"].text + " · " + record["filed"].text)
            EvidenceURL(row: record)
        }.frame(maxWidth: .infinity,alignment: .leading).padding(.vertical, 6)
    }
}

// Keep source records available below the chart or story, including coverage metadata.
struct ResourceSummary: View {
    let path: String
    let query: [String:String]
    let value: Datum
    @State private var term = ""
    @State private var limit = 12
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
    private func name(_ r: Datum) -> String {
        if let title = r["cluster"]["title"].string { return title }
        for key in ["title","displayName","label","name","company","ticker","symbol","headline","description","analyst","date","period"] {
            if let v = r[key].string, !v.isEmpty { return v }
        }
        return r.string ?? "Observation"
    }
    var body: some View {
        if path == "pace-record" && value["status"].string == "publication-disabled" {
            Caption("There are no published readings. Open a company in Research to see its monthly Pace history.")
        } else if let reason = ResearchCopy.unavailable(value) {
            Label(reason,systemImage:"info.circle").font(.subheadline).foregroundStyle(.secondary)
        } else {
            if ResearchCopy.preview(value) { Caption("Preview · Partial coverage") }
            if !value["commercialDisplay"].missing, let time = value["asOf"].string ?? value["retrievedAt"].string {
                Caption((value["asOf"].missing ? "Retrieved " : "As of ") + stampText(time))
            }
            content
        }
    }
    @ViewBuilder private var content: some View {
        let records = rows
        let data = value["data"]
        if path == "billing" {
            let sub = value["subscription"]
            if sub.missing { Caption("No paid subscription on file. Any trial or owner access is shown above.") }
            else {
                ValueLine("Status", sub["status"].text.capitalized)
                if let end = sub["paid_until"].string { ValueLine("Paid through", stampText(end)) }
                if sub["cancel_at_period_end"].raw as? Bool == true { Caption("Renewal is off.") }
            }
        } else if path == "market-context", query["kind"] == "treasury", !records.isEmpty {
            TreasuryShape(records: records,value:value)
        } else if path.hasPrefix("stories/") {
            Text(data["title"].string ?? "Story detail").font(.headline)
            ForEach(["summarizedContent","narrativeBody","bullishView","bearishView"],id: \.self) { key in
                if let body = data[key].string {
                    Kicker(title: human(key),color: key == "bearishView" ? Paint.amber : Paint.green)
                    Text(verbatim: ResearchCopy.prose(body)).font(.subheadline).textSelection(.enabled)
                }
            }
            let timeline = data["timeline"].list
            ForEach(timeline.indices,id: \.self) { i in
                let row = timeline[i]
                Caption(stampText(row["publishedAt"].string) + " · " + row["updateType"].text)
                Text(verbatim: ResearchCopy.prose(row["content"].text)).font(.footnote)
            }
            Branch(title:"Source records",value:value)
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
            let visible = records.filter { term.isEmpty || name($0).localizedCaseInsensitiveContains(term) || $0["symbol"].text.localizedCaseInsensitiveContains(term) }
            if records.count > 8 { SearchField(term: $term,prompt: "Find in \(records.count) results") }
            if visible.isEmpty { Caption("No matching records.") }
            ForEach(0..<min(visible.count,limit),id: \.self) { i in
                let row = visible[i]
                Surface(inset: 11, gap: 7) {
                    if let stamp = row["date"].string ?? row["brokeAt"].string ?? row["publishedAt"].string {
                        Caption(stampText(stamp))
                    }
                    Text(verbatim: ResearchCopy.prose(name(row))).font(.subheadline.weight(.semibold)).fixedSize(horizontal: false,vertical: true)
                    if let brief = row["summary"].string { Text(verbatim: ResearchCopy.prose(brief)).font(.footnote) }
                    let numbers = row.keys.filter { ResearchCopy.show($0,in:row) && row[$0].numeric != nil && !["id","timestamp"].contains($0) }
                    if !numbers.isEmpty {
                        ResearchColumns(minimum: 108) {
                            ForEach(Array(numbers.prefix(4)),id: \.self) { key in
                                Readout(name: human(key),value:row[key].text)
                            }
                        }
                    }
                    if query["dataset"] == "tickerStories", let id = row["id"].string,
                       id.range(of: #"^[A-Za-z0-9_-]{1,128}$"#, options: .regularExpression) != nil,
                       let symbol = path.split(separator: "/").last {
                        AnyView(SourceLane(title:"Read story",path:"stories/"+String(symbol)+"/"+id)).id(id)
                    }
                    RecordLinks(path:path,query:query,row:row)
                    EvidenceURL(row:row)
                    if row.isGroup { Branch(title:"Details",value:row) }
                }
            }
            if visible.count > limit { Button("Show more results") { limit += 16 }.frame(minHeight:44) }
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
            if ["asOf","retrievedAt","canNext","offset","limit","page","symbol","ticker"].contains(key) { continue }
            if value[key].raw is [Any] && ["data","rows","items","results","institutions","members","events","records","articles","positions","stories","sectors"].contains(key) { continue }
            if key == "data" && value[key].isGroup {
                var context: [String:Any] = [:]
                for field in value[key].keys where ResearchCopy.show(field,in:value[key]) {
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
                            Text(item).font(.subheadline.bold())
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
                    }.pickerStyle(.segmented)
                    ReportSwitch(heading:"Upcoming events",items:[
                        ReportItem("IPOs","corporate-calendar",["kind":"ipos","days":days]),
                        ReportItem("Splits","corporate-calendar",["kind":"splits","days":days]),
                        ReportItem("Economy · 7d","market-context",["kind":"economy"]),
                        ReportItem("Treasuries","market-context",["kind":"treasury"])
                    ])
                case "Ratings":
                    Picker("Activity window",selection:$window) {
                        ForEach(["7","30","90"],id: \.self) { Text($0 + " days").tag($0) }
                    }.pickerStyle(.segmented)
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
                    }.pickerStyle(.segmented).onChange(of: category) { _,_ in search = nil; term = "" }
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
