import SwiftUI
import Charts
import UniformTypeIdentifiers

struct PeerDesk: View {
    @EnvironmentObject private var store: Store
    let data: Snapshot
    @State private var text = ""
    @State private var months = 12
    @State private var output: Datum?
    @State private var samples: [PeerResult.Plot] = []
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var resultMonths = 12
    @State private var working = false
    @State private var status = ""
    @State private var saved: [Datum] = []
    @State private var reports: [CompanyStudy] = []
    @State private var chosenSet = false
    private var symbols: [String] {
        var seen = Set<String>()
        return text.uppercased().split { $0 == "," || $0.isWhitespace }.map(String.init).filter { seen.insert($0).inserted }
    }
    private var valid: Bool {
        (2...6).contains(symbols.count) && symbols.allSatisfy { validTicker($0) && (!data.demo || data.symbols.contains($0)) }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                TextField("Symbols, separated by commas", text: $text).textInputAutocapitalization(.characters)
                    .autocorrectionDisabled().padding(12).background(Paint.soft, in: RoundedRectangle(cornerRadius: 12))
                    .onChange(of: text) { _,_ in reports = []; output = nil; status = ""; if chosenSet { chosenSet = false; Task { await load() } } }
                if !saved.isEmpty {
                    Menu("Saved", systemImage: "bookmark") {
                        ForEach(saved.indices, id: \.self) { i in
                            Button(saved[i]["body"]["name"].text) {
                                let picked = saved[i]["body"]["symbols"].list.map(\.text).joined(separator:", ")
                                if text == picked { Task { await load() } }
                                else { chosenSet = true; text = picked }
                            }
                        }
                    }.labelStyle(.iconOnly).frame(width: 44, height: 44)
                }
            }
            if data.demo { Caption("Choose two to six examples · " + data.symbols.joined(separator: ", ")) }
            else if !data.automaticReports { Caption("First symbol against up to five peers. New company reports can count toward your research limit.") }
            let controls = typeSize > .xLarge
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
                : AnyLayout(HStackLayout(spacing: 10))
            controls {
                Picker("Period", selection: $months) {
                    Text("3M").tag(3)
                    Text("6M").tag(6)
                    Text("1Y").tag(12)
                }.aurynChoice(minimum: 156)
                .onChange(of: months) { _,_ in if !reports.isEmpty { Task { await load() } } }
                Button { Task { await load() } } label: {
                    Text("Compare").opacity(working ? 0 : 1)
                        .overlay { if working { ActivityMark(white: true, immediate: true) } }
                }
                .buttonStyle(.borderedProminent).tint(Paint.button).foregroundStyle(Color.white).disabled(!valid)
                .accessibilityLabel(working ? "Working" : "Compare")
            }
            if !status.isEmpty { Caption(status) }
            if let output, resultMonths == months {
                PeerResult(output: output, months: resultMonths, samples: samples)
                ComparisonEvidence(info: output["evidence"], demo: data.demo)
                if !data.demo { Button("Save this group", systemImage: "bookmark") { Task { await save() } } }
            }
        }.disabled(working).task {
            if text.isEmpty { text = data.symbols.prefix(3).joined(separator: ", ") }
            if !data.demo { await loadSets() }
            if data.automaticReports && valid && output == nil { await load() }
        }
    }
    private func loadSets() async {
        do {
            let response: Datum = try await store.request("documents", ["kind":"comparison"])
            saved = response["documents"].list
        } catch { status = failureText(error) }
    }
    private func save() async {
        working = true
        defer { working = false }
        do {
            let body: [String:Any] = ["symbols":symbols,"name":symbols.joined(separator: " · ")]
            try await store.save("documents", values: ["kind":"comparison","key":UUID().uuidString,"body":body])
            status = "Peer group saved."
            await loadSets()
        } catch { status = failureText(error) }
    }
    private func load() async {
        guard !working && valid else { return }
        working = true
        defer { working = false }
        status = ""
        do {
            let requested = symbols
            if reports.map(\.symbol) != requested {
                let current = try await fetchPeers(requested)
                try Task.checkCancellation()
                guard requested == symbols else { return }
                reports = current
            }
            guard let base = reports.first else { return }
            let period = months
            let reply = try await Calculations.shared.call(Datum(["mode":"peers","months":period,"r":base.source.raw,
                                                                 "peers":reports.dropFirst().map { $0.source.raw }]))
            try Task.checkCancellation()
            let plot = await Task.detached(priority: .userInitiated) { PeerResult.points(reply) }.value
            try Task.checkCancellation()
            guard requested == symbols, period == months else { return }
            samples = plot
            resultMonths = period
            output = reply
        } catch is CancellationError { return }
        catch { output = nil; status = failureText(error) }
    }

    // Keep the first company as the reference and preserve the selected order.
    // Users with metered research still load one company at a time.
    private func fetchPeers(_ names: [String]) async throws -> [CompanyStudy] {
        var current: [CompanyStudy] = []
        let workspace = store
        var index = 0
        while index < names.count {
            try Task.checkCancellation()
            let first = names[index]
            if data.automaticReports, index + 1 < names.count {
                let next = names[index + 1]
                async let a = workspace.study(first)
                async let b = workspace.study(next)
                let pair = try await (a, b)
                current.append(pair.0)
                current.append(pair.1)
                index += 2
            } else {
                current.append(try await workspace.study(first))
                index += 1
            }
        }
        return current
    }
}

private struct PublicResearchFile: FileDocument {
    static var readableContentTypes: [UTType] { [.plainText, .commaSeparatedText, .json, markdown] }
    static var markdown: UTType { UTType(filenameExtension: "md") ?? .plainText }
    let bytes: Data
    init(_ text: String) { bytes = Data(text.utf8) }
    init(configuration: ReadConfiguration) throws {
        guard let data = configuration.file.regularFileContents else { throw CocoaError(.fileReadCorruptFile) }
        bytes = data
    }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: bytes)
    }
}

struct ResearchExport: View {
    let title: String
    let name: String
    let text: String
    var csv = false
    var json = false
    var prepare: (() -> String?)? = nil
    @State private var document: PublicResearchFile?
    @State private var open = false
    @State private var feedback: String?
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Button(title, systemImage: "square.and.arrow.down") {
                // Freeze the export at tap time, including the current draft notes.
                let content = prepare?() ?? text
                guard !content.isEmpty else { feedback = "Couldn’t prepare the file."; return }
                feedback = nil
                document = PublicResearchFile(content)
                open = true
            }
                .buttonStyle(.bordered).frame(minHeight: 44).disabled(prepare == nil && text.isEmpty)
                .accessibilityIdentifier(json ? "plan.json" : (csv ? "comparison.csv" : "receipt.markdown"))
            if let feedback { Caption(feedback) }
        }
        .fileExporter(isPresented: $open, document: document,
                      contentType: json ? .json : (csv ? .commaSeparatedText : PublicResearchFile.markdown),
                      defaultFilename: name) { result in
            switch result {
            case .success(let url): feedback = "Saved " + url.lastPathComponent
            case .failure: feedback = "Couldn’t save the file. Choose another location."
            }
        }
    }
}

private struct ComparisonEvidence: View {
    let info: Datum
    let demo: Bool
    var body: some View {
        let items = info["rows"].list
        if !items.isEmpty {
            Surface(gap: 8) {
                Label("Reporting periods", systemImage: "chart.bar.doc.horizontal").font(.headline.weight(.medium))
                PDFAction(title:"Comparison PDF") {
                    let lines = items.map { row in
                        [row["symbol"].text, row["end"].text, row["basis"].text, row["currency"].text, "Revenue " + row["revenue"].text].joined(separator:" · ")
                    }
                    return ResearchPages(name:demo ? "Sample comparison" : "Comparison",stamp:ISO8601DateFormatter().string(from:Date()),sections:[.init(title:"Reporting periods",rows:lines)])
                }
                Caption("Trailing 12 months when available, otherwise annual. Compare dates, currency and accounting basis.")
                DeviceExplanation(evidence: items.filter { $0["comparable"].raw as? Bool == true }.prefix(5).map { row in
                    [row["symbol"].text,row["end"].text,"Operating margin",row["margin"].text,"Free cash flow margin",row["fcfMargin"].text].joined(separator:" ")
                }.joined(separator:"\n"))
                ForEach(items.indices, id: \.self) { index in
                    let row = items[index]
                    let currency = row["currency"].string ?? ""
                    Divider()
                    DisclosureGroup {
                        ValueLine("Sector", row["sector"].text)
                        ValueLine("Start", stampText(row["start"].string))
                        ValueLine("Basis", row["basis"].text + " · " + row["currency"].text)
                        ValueLine("Revenue", figure(row["revenue"].numeric, "money", currency))
                        ValueLine("Operating margin", figure(row["margin"].numeric, "%"))
                        ValueLine("FCF margin", figure(row["fcfMargin"].numeric, "%"))
                        ValueLine("Net debt", figure(row["netDebt"].numeric, "money", currency))
                        ValueLine("Forward P/E", multiple(row["forwardPE"].numeric))
                        Caption("Retrieved " + stampText(row["asOf"].string))
                    } label: {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(row["symbol"].text + " · " + row["scope"].text).font(.subheadline.weight(.medium))
                            Caption(stampText(row["end"].string))
                            if row["comparable"].raw as? Bool != true {
                                Label("Inputs missing or misaligned", systemImage: "exclamationmark.triangle")
                                    .font(.caption).foregroundStyle(Paint.amber)
                            }
                        }.frame(minHeight: 44)
                    }
                }
                if let csv = info["csv"].string {
                    ResearchExport(title: "Export comparison · CSV", name: demo ? "sample-comparison.csv" : "auryn-comparison.csv", text: csv, csv: true)
                }
            }
        }
    }
    private func multiple(_ value: Double?) -> String {
        guard let value else { return "—" }
        return value > 0 ? figure(value, "×") : "N/M"
    }
}

private struct PeerResult: View {
    @Environment(\.dynamicTypeSize) private var textSize
    struct Plot: Identifiable, Sendable {
        let symbol: String
        let date: String
        let change: Double
        var id: String { symbol + "|" + date }
    }
    let output: Datum
    let months: Int
    let samples: [Plot]

    nonisolated static func points(_ output: Datum) -> [Plot] {
        output["chart"]["series"].list.flatMap { line -> [Plot] in
            let symbol = line["symbol"].text
            return line["points"].list.compactMap { point in
                guard let value = point["change"].numeric else { return nil }
                return Plot(symbol: symbol, date: point["date"].text, change: value)
            }
        }
    }
    var body: some View {
        let list = output["comparison"]["rows"].list
        let chart = output["chart"]
        if samples.isEmpty { Caption(chart["reason"].string ?? "No common trading dates.") }
        else {
            Text("Price return (%)").font(.headline.weight(.medium))
            Chart(samples) { p in
                LineMark(x: .value("Day", p.date), y: .value("Return", p.change)).foregroundStyle(by: .value("Symbol", p.symbol))
            }.chartXAxis(.hidden).frame(height: 190)
            Caption(chart["start"].text + " – " + chart["end"].text + " · Common trading dates")
        }
        ForEach(list.indices, id: \.self) { index in
            let row = list[index]
            let company = row["company"]
            TickerButton(symbol: company["symbol"].text) {
                VStack(alignment: .leading, spacing: 9) {
                    HStack {
                        Text(company["symbol"].text).fontWeight(.medium)
                        Text(company["name"].text).font(.subheadline).foregroundStyle(Paint.muted)
                        Spacer()
                        Image(systemName: "chevron.right").font(.caption)
                    }
                    readings(row)
                    let context = [row["periodBasis"].string, row["end"].string].compactMap { $0 }
                    if !context.isEmpty { Caption(context.joined(separator: " · ")) }
                }.padding(.vertical, 7)
            }
            Divider()
        }
        Text("Peer median · excludes " + (list.first?["company"]["symbol"].text ?? "subject")).font(.headline.weight(.medium))
        readings(output["comparison"]["medians"])
    }
    private func readings(_ row: Datum) -> some View {
        let layout = textSize > .xLarge
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
            : AnyLayout(HStackLayout(alignment: .top, spacing: 10))
        return layout { metrics(row) }
    }
    @ViewBuilder private func metrics(_ row: Datum) -> some View {
        Readout(name: "Revenue growth", value: figure(row["growth"].numeric,"%"))
        Readout(name: "Operating margin", value: figure(row["margin"].numeric,"%"))
        Readout(name: "\(months)M return", value: pct(row["change"].numeric), color: Paint.direction(row["change"].numeric))
    }
}

struct ScenarioDesk: View {
    private let fields = ["capacity","revenuePerUnit","utilization","fcfMargin","years","multiple","netDebt","shares","dilution","discount"]
    private let bankFields = ["book","roe","cost","growth"]
    private let titles = ["capacity":"Capacity (units)","revenuePerUnit":"Revenue per unit ($)","utilization":"Utilization (%)",
                          "fcfMargin":"FCF margin (%)","years":"Years","multiple":"Exit FCF multiple","netDebt":"Net debt ($)",
                          "shares":"Shares outstanding","dilution":"Annual dilution (%)","discount":"Discount rate (%)",
                          "book":"Book per share ($)","roe":"Return on equity (%)","cost":"Cost of equity (%)","growth":"Growth (%)"]
    @State private var bank = false
    @State private var values: [String:Double] = ["capacity":1000000, "revenuePerUnit":100, "utilization":85, "fcfMargin":18, "years":5,
         "multiple":16, "netDebt":10000000, "shares":10000000, "dilution":2, "discount":10, "book":28, "roe":15, "cost":10, "growth":4]
    @State private var result = Datum.empty
    @State private var lastInput: [String:Double]?
    @State private var problem = ""
    private var keys: [String] { bank ? bankFields : fields }
    private var input: [String:Double] { values.filter { keys.contains($0.key) } }
    // Keep the input grid stationary during edits. Hide the previous values
    // from sight and VoiceOver while reserving their space for the new result.
    private func scenarioResult(_ requested: [String:Double]) -> some View {
        let pending = lastInput != requested
        let value = result[bank ? "value" : "perShare"].numeric
        return VStack(alignment: .leading, spacing: 6) {
            ReadingValue(value: figure(value, "money"))
                .font(.system(.title, design: .rounded, weight: .medium))
                .monospacedDigit()
            if bank {
                ValueLine("Justified price / book", figure(result["justifiedMultiple"].numeric, "ratio"))
            } else {
                ValueLine("Revenue", figure(result["revenue"].numeric, "money"))
                ValueLine("Free cash flow", figure(result["fcf"].numeric, "money"))
                ValueLine("Exit equity", figure(result["futureEquity"].numeric, "money"))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .redacted(reason: pending ? .placeholder : [])
        .accessibilityHidden(pending)
        .overlay { if pending { ActivityMark() } }
    }

    var body: some View {
        let requested = input
        let isBank = bank
        VStack(alignment: .leading, spacing: 14) {
            Picker("Business model", selection: $bank) { Text("Operating").tag(false); Text("Bank").tag(true) }.aurynChoice(minimum: 196)
            AuroraPanel(tint: Paint.violet) {
                Caption("Illustrative value per share · USD")
                if lastInput == requested && !problem.isEmpty { Caption(problem) }
                else { scenarioResult(requested) }
            }
            Caption("Start with example inputs, then replace them with your own assumptions. Dollar values use whole dollars.")
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 155), spacing: 12, alignment: .bottom)], spacing: 13) {
                ForEach(keys, id: \.self) { key in
                    VStack(alignment: .leading, spacing: 6) {
                        Text(titles[key] ?? key).font(.caption.weight(.medium)).foregroundStyle(Paint.muted)
                        TextField(titles[key] ?? key, value: Binding(get: { values[key] ?? 0 }, set: { values[key] = $0 }), format: .number)
                            .keyboardType(.numbersAndPunctuation).padding(11).background(Paint.soft, in: RoundedRectangle(cornerRadius: 11))
                    }
                }
            }
            DisclosureGroup("How this works") {
                Text(bank ? "Tangible book value per share times (ROE − growth) divided by (cost of equity − growth)." :
                    "Capacity × utilization × revenue per unit gives revenue. Apply the cash flow margin and exit multiple, subtract net debt and discount the result across diluted shares.").padding(.vertical, 10)
            }
        }.task(id: requested) {
            guard requested != lastInput else { return }
            let mode = isBank ? "bank" : "scenario"
            do {
                if lastInput != nil { try await Task.sleep(for: .milliseconds(120)) }
                let model = try await Calculations.shared.call(Datum(["mode":mode,"input":requested]))
                try Task.checkCancellation()
                guard requested == input else { return }
                result = model
                lastInput = requested
                problem = model.missing ? (isBank ? "Growth must be below cost of equity and ROE." : "Check positive values, percentages and a horizon of 1–15 years.") : ""
            } catch {
                guard !Task.isCancelled, requested == input else { return }
                lastInput = requested
                problem = failureText(error)
                result = .empty
            }
        }
    }
}

struct PlanDesk: View {
    @EnvironmentObject private var store: Store
    let data: Snapshot
    @State private var amount = ""
    @State private var cap = 20
    @State private var selected = Set<String>()
    @State private var plan: Datum?
    @State private var issue = ""
    @State private var reason = ""
    @State private var initialized = false
    private struct Revision: Equatable {
        let intent: [String]
        let quotes: [String]
    }
    @State private var calculated: Revision?
    private var inputs: Revision {
        guard !amount.isEmpty else { return Revision(intent: [], quotes: []) }
        var keys = [amount, String(cap), selected.sorted().joined(separator: ",")]
        var relevant = selected
        for p in data.workspace.positions {
            if p.assetType != "cash" { relevant.insert(p.symbol) }
            keys.append("\(p.symbol)|\(p.quantity)|\(p.assetType)|\(p.cost)|\(p.currency ?? "")")
        }
        var observations: [String] = []
        // Only holding and candidate quotes affect this plan. Also track
        // class-share spellings so the shared engine can resolve aliases.
        for symbol in data.symbols where relevant.contains(symbol) || symbol.contains(".") || symbol.contains("-") {
            let row = store.quote(for: symbol)
            observations.append("\(symbol)|\(row?.price ?? 0)|\(row?.quote?.asOf ?? "")|\(row?.quote?.stale ?? false)")
        }
        return Revision(intent: keys, quotes: observations)
    }
    private var budgetCents: Int? {
        let trimmed = amount.trimmingCharacters(in: .whitespacesAndNewlines)
        let normalized = Locale.current.decimalSeparator == "," ? trimmed.replacingOccurrences(of: ",", with: ".") : trimmed
        guard normalized.range(of: #"^\d+(\.\d{1,2})?$"#, options: .regularExpression) != nil,
              let dollars = Double(normalized), dollars > 0, dollars <= 100000000 else { return nil }
        return Int((dollars * 100).rounded())
    }
    private func draft(_ result: Datum) -> String? {
        guard let budgetCents, result["complete"].raw as? Bool == true else { return nil }
        let value: [String:Any] = [
            "kind":"holdings-aware-research-draft", "createdAt":ISO8601DateFormatter().string(from: Date()),
            "currency":"USD", "budgetCents":budgetCents, "capPercent":cap,
            "method":"Equal final dollar targets for selected holdings. Weight caps include retained contributions and exclude existing cash.",
            "sampleData":data.demo, "reason":reason, "result":result.raw
        ]
        guard let bytes = try? JSONSerialization.data(withJSONObject:value, options:[.prettyPrinted, .sortedKeys]) else { return nil }
        return String(decoding: bytes, as: UTF8.self)
    }
    var body: some View {
        let revision = inputs
        VStack(alignment: .leading, spacing: 15) {
            Caption("Plan a contribution across selected USD investments. Existing cash is excluded. No orders are sent.")
            TextField("Contribution in USD", text: $amount).keyboardType(.decimalPad).textFieldStyle(.roundedBorder)
            Stepper("Maximum per company · \(cap)%", value: $cap, in: 1...100)
            DisclosureGroup("Choose companies · \(selected.count) of 30") {
                LazyVStack(spacing: 0) {
                    ForEach(data.symbols, id: \.self) { symbol in
                        Toggle(symbol, isOn: Binding(get: { selected.contains(symbol) }, set: { add in
                            if add { selected.insert(symbol) } else { selected.remove(symbol) }
                        })).frame(minHeight: 44).disabled(selected.count >= 30 && !selected.contains(symbol))
                    }
                }
            }
            if amount.isEmpty { Caption("Enter an amount and select companies to see the allocation.") }
            if !issue.isEmpty { Caption(issue) }
            if let plan, calculated?.intent == revision.intent {
                // Keep the editor mounted through market updates. Only export
                // a result that matches both the form and the current prices.
                if let retained = plan["retainedCents"].numeric {
                    ValueLine("Keep in cash", money(retained / 100))
                }
                Caption(plan["retainedReason"].text)
                let rows = plan["rows"].list
                ForEach(rows.indices, id: \.self) { i in
                    let row = rows[i]
                    Divider()
                    ValueLine(row["symbol"].text, row["contributionCents"].numeric.map { money($0 / 100) } ?? "—")
                    if let current = row["currentCents"].numeric { ValueLine("Current value", money(current/100)) }
                    HStack {
                        Readout(name: "Current weight", value: figure(row["currentWeight"].numeric,"%"))
                        Readout(name: "After contribution", value: figure(row["afterWeight"].numeric,"%"), color: Paint.violet)
                    }
                    if let reason = row["reason"].string { Caption(reason) }
                }
                if plan["complete"].raw as? Bool == true {
                    TextField("Why these companies? What would change your mind?", text: $reason, axis: .vertical)
                        .lineLimit(2...6).textFieldStyle(.roundedBorder)
                    Caption("The file includes your notes, holding values and draft amounts. Only save it somewhere private.")
                    ResearchExport(title: calculated == revision ? "Save draft · JSON" : "Updating prices…",
                                   name: "auryn-monthly-research-plan.json", text: "", json: true,
                                   prepare: { calculated == inputs ? draft(plan) : nil })
                        .disabled(calculated != revision)
                }
            }
        }.onAppear {
            guard !initialized else { return }
            initialized = true
            let holdings = data.workspace.positions.filter { $0.assetType != "cash" }.map(\.symbol)
            selected = Set(Set(holdings).sorted().prefix(30))
        }.onChange(of: data.symbols) { _, symbols in selected.formIntersection(symbols) }
        .task(id: revision) {
            if calculated?.intent != revision.intent { plan = nil }
            issue = ""
            guard !amount.isEmpty else { return }
            do { try await Task.sleep(for:.milliseconds(220)) } catch { return }
            await calculate()
        }
    }
    private func calculate() async {
        let keys = inputs
        guard let budgetCents, !selected.isEmpty else {
            plan = nil
            issue = "Choose companies and enter a positive amount with at most two decimal places."
            return
        }
        var prices: [String:Any] = [:]
        for (key, row) in store.quotes {
            if let value = row.price, let stamp = row.quote?.asOf {
                prices[key] = ["price":value, "currency":"USD", "stale":row.quote?.stale ?? false, "asOf":stamp] as [String:Any]
            }
        }
        let positions: [[String:Any]] = data.workspace.positions.map { p in
            ["symbol":p.symbol, "quantity":p.quantity, "cost":p.cost, "assetType":p.assetType, "currency":p.currency ?? ""]
        }
        let now = data.demo ? (data.symbols.compactMap { parseStamp(Datum.examples[$0]["retrievedAt"].string) }.max() ?? Date()) : Date()
        let input: [String:Any] = ["positions":positions,"quotes":prices,"candidates":selected.sorted(),"capPercent":cap,
                                   "budgetCents":budgetCents, "now":now.timeIntervalSince1970*1000]
        do {
            let answer = try await Calculations.shared.call(Datum(["mode":"monthly","input":input]))
            guard !Task.isCancelled, keys == inputs else { return }
            issue = answer["issues"].list.map(\.text).joined(separator: "\n")
            calculated = keys
            plan = answer
        } catch {
            guard !Task.isCancelled, keys == inputs else { return }
            plan = nil
            issue = failureText(error)
        }
    }
}

struct ImportPanel: View {
    @EnvironmentObject private var store: Store
    let owner: Bool
    @State private var picker = false
    @State private var preview: Datum?
    @State private var confirm = false
    @State private var message = ""
    @State private var sandbox: Datum?
    @State private var requestID = UUID().uuidString
    @State private var running = false
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            SectionTitle("Import holdings")
            Caption("Choose up to 200 rows. Each row adds a position, including duplicates. Column order can vary. Use USD average cost per unit.")
            Text("symbol,quantity,cost,currency\nMSFT,5,301.50,USD").font(.system(.footnote, design: .monospaced)).textSelection(.enabled)
                .padding(14).frame(maxWidth: .infinity, alignment: .leading).background(Paint.soft, in: RoundedRectangle(cornerRadius: 12))
            Button("Select CSV file", systemImage: "folder") { picker = true }.buttonStyle(.bordered)
            if let preview {
                let list = preview.list
                ForEach(list.indices, id: \.self) { i in
                    let row = list[i]
                    ValueLine(row["symbol"].text, row["quantity"].text + " × " + figure(row["cost"].numeric,"money"))
                }
                Button("Review import · \(list.count) rows") { confirm = true }.buttonStyle(SolidAction())
            }
            if !message.isEmpty { Caption(message) }
            if owner {
                Divider()
                SectionTitle("Broker sandbox")
                Caption("Test Plaid using fictional holdings on your configured test server. No personal brokerage account is connected.")
                Button("Run sandbox check") { Task { await run(sandboxOnly: true) } }
                if let sandbox { DetailTree(value: sandbox) }
            }
            if running { WaitingLine("Running analysis") }
        }.disabled(running)
        .fileImporter(isPresented: $picker, allowedContentTypes: [.commaSeparatedText, .plainText]) { result in
            Task { await parse(result) }
        }
        .confirmationDialog("Append these holdings to your saved portfolio?", isPresented: $confirm, titleVisibility: .visible) {
            Button("Add positions") { Task { await run(sandboxOnly: false) } }
        }
    }
    private func parse(_ result: Result<URL,Error>) async {
        preview = nil; message = ""; running = true
        defer { running = false }
        do {
            let url = try result.get()
            let scope = url.startAccessingSecurityScopedResource()
            defer { if scope { url.stopAccessingSecurityScopedResource() } }
            let content = try await Task.detached {
                let handle = try FileHandle(forReadingFrom: url)
                defer { try? handle.close() }
                guard let bytes = try handle.read(upToCount: 400001), bytes.count <= 400000, let text = String(data: bytes, encoding: .utf8) else { throw RequestFailure(code: 422) }
                return text
            }.value
            let rows = try await Calculations.shared.call(Datum(["mode":"csv","input":content]))
            guard !rows.list.isEmpty else { throw RequestFailure(code: 422) }
            requestID = UUID().uuidString
            preview = rows
        } catch { message = "Couldn’t read the CSV. Check its headers, symbols, quantities, average costs and USD currency." }
    }
    private func run(sandboxOnly: Bool) async {
        guard !running else { return }
        running = true; message = ""
        defer { running = false }
        do {
            if sandboxOnly { sandbox = try await store.post("owner/broker-sandbox", [:]) }
            else if let preview {
                let response = try await store.post("portfolio-import", ["rows":preview.raw,"requestId":requestID])
                guard !response["imported"].missing else { throw RequestFailure(code: 422) }
                self.preview = nil
                message = "Import saved."
                await store.refresh()
            }
        } catch { message = failureText(error) }
    }
}

import UIKit

struct ResearchPages: Sendable {
    struct Section: Sendable {
        let title: String
        let rows: [String]
        var plot: [Double] = []
    }
    let name: String
    let stamp: String
    let sections: [Section]

    static func company(_ study: CompanyStudy, allowed: Set<String>, full: Bool, sample: Bool) -> ResearchPages {
        let r = study.source
        let q = r["quote"]
        let stamp = r["retrievedAt"].text
        let prefix = sample ? "Sample · " : ""
        var lines = [prefix + study.symbol + " · " + q["currency"].text + " " + q["price"].text,
                     q["session"].text + " · " + q["asOf"].text + (q["stale"].raw as? Bool == true ? " · Older quote" : "")]
        if allowed.contains(Lens.atlas.rawValue), let detail = study.atlas["decision"]["explanation"]["detail"].string {
            lines.append(detail)
        }
        var plot: [Double] = []
        if allowed.contains(Lens.chart.rawValue) {
            let cut = String(stamp.prefix(10))
            let bars = r["history"].list.filter { $0["time"].text < cut && ($0["close"].numeric ?? 0) > 0 }.sorted { $0["time"].text < $1["time"].text }.suffix(252)
            plot = bars.compactMap { $0["close"].numeric }
            if let first = bars.first, let last = bars.last {
                lines.append("Closing prices · " + first["time"].text + " to " + last["time"].text)
            }
        }
        if allowed.contains(Lens.financials.rawValue) {
            let annual = r["facts"].list.filter { $0["scope"].text == "annual" && !$0["start"].text.isEmpty && $0["value"].numeric != nil }.sorted { $0["filed"].text > $1["filed"].text }
            let sales = annual.filter { $0["metric"].text == "revenue" }.sorted { $0["end"].text > $1["end"].text }
            if let latest = sales.first, let revenue = latest["value"].numeric, revenue > 0 {
                let matched = annual.filter { f in
                    ["basis","unit","currency"].allSatisfy { f[$0].text == latest[$0].text }
                }
                let period = matched.filter { $0["start"].text == latest["start"].text && $0["end"].text == latest["end"].text }
                if let profit = period.first(where: { $0["metric"].text == "netIncome" })?["value"].numeric {
                    lines.append("AURYN  /  Earnings quality · Year ended " + latest["end"].text)
                    lines.append(String(format:"Net margin was %.1f%%. A one-point drop at unchanged sales would reduce annual earnings by %.2f million ",100*profit/revenue,revenue/100000000) + latest["currency"].text + ".")
                    if profit > 0, let cash = period.first(where: { $0["metric"].text == "operatingCashFlow" })?["value"].numeric {
                        let follow = cash >= profit ? "Check how much remained after capital spending." : "Check whether receivables or inventory absorbed cash."
                        lines.append(String(format:"Operating cash flow was %.2fx net income. ",cash/profit) + follow)
                    }
                }
            }
        }
        var pages = [Section(title:r["company"]["name"].text, rows:lines, plot:plot)]
        if full && allowed.contains(Lens.financials.rawValue) {
            let facts = r["facts"].list.sorted { a,b in
                if a["end"].text == b["end"].text { return a["filed"].text > b["filed"].text }
                return a["end"].text > b["end"].text
            }
            for (key,title) in [("revenue","Revenue"),("netIncome","Net income"),("operatingCashFlow","Operating cash flow"),("debt","Debt"),("cash","Cash"),("eps","Earnings per share"),("shares","Shares outstanding")] {
                let group = facts.filter { $0["metric"].text == key && ["annual","instant"].contains($0["scope"].text) && $0["value"].numeric != nil }
                guard let last = group.first else { continue }
                var dates = Set<String>()
                let rows = group.filter { f in
                    ["currency","basis","scope","unit"].allSatisfy { f[$0].text == last[$0].text } && dates.insert(f["end"].text).inserted
                }.prefix(6).reversed()
                let values = rows.map { f in [f["end"].text,f["value"].text,f["currency"].string ?? f["unit"].text,f["form"].text,f["basis"].text].joined(separator:" · ") }
                pages.append(Section(title:title, rows:values, plot:rows.compactMap { $0["value"].numeric }))
            }
        }
        if full && allowed.contains(Lens.news.rawValue) {
            let filings = r["filings"].list.sorted { $0["date"].text > $1["date"].text }.prefix(12)
            if !filings.isEmpty {
                pages.append(Section(title:"Filing library", rows:filings.flatMap { f in
                    var output = [f["date"].text + " · " + f["form"].text + " · " + f["title"].text]
                    if let url = f["url"].string, url.hasPrefix("https://") { output.append(url) }
                    return output
                }))
            }
        }
        return ResearchPages(name:prefix + study.symbol, stamp:stamp, sections:pages)
    }

    func render() -> Data {
        let bounds = CGRect(x:0,y:0,width:612,height:792)
        let ink = UIColor(red:0.055, green:0.10, blue:0.20, alpha:1)
        let teal = UIColor(red:0.01, green:0.40, blue:0.39, alpha:1)
        return UIGraphicsPDFRenderer(bounds:bounds).pdfData { context in
            var y: CGFloat = 0
            var index = 0
            func draw(_ text:String,_ x:CGFloat,_ top:CGFloat,_ size:CGFloat,_ color:UIColor,_ bold:Bool = false) {
                let font = UIFont.systemFont(ofSize:size,weight:bold ? .semibold : .regular)
                (text as NSString).draw(at:CGPoint(x:x,y:top),withAttributes:[.font:font,.foregroundColor:color])
            }
            func start() {
                context.beginPage()
                index += 1
                let logo = context.cgContext
                for (x,top,tint) in [(49,37,UIColor.systemIndigo),(60,29,teal),(60,45,UIColor.systemOrange)] {
                    logo.saveGState()
                    logo.translateBy(x:CGFloat(x),y:CGFloat(top))
                    logo.rotate(by:CGFloat.pi/4)
                    logo.setFillColor(tint.cgColor)
                    logo.fill(CGRect(x:-5.5,y:-5.5,width:11,height:11))
                    logo.restoreGState()
                }
                draw("A U R Y N",76,28,15,ink,true)
                draw(String(name.prefix(23)),177,30,10,ink)
                draw(String(stamp.prefix(19)),424,30,10,ink)
                draw("Research only · Verify the original disclosures",42,752,10,ink)
                draw(String(index),537,752,11,teal,true)
                y = 76
            }
            func paragraph(_ value:String,heading:Bool = false) {
                let font = UIFont.systemFont(ofSize:heading ? 24 : 12,weight:heading ? .bold : .regular)
                let attrs:[NSAttributedString.Key:Any] = [.font:font,.foregroundColor:ink]
                var rest = value[...]
                while !rest.isEmpty {
                    var count = min(rest.count,450)
                    if count < rest.count, let gap = rest.prefix(count).lastIndex(of:" ") {
                        count = max(1,rest.distance(from:rest.startIndex,to:gap)+1)
                    }
                    let block = String(rest.prefix(count)) as NSString
                    let h = ceil(block.boundingRect(with:CGSize(width:528,height:10000),options:[.usesLineFragmentOrigin,.usesFontLeading],attributes:attrs,context:nil).height)+5
                    if y+h>725 { start() }
                    let rect = CGRect(x:42,y:y,width:528,height:h)
                    block.draw(with:rect,options:[.usesLineFragmentOrigin,.usesFontLeading],attributes:attrs,context:nil)
                    if value.hasPrefix("https://"),let url=URL(string:value),url.host != nil { context.setURL(url, for:rect) }
                    y += h+12
                    rest = rest.dropFirst(count)
                }
            }
            for section in sections {
                start()
                paragraph(section.title,heading:true)
                let values = section.plot
                if values.count>1, let lo = values.min(), let hi = values.max() {
                    let cg = context.cgContext
                    cg.setFillColor(teal.withAlphaComponent(0.06).cgColor)
                    cg.fill(CGRect(x:42,y:y,width:528,height:180))
                    for step in 0...3 {
                        let top = y+18+CGFloat(step)*47
                        let label = hi-(hi-lo)*Double(step)/3
                        draw(String(format:"%.4g",label),49,top-6,10,ink)
                        cg.setStrokeColor(teal.withAlphaComponent(0.2).cgColor)
                        cg.move(to:CGPoint(x:124,y:top));cg.addLine(to:CGPoint(x:554,y:top));cg.strokePath()
                    }
                    cg.setStrokeColor(teal.cgColor);cg.setLineWidth(2)
                    for (i,v) in values.enumerated() {
                        let x = 124+430*CGFloat(i)/CGFloat(values.count-1)
                        let point = CGPoint(x:x,y:y+18+141*CGFloat(hi==lo ? 0.5 : (hi-v)/(hi-lo)))
                        if i==0 { cg.move(to:point) } else { cg.addLine(to:point) }
                    }
                    cg.strokePath()
                    y += 200
                }
                for row in section.rows { paragraph(row) }
            }
        }
    }
}

private struct AurynPDFFile: FileDocument {
    static var readableContentTypes:[UTType] { [.pdf] }
    let bytes:Data
    init(_ bytes:Data){ self.bytes=bytes }
    init(configuration:ReadConfiguration) throws { throw CocoaError(.fileReadUnsupportedScheme) }
    func fileWrapper(configuration:WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents:bytes) }
}

private struct EquityDownload: Decodable, Sendable { let symbol:String; let asOf:String; let pdf:String }
struct PDFAction: View {
    @EnvironmentObject private var reportStore:Store
    var onlineSymbol:String? = nil
    let title:String
    let prepare: () -> ResearchPages
    @State private var document:AurynPDFFile?
    @State private var open=false
    @State private var busy=false
    @State private var message=""
    @State private var filename="AURYN"
    var body:some View {
        VStack(alignment:.leading) {
            Button(busy ? "Preparing…" : title,systemImage:"arrow.down.doc") {
                busy=true
                message=""
                let book=prepare()
                filename="AURYN-"+book.name.replacingOccurrences(of:"/",with:"-")+"-"+title
                Task {
                    let bytes:Data
                    if let ticker=onlineSymbol {
                        do {
                            let file:EquityDownload = try await reportStore.request("research/"+symbolPath(ticker),["format":"equity-pdf"])
                            guard file.symbol == ticker, let value=Data(base64Encoded:file.pdf), value.starts(with:Data("%PDF-".utf8)) else {throw URLError(.cannotDecodeContentData)}
                            bytes=value
                            filename="AURYN-"+ticker+"-"+String(file.asOf.prefix(10))
                        } catch {
                            busy=false
                            message="Full research requires the updated AURYN service and a connection. Retry or save the brief."
                            return
                        }
                    } else {
                        bytes = await Task.detached(priority:.userInitiated){book.render()}.value
                    }
                    busy=false
                    if bytes.isEmpty { message="Could not create the report. Try again.";return }
                    document=AurynPDFFile(bytes)
                    open=true
                }
            }.disabled(busy).frame(minHeight:44)
            if !message.isEmpty { Caption(message) }
        }.fileExporter(isPresented:$open,document:document,contentType:.pdf,defaultFilename:filename) { result in
            document=nil
            switch result {
            case .success: message="PDF saved."
            case .failure(let error): message=(error as NSError).code == NSUserCancelledError ? "" : "Choose another destination and try again."
            }
        }
    }
}
