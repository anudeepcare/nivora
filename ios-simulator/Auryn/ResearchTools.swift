import SwiftUI
import Charts

struct AnalystDesk: View {
    let study: CompanyStudy
    let holders: Bool
    var body: some View {
        let e = study.source["evidence"]
        let consensus = e["consensus"]
        if holders {
            OwnershipBoard(input: e)
            Branch(title: "Ownership breakdown", value: e["ownership"])
            Branch(title: "Insider trades", value: e["insiders"])
        } else {
            if !consensus.missing {
                AuroraPanel {
                    Text("Analyst targets").font(.headline)
                    HStack {
                        ForEach(["low","target","high"], id: \.self) { k in
                            Readout(name: k == "target" ? "Consensus" : human(k),
                                    value: figure(consensus[k].numeric, "money", study.currency))
                        }
                    }
                    Caption(e["updatedAt"].string ?? "Check coverage dates before comparing targets.")
                }
                if let target = consensus["target"].numeric, let price = study.source["quote"]["price"].numeric, price > 0 {
                    let delta = (target/price-1)*100
                    StudyTile(title: "Target vs quote", value: pct(delta), ink: Paint.direction(delta), detail: "Consensus range, not a forecast of return.")
                }
                let labels = ["strongBuy","buy","hold","sell","strongSell"]
                let maxCount = labels.compactMap { consensus[$0].numeric }.max() ?? 0
                if maxCount > 0 {
                    ForEach(labels, id: \.self) { key in
                        if let value = consensus[key].numeric {
                            HStack {
                                Text(human(key)).frame(minWidth: 90, alignment: .leading)
                                ProgressView(value: value, total: maxCount).tint(key.lowercased().contains("sell") ? Color.red : Paint.green)
                                Text(number(value)).monospacedDigit()
                            }.font(.subheadline)
                        }
                    }
                }
            } else { Caption("No consensus was supplied in this snapshot.") }
            EarningsBridge(evidence: e)
            Branch(title: "Period estimates", value: e["estimates"])
            Branch(title: "Actual versus estimated earnings", value: e["earnings"])
            Branch(title: "Valuation multiples", value: e["multiples"])
        }
        if let date = e["updatedAt"].string { Caption("Updated " + stampText(date)) }
    }
}

struct ValuationDesk: View {
    let study: CompanyStudy
    @State private var horizon = "risk"
    var body: some View {
        let a = study.atlas
        ScenarioOverview(study: study)
        EarningsRequirement(study: study).id(study.created)
        CashModel(study: study)
        MethodComparison(study: study)
        SectionTitle("Historical price risk")
        Picker("Horizon", selection: $horizon) {
            Text("63 sessions").tag("shortRisk")
            Text("252 sessions").tag("risk")
        }.pickerStyle(.segmented)
        let risk = study.model[horizon]
        if let reason = risk["reason"].string { Caption(reason) }
        else {
            cases(risk["cases"], currency: study.currency)
            Caption(risk["samples"].text + " windows of " + risk["horizon"].text + " sessions · " + stampText(risk["from"].string) + " – " + stampText(risk["through"].string))
            Caption(risk["caveat"].string ?? "Outcomes are based on past price changes.")
        }
        Branch(title: "Sample and methodology", value: risk)
        Branch(title: "Compare valuation models", value: study.model["lenses"])
        Branch(title: "Model inputs and uncertainty", value: a["decision"]["valuation"])
        Branch(title: "Analyst range", value: study.model["reference"]["targetComparison"])
        ModuleRow("Build your own scenario", "/research-lab")
    }
    private func cases(_ list: Datum, currency: String) -> some View {
        let rows = list.list
        return Surface(inset: 13, gap: 4) {
            ForEach(rows.indices, id: \.self) { i in
                let row = rows[i]
                let delta = row["change"].numeric
                let icon = i == 0 ? "chart.line.downtrend.xyaxis" : (i == 1 ? "equal" : "chart.line.uptrend.xyaxis")
                let accent = i == 1 ? Paint.violet : Paint.direction(delta)
                let target = figure(row["target"].numeric, "money", currency)
                if i > 0 { Divider() }
                HStack(spacing: 10) {
                    Glyph(name: icon, color: accent)
                    ViewThatFits(in: .horizontal) {
                        HStack {
                            Text(row["name"].text).font(.subheadline).fixedSize()
                            Spacer(minLength: 6)
                            Text(target).font(.headline.monospacedDigit()).fixedSize()
                            DeltaChip(value: delta).frame(minWidth: 75, alignment: .trailing)
                        }
                        VStack(alignment: .leading, spacing: 5) {
                            Text(row["name"].text).font(.subheadline)
                            Text(target).font(.headline.monospacedDigit())
                            Change(value: delta).font(.subheadline.bold())
                        }.frame(maxWidth: .infinity, alignment: .leading)
                    }
                }.frame(minHeight: 46).accessibilityElement(children: .combine)
            }
        }
    }
}

struct ResearchSources: View {
    @EnvironmentObject private var store: Store
    let symbol: String
    let lens: Lens
    private var datasets: [String] {
        switch lens {
        case .atlas: return ["profile","relationships","aiReport"]
        case .financials: return ["fundamentalsCurrent","fundamentalsQuarterly","fundamentalsAnnual","kpis","kpiTypes","etfHoldings"]
        case .news: return ["earnings","earningsReactions","documents","filingChanges"]
        case .analysts: return ["consensus","consensusHistory","estimates","analystActions","analystCoverage","etfAnalyst"]
        case .ownership: return ["holders","ownershipHistory","insiders","politicians","float","stockEtfs","shortInterest","shortVolume"]
        case .options: return ["options","optionsHistory","optionsIntraday"]
        default: return []
        }
    }
    private var reports: [ReportItem] {
        guard !symbol.contains("/") else { return [] }
        let key = symbolPath(symbol)
        var list: [ReportItem] = []
        let advanced = store.snapshot?.access.features.advanced == true
        switch lens {
        case .atlas:
            list = [.init("Peers","research-context/"+key,["kind":"peers"]),
                    .init("Market cap","market-cap/"+key),.init("Sentiment","stock-sentiment/"+key)]
        case .valuation: list = [.init("Saved valuation","valuation/"+key)]
        case .news:
            list = [.init("Today","stock-insights",["symbol":symbol,"mode":"current"]),
                    .init("This month","stock-insights",["symbol":symbol,"mode":"month"]),
                    .init("Announcements","company-data",["symbol":symbol,"dataset":"announcements"])]
        case .financials:
            list = [.init("Segments","research-context/"+key,["kind":"segments"]),
                    .init("Products","company-products",["symbol":symbol]),
                    .init("Dividend dates","market-context",["kind":"dividends","symbol":symbol])]
            for dataset in ["profile","earnings","dividends","splits"] {
                list.append(.init(human(dataset),"company-data",["symbol":symbol,"dataset":dataset]))
            }
            list += [.init("Services","product-entities",["mode":"search","value":symbol]),
                     .init("KPI coverage","research-coverage",["kind":"kpis"]),
                     .init("Company details","enrichment/"+key)]
        case .ownership:
            list = [.init("Insider clusters","research-evidence/"+key,["kind":"clusters"]),
                    .init("Congress","congress",["symbol":symbol])]
            if advanced {
                for (mode,title) in [("insider30","Fund insiders · 30d"),("insider90","Fund insiders · 90d"),("sentiment","Fund sentiment")] {
                    list.append(.init(title,"etf-aggregate-evidence",["symbol":symbol,"mode":mode]))
                }
            }
        case .analysts:
            list = [.init("Calls","research-evidence/"+key,["kind":"calls"]),.init("Ratings","provider-rating",["symbol":symbol])]
        default: break
        }
        let names = ["fundamentalsCurrent":"Current","fundamentalsQuarterly":"Quarterly","fundamentalsAnnual":"Annual",
                     "kpiTypes":"KPI definitions","kpis":"KPIs","aiReport":"Company brief","etfHoldings":"Fund holdings",
                     "etfAnalyst":"Fund ratings","options":"Contracts","optionsHistory":"History","optionsIntraday":"Intraday"]
        let hidden = Set(store.preferences.hiddenSignals)
        if hidden.contains("insiders") { list.removeAll { $0.query["kind"] == "clusters" || $0.query["mode"]?.hasPrefix("insider") == true } }
        if hidden.contains("congressional") { list.removeAll { $0.path == "congress" } }
        let category = ["holders":"institutions", "ownershipHistory":"institutions", "insiders":"insiders",
                        "politicians":"congressional","options":"options","optionsHistory":"options","optionsIntraday":"options"]
        let visible = datasets.filter { !hidden.contains(category[$0] ?? "") }
        return list + visible.map { ReportItem(names[$0] ?? human($0),"intelligence/"+key,["dataset":$0]) }
    }
    var body: some View {
        let items = reports
        if !items.isEmpty {
            ReportSwitch(heading:lens == .valuation ? "Saved valuation" : lens.rawValue + " reports",items:items)
                .id(symbol + lens.rawValue)
        }
    }
}

struct AskCompany: View {
    @EnvironmentObject private var store: Store
    let symbol: String
    @State private var question = ""
    @State private var searchNews = false
    @State private var publicTopic = ""
    @State private var days = 7
    private var topic: String { publicTopic.trimmingCharacters(in:.whitespacesAndNewlines) }
    private var validInput: Bool {
        let count = question.trimmingCharacters(in:.whitespacesAndNewlines).utf16.count
        return count >= 3 && question.utf16.count <= 1200 &&
            (!searchNews || (topic.utf16.count >= 2 && topic.utf16.count + symbol.utf16.count + 1 <= 240))
    }
    @State private var answer: Datum?
    @State private var sent = ""
    @State private var waiting = false
    @State private var failure: String?
    var body: some View {
        if !symbol.contains("/") { AnalystMemo(symbol: symbol) }
        SectionTitle("Ask about " + symbol)
        ResearchColumns {
            ForEach(["What changed in margins?", "How has free cash flow changed?", "Who owns the shares?", "How did earnings compare with estimates?"], id: \.self) { suggestion in
                Button { question = suggestion } label: {
                    Text(suggestion).font(.footnote.weight(.medium)).multilineTextAlignment(.leading)
                        .padding(10).frame(maxWidth: .infinity, minHeight: 54, alignment: .leading)
                        .background(Paint.violet.opacity(0.06),in: RoundedRectangle(cornerRadius: 12))
                }.disabled(waiting)
            }
        }
        TextField("What changed in the latest quarter?", text: $question, axis: .vertical)
            .lineLimit(2...5).padding().background(Paint.soft, in: RoundedRectangle(cornerRadius: 14))
        if !symbol.contains("/") && store.snapshot?.access.features.news == true {
            Toggle("Include public news",isOn: $searchNews).font(.subheadline).disabled(waiting)
            if searchNews {
                SearchField(term: $publicTopic,prompt:"Public topic only").disabled(waiting)
                Picker("News window",selection: $days) {
                    Text("7 days").tag(7)
                    Text("14 days").tag(14)
                }.pickerStyle(.segmented).disabled(waiting)
                Caption("This search shares your topic and ticker with a news service. Leave out personal details.")
            }
        }
        Caption("Uses your AI allowance. Leave out personal information and verify the sources.")
        Button(waiting ? "Checking evidence…" : "Ask AURYN") {
            waiting = true
            failure = nil
            sent = question
            answer = nil
            Task {
                defer { waiting = false }
                var input: [String:Any] = ["question":sent]
                if searchNews { input["publicNewsSearch"] = ["enabled":true,"topic":topic,"days":days] as [String:Any] }
                do { answer = try await store.post("ask/" + symbolPath(symbol),input) }
                catch { failure = failureText(error) }
            }
        }.buttonStyle(SolidAction()).disabled(waiting || !validInput)
        if let failure { Caption(failure) }
        if let answer {
            Text(sent).font(.headline)
            SourcedAnswer(answer: answer)
        }
    }
}

struct OptionsDesk: View {
    @EnvironmentObject private var store: Store
    let symbol: String
    let quote: QuoteRow?
    @State private var result: Datum?
    @State private var expiry = ""
    @State private var side = "call"
    @State private var error: String?
    @State private var study: Datum?
    @State private var loading = false
    @State private var maxRows = 25
    private var contracts: [Datum] { result?["contracts"].list ?? [] }
    private var dates: [String] { Set(contracts.compactMap { $0["expiry"].string }).sorted() }
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
        HStack {
            Kicker(title:"Option chain")
            Spacer()
            if loading { ProgressView().controlSize(.small) }
            else if result != nil {
                Button { Task { await loadChain(refresh:true) } } label: {
                    Image(systemName:"arrow.clockwise").frame(width:44,height:44)
                }.accessibilityLabel("Refresh contracts").accessibilityIdentifier("options.loaded")
            }
        }.task(id:symbol) { if result == nil { await loadChain() } }
        if let error { RetryLine(message:error) { Task { await loadChain(refresh:true) } } }
        if result != nil && dates.isEmpty && result?["message"].string == nil { Caption("No listed contracts for this ticker.") }
        if let message = result?["message"].string { Caption(message) }
        if !dates.isEmpty {
            Picker("Expiry", selection: $expiry) { ForEach(dates, id: \.self) { Text($0).tag($0) } }
            Picker("Side", selection: $side) {
                Text("Calls").tag("call")
                Text("Puts").tag("put")
            }.pickerStyle(.segmented)
            if let study {
                ExpiryExposure(summary: study["summary"])
                if let spot = quote?.price, spot > 0 {
                    ExpiryLab(contracts: contracts,spot: spot,expiry: expiry).id(expiry)
                }
                Branch(title: "Chain summary", value: study["summary"])
                Branch(title: "Vanna model", value: study["vanna"])
                Branch(title: "Expiration comparison", value: study["expiries"])
            }
            MarketCapture(symbol:symbol,expiry:expiry).id(expiry)
            if !store.preferences.hiddenSignals.contains("options") {
                ReportSwitch(heading:"Flow at expiry",items:[ReportItem("Flow","options/" + symbolPath(symbol) + "/flow",["expiry":expiry])]).id(expiry)
            }
            let rows = contracts.filter { $0["expiry"].text == expiry && $0["type"].text == side }
                .sorted { ($0["strike"].numeric ?? 0) < ($1["strike"].numeric ?? 0) }
            ForEach(0..<min(rows.count, maxRows), id: \.self) { i in
                let c = rows[i]
                DisclosureGroup {
                    DetailTree(value: c)
                } label: {
                    HStack {
                        Readout(name: "Strike", value: c["strike"].text)
                        Readout(name: "Bid", value: c["bid"].text)
                        Readout(name: "Ask", value: c["ask"].text)
                        Readout(name: "Volume", value: c["volume"].text)
                    }.foregroundStyle(.primary).padding(.vertical, 6)
                }
            }
            if rows.count > maxRows { Button("More strikes") { maxRows += 25 }.frame(minHeight: 44) }
        }
        ResearchSources(symbol: symbol, lens: .options)
        }.task(id: trigger) { await analyze() }
    }
    private func loadChain(refresh: Bool = false) async {
        guard !loading else { return }
        loading = true
        error = nil
        defer { loading = false }
        do {
            let next = try await store.readReport("options/" + symbolPath(symbol),refresh:refresh)
            if let note = ResearchCopy.unavailable(next) { error = note; return }
            result = next
            if !dates.contains(expiry) { expiry = dates.first ?? "" }
        } catch { if !Task.isCancelled { self.error = failureText(error) } }
    }
    private var trigger: String { expiry + (quote?.priceText ?? "") + String(loading) }
    private func analyze() async {
        study = nil
        guard !loading, let result, !expiry.isEmpty, let price = quote?.price, quote?.quote?.stale != true,
              let stamp = quote?.quote?.asOf else { return }
        let input: [String:Any] = ["chain":result["contracts"].raw,"expiry":expiry,"spot":price,"asOf":stamp,"complete":result["complete"].text == "Yes"]
        let view = try? await Calculations.shared.call(Datum(["mode":"options","input":input]))
        if !Task.isCancelled { study = view }
    }
}

private struct ExpiryExposure: View {
    let summary: Datum
    private var buckets: [Datum] {
        summary["buckets"].list.filter { $0["strike"].numeric != nil && $0["net"].numeric != nil }
    }
    var body: some View {
        if !summary["rows"].list.isEmpty {
            Surface {
                HStack {
                    Text("Open interest").font(.headline)
                    Spacer()
                    if let date = summary["asOf"].string { Caption(stampText(date)) }
                }
                ResearchColumns {
                    StudyTile(title: "Calls", value: figure(summary["callOi"].numeric), ink: Paint.green)
                    StudyTile(title: "Puts", value: figure(summary["putOi"].numeric), ink: Paint.amber)
                    StudyTile(title: "Put / call", value: figure(summary["putCallOi"].numeric,"ratio"), ink: Paint.violet)
                    StudyTile(title: "Net gamma exposure", value: figure(summary["netGex"].numeric,"money"), ink: .primary)
                }
                if let coverage = summary["gammaCoverage"].numeric, coverage > 0 {
                    let rows = buckets
                    Kicker(title: "Estimated gamma by strike", color: Paint.violet)
                    Chart(rows.indices,id: \.self) { i in
                        if let strike = rows[i]["strike"].numeric, let net = rows[i]["net"].numeric {
                            BarMark(x: .value("Strike",strike), y: .value("Net gamma",net))
                                .foregroundStyle(Paint.direction(net))
                        }
                    }.frame(height: 140)
                    Caption("Gamma and open interest available for " + number(100 * coverage) + "% of included contracts. Missing values can affect totals.")
                }
                if summary["complete"].text != "Yes" { Caption("Partial option chain. Totals include only reported contracts.") }
            }
        }
    }
}

private struct SandboxLeg: Identifiable, Equatable {
    let id = UUID()
    let strike: Double
    let side: String
    var short = false
    var count = 1
    var premium: String
    var input: [String:Any]? {
        let amount = Locale.current.decimalSeparator == "," ? premium.replacingOccurrences(of: ",", with: ".") : premium
        guard let price = Double(amount), (0...1e9).contains(price) else { return nil }
        return ["strike":strike,"premium":price,"type":side,"quantity":short ? -count : count]
    }
}

private struct ExpiryLab: View {
    let contracts: [Datum]
    let spot: Double
    let expiry: String
    @State private var legs: [SandboxLeg] = []
    @State private var output: Datum?
    @State private var error = false
    @State private var withStock = false
    @State private var shares = 100
    @State private var cost = ""
    @State private var side = "call"
    @State private var expanded = false
    private var available: [Datum] {
        contracts.filter { row in
            row["expiry"].text == expiry && row["standard"].text == "Yes" && row["multiplier"].numeric == 100 &&
            (row["strike"].numeric ?? 0) > 0 && row["type"].text == side
        }.sorted { ($0["strike"].numeric ?? 0) < ($1["strike"].numeric ?? 0) }
    }
    private var costValue: Double? {
        if !withStock { return 0 }
        let text = Locale.current.decimalSeparator == "," ? cost.replacingOccurrences(of: ",", with: ".") : cost
        guard let n = Double(text), (0...1e9).contains(n) else { return nil }
        return n
    }
    private var valid: Bool { !legs.isEmpty && legs.allSatisfy { $0.input != nil } && costValue != nil }
    private struct Key: Equatable {
        let rows: [SandboxLeg]
        let shares: Int
        let cost: Double?
        let spot: Double
    }
    private var key: Key { Key(rows: legs,shares: withStock ? shares : 0,cost: costValue,spot: spot) }
    var body: some View {
        Surface {
            DisclosureGroup(isExpanded: $expanded) {
                VStack(alignment: .leading, spacing: 12) {
                    Caption("USD · \(expiry) · Standard 100-share contracts. Changing expiry clears this scenario.")
                    ForEach($legs) { $leg in
                        legEditor($leg)
                        Divider()
                    }
                    addLeg
                    Toggle("Include shares", isOn: $withStock)
                    if withStock {
                        Stepper("\(shares) shares", value: $shares, in: 1...100000)
                        LabeledContent("Average cost") {
                            TextField("Per share",text: $cost).keyboardType(.decimalPad)
                                .multilineTextAlignment(.trailing).textFieldStyle(.roundedBorder)
                        }
                    }
                    if !legs.isEmpty && !valid { Caption("Enter a nonnegative price in each field.") }
                    else if error { Caption("This combination couldn’t be calculated.") }
                    else if let output, valid { outcome(output) }
                    Caption("Expiration only. Premiums are per share. Excludes fees, taxes and early assignment. No order will be placed.")
                }.font(.subheadline).padding(.vertical, 8)
            } label: {
                Label("Model an expiration",systemImage: "chart.xyaxis.line").font(.headline)
                    .foregroundStyle(.primary).frame(minHeight: 44)
            }
        }.task(id: key) {
            error = false
            output = nil
            guard valid, let basis = key.cost else { return }
            let input: [String:Any] = ["legs":legs.compactMap { $0.input },"spot":spot,"shares":key.shares,"stockCost":basis]
            do {
                try await Task.sleep(for: .milliseconds(180))
                let model = try await Calculations.shared.call(Datum(["mode":"payoff","input":input]))
                try Task.checkCancellation()
                output = model
            } catch { if !Task.isCancelled { self.error = true } }
        }
    }
    private var addLeg: some View {
        let rows = available
        return VStack(alignment: .leading,spacing: 6) {
            Picker("Contract",selection: $side) {
                Text("Call").tag("call")
                Text("Put").tag("put")
            }.pickerStyle(.segmented)
            if rows.isEmpty { Caption("No standard contracts reported for this side.") }
            else {
                Menu {
                    ForEach(rows.indices, id: \.self) { index in
                        let row = rows[index]
                        if let price = row["strike"].numeric {
                            Button(money(price) + " · Ask " + figure(row["ask"].numeric,"money")) {
                                let premium = row["ask"].numeric.map { String($0) } ?? ""
                                legs.append(SandboxLeg(strike: price, side: side, premium: premium))
                            }
                        }
                    }
                } label: {
                    Label("Add strike",systemImage: "plus.circle.fill").font(.subheadline.bold()).frame(minHeight: 44)
                }.disabled(legs.count >= 8)
            }
        }
    }
    private func legEditor(_ binding: Binding<SandboxLeg>) -> some View {
        let item = binding.wrappedValue
        return VStack(alignment: .leading,spacing: 5) {
            HStack {
                Text(money(item.strike) + " " + item.side).bold()
                Spacer()
                Button(role: .destructive) { legs.removeAll { $0.id == item.id } } label: {
                    Image(systemName: "trash").frame(width: 44,height: 44)
                }.accessibilityLabel("Remove contract")
            }
            Picker("Direction", selection: binding.short) {
                Text("Long").tag(false)
                Text("Short").tag(true)
            }.pickerStyle(.segmented)
            Stepper("Contracts · \(item.count)", value: binding.count, in: 1...1000)
            LabeledContent("Premium") {
                TextField("Per share",text: binding.premium).keyboardType(.decimalPad)
                    .multilineTextAlignment(.trailing).textFieldStyle(.roundedBorder)
            }
            Caption("Starts at the reported ask when available. Edit for your scenario.")
        }
    }
    private func outcome(_ result: Datum) -> some View {
        let series = result["points"].list
        let levels = result["breakEven"].list.compactMap { $0.numeric }.map { money($0) }
        return VStack(alignment: .leading,spacing: 10) {
            Kicker(title: "Profit or loss at expiry", color: Paint.violet)
            Chart {
                RuleMark(y: .value("Zero",0.0)).foregroundStyle(Color.secondary)
                RuleMark(x: .value("Spot",spot)).lineStyle(.init(lineWidth:1,dash:[4,3])).foregroundStyle(Paint.amber)
                ForEach(series.indices,id: \.self) { i in
                    if let price = series[i]["price"].numeric, let profit = series[i]["value"].numeric {
                        LineMark(x: .value("Price",price),y: .value("Profit",profit)).foregroundStyle(Paint.violet)
                    }
                }
            }.frame(height: 160)
            ResearchColumns {
                StudyTile(title: "Max gain", value: result["maxGain"].numeric.map { money($0) } ?? "Unbounded",ink: Paint.green)
                StudyTile(title: "Max loss", value: result["maxLoss"].numeric.map { money($0) } ?? "Unbounded",ink: Paint.loss)
            }
            ValueLine("At " + money(spot),figure(result["atSpot"].numeric,"money"))
            ValueLine("Break-even",levels.isEmpty ? "None identified" : levels.joined(separator:", "))
        }
    }
}

private struct MarketCapture: View {
    @EnvironmentObject private var store: Store
    let symbol: String
    let expiry: String
    @State private var confirm = false
    @State private var saving = false
    @State private var message: String?
    @State private var revision = 0
    private var path: String { "market-workspace/" + symbolPath(symbol) }
    var body: some View {
        Surface(gap: 4) {
            SourceLane(title: "Saved snapshots", path: path).id(revision)
            Button(saving ? "Saving…" : "Save this expiry to my account") { confirm = true }
                .font(.subheadline.weight(.semibold)).frame(minHeight: 44).disabled(saving || store.writing)
            if let message { Caption(message) }
        }.confirmationDialog("Save a market snapshot for \(symbol) · \(expiry)?", isPresented: $confirm, titleVisibility: .visible) {
            Button("Save snapshot") {
                saving = true
                Task {
                    defer { saving = false }
                    do {
                        try await store.save(path, values:["op":"capture","expiry":expiry])
                        revision += 1
                        message = "Snapshot saved."
                    } catch { message = failureText(error) }
                }
            }
        }
    }
}


private struct AnalystMemo: View {
    @EnvironmentObject private var store: Store
    let symbol: String
    @State private var format = "snapshot"
    @State private var intent = "explain"
    @State private var working = false
    @State private var confirm = false
    @State private var report: Datum?
    @State private var issue: String?
    private let prompts = ["explain","challenge","strengthen","missing"]
    private let labels = ["Cash & earnings", "Counterargument", "Supporting evidence", "Missing evidence"]
    var body: some View {
        Surface {
            HStack {
                Glyph(name:"doc.text.magnifyingglass",color:Paint.green)
                Text("Research brief").font(.headline)
                Spacer()
                Kicker(title:"AI",color:Paint.green)
            }
            Picker("Report format",selection:$format) {
                Text("Snapshot").tag("snapshot")
                Text("Deep dive").tag("deep-dive")
                Text("SWOT").tag("swot")
            }.pickerStyle(.segmented)
            Picker("Focus",selection:$intent) {
                ForEach(prompts.indices,id:\.self) { i in Text(labels[i]).tag(prompts[i]) }
            }.pickerStyle(.menu)
            if let issue { Caption(issue) }
            Button(working ? "Preparing report…" : "Generate brief",systemImage:"doc.text") { confirm = true }
                .buttonStyle(.bordered).frame(minHeight:44)
            if let report {
                Divider()
                Kicker(title:human(report["mode"].text),color:Paint.violet)
                Caption(stampText(report["generatedAt"].string) + " · " + report["model"].text)
                Text("Check each claim against its sources. Generated text can contain mistakes.").font(.footnote)
                claims([report["summary"]],title:"Summary")
                claims(report["strengths"].list,title:"Strengths")
                claims(report["risks"].list,title:"Risks")
                claims(report["watch"].list,title:"Watch next")
            }
        }.disabled(working)
            .onChange(of:format) { _,_ in clear() }
            .onChange(of:intent) { _,_ in clear() }
            .confirmationDialog("Use your AI allowance for a report on \(symbol)?",isPresented:$confirm,titleVisibility:.visible) {
                Button("Generate brief") { Task { await generate() } }
                Button("Cancel",role:.cancel) {}
            } message: { Text("AURYN sends public company evidence to its AI provider. Your personal notes and positions stay out of the request.") }
    }
    @ViewBuilder private func claims(_ items:[Datum],title:String) -> some View {
        if !items.isEmpty,let report {
            Text(title).font(.subheadline.bold())
            SourcedAnswer(answer:Datum(["claims":items.map(\.raw),"sources":report["sources"].raw] as [String:Any]))
        }
    }
    private func clear() { report = nil; issue = nil }
    @MainActor private func generate() async {
        guard !working,store.snapshot?.access.features.ai == true else { return }
        working = true
        defer { working = false }
        clear()
        let path = "analyst/" + symbolPath(symbol)
        do {
            let status: Datum = try await store.request(path)
            guard status["available"].raw as? Bool == true else {
                issue = status["message"].string ?? "Report generation is unavailable."
                return
            }
            let value = try await store.post(path,["mode":format,"intent":intent])
            guard value["summary"]["text"].string != nil, !value["sources"].list.isEmpty else {
                issue = "No sourced report was returned."
                return
            }
            report = value
        } catch { issue = failureText(error) }
    }
}
