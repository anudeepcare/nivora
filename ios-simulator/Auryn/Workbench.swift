import SwiftUI
import Charts
import UniformTypeIdentifiers

struct PeerDesk: View {
    @EnvironmentObject private var store: Store
    let data: Snapshot
    @State private var text = ""
    @State private var months = 12
    @State private var output: Datum?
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
        (2...5).contains(symbols.count) && symbols.allSatisfy { validTicker($0) && (!data.demo || data.symbols.contains($0)) }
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
            if data.demo { Caption("Choose two to five examples · " + data.symbols.joined(separator: ", ")) }
            else if !data.automaticReports { Caption("First symbol against up to four peers. New company reports can count toward your research limit.") }
            HStack {
                Picker("Period", selection: $months) {
                    Text("3M").tag(3)
                    Text("6M").tag(6)
                    Text("1Y").tag(12)
                }.pickerStyle(.segmented)
                .onChange(of: months) { _,_ in if !reports.isEmpty { Task { await load() } } }
                Button(working ? "Loading…" : "Compare") { Task { await load() } }.buttonStyle(.borderedProminent).disabled(!valid)
            }
            if !status.isEmpty { Caption(status) }
            if let output {
                PeerResult(output: output, months: months)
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
            if reports.map(\.symbol) != symbols {
                var current: [CompanyStudy] = []
                for symbol in symbols { current.append(try await store.study(symbol)) }
                reports = current
            }
            guard let base = reports.first else { return }
            output = try await Calculations.shared.call(Datum(["mode":"peers","months":months,"r":base.source.raw,
                                                              "peers":reports.dropFirst().map { $0.source.raw }]))
        } catch { output = nil; status = failureText(error) }
    }
}

private struct PeerResult: View {
    @Environment(\.dynamicTypeSize) private var textSize
    struct Plot: Identifiable {
        let symbol: String
        let date: String
        let change: Double
        var id: String { symbol + "|" + date }
    }
    let output: Datum
    let months: Int
    private var points: [Plot] {
        output["chart"]["series"].list.flatMap { line -> [Plot] in
            line["points"].list.compactMap { point in
                guard let value = point["change"].numeric else { return nil }
                return Plot(symbol: line["symbol"].text, date: point["date"].text, change: value)
            }
        }
    }
    var body: some View {
        let list = output["comparison"]["rows"].list
        let chart = output["chart"]
        let samples = points
        if samples.isEmpty { Caption(chart["reason"].string ?? "No common trading dates.") }
        else {
            Text("Price return (%)").font(.headline)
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
                        Text(company["symbol"].text).bold()
                        Text(company["name"].text).font(.subheadline).foregroundStyle(.secondary)
                        Spacer()
                        Image(systemName: "chevron.right").font(.caption)
                    }
                    readings(row)
                    Caption(row["periodBasis"].text + " · " + row["end"].text)
                }.padding(.vertical, 7)
            }
            Divider()
        }
        Text("Peer median · excludes " + (list.first?["company"]["symbol"].text ?? "subject")).font(.headline)
        readings(output["comparison"]["medians"])
    }
    private func readings(_ row: Datum) -> some View {
        let layout = textSize.isAccessibilitySize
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
    @State private var problem = ""
    private var keys: [String] { bank ? bankFields : fields }
    private var input: [String:Double] { values.filter { keys.contains($0.key) } }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Picker("Business model", selection: $bank) { Text("Operating").tag(false); Text("Bank").tag(true) }.pickerStyle(.segmented)
            AuroraPanel(tint: Paint.violet) {
                Caption("Illustrative value per share · USD")
                Text(figure(result[bank ? "value":"perShare"].numeric,"money")).font(.system(.largeTitle, design: .rounded, weight: .bold))
                    .monospacedDigit().contentTransition(.numericText())
                if !problem.isEmpty { Caption(problem) }
                else if bank { ValueLine("Justified price / book", figure(result["justifiedMultiple"].numeric,"ratio")) }
                else {
                    HStack {
                        Readout(name: "Revenue", value: figure(result["revenue"].numeric,"money"))
                        Readout(name: "Free cash flow", value: figure(result["fcf"].numeric,"money"))
                        Readout(name: "Exit equity", value: figure(result["futureEquity"].numeric,"money"))
                    }
                }
            }
            Caption("Start with example inputs, then replace them with your own assumptions. Dollar values use whole dollars.")
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 155), spacing: 12, alignment: .bottom)], spacing: 13) {
                ForEach(keys, id: \.self) { key in
                    VStack(alignment: .leading, spacing: 6) {
                        Text(titles[key] ?? key).font(.caption.weight(.medium)).foregroundStyle(.secondary)
                        TextField(titles[key] ?? key, value: Binding(get: { values[key] ?? 0 }, set: { values[key] = $0 }), format: .number)
                            .keyboardType(.numbersAndPunctuation).padding(11).background(Paint.soft, in: RoundedRectangle(cornerRadius: 11))
                    }
                }
            }
            DisclosureGroup("How this works") {
                Text(bank ? "Tangible book value per share times (ROE − growth) divided by (cost of equity − growth)." :
                    "Capacity × utilization × revenue per unit gives revenue. Apply the cash flow margin and exit multiple, subtract net debt and discount the result across diluted shares.").padding(.vertical, 10)
            }
        }.task(id: input) {
            let mode = bank ? "bank" : "scenario"
            do {
                let model = try await Calculations.shared.call(Datum(["mode":mode,"input":input]))
                try Task.checkCancellation()
                result = model
                problem = model.missing ? (bank ? "Growth must be below cost of equity and ROE." : "Check positive values, percentages and a horizon of 1–15 years.") : ""
            } catch { if !Task.isCancelled { problem = failureText(error); result = .empty } }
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
    var body: some View {
        VStack(alignment: .leading, spacing: 15) {
            Caption("Plan a contribution across selected USD investments. Existing cash is excluded. No orders are sent.")
            TextField("Contribution in USD", text: $amount).keyboardType(.decimalPad).textFieldStyle(.roundedBorder)
            Stepper("Maximum per company · \(cap)%", value: $cap, in: 1...100)
            DisclosureGroup("Choose companies · \(selected.count)") {
                ForEach(data.symbols, id: \.self) { symbol in
                    Toggle(symbol, isOn: Binding(get: { selected.contains(symbol) }, set: { add in
                        if add { selected.insert(symbol) } else { selected.remove(symbol) }
                    })).frame(minHeight: 44)
                }
            }
            if amount.isEmpty { Caption("Enter an amount and select companies to see the allocation.") }
            if !issue.isEmpty { Caption(issue) }
            if let plan {
                if let retained = plan["retainedCents"].numeric {
                    ValueLine("Keep in cash", money(retained / 100))
                }
                Caption(plan["retainedReason"].text)
                let rows = plan["rows"].list
                ForEach(rows.indices, id: \.self) { i in
                    let row = rows[i]
                    Divider()
                    ValueLine(row["symbol"].text, money((row["contributionCents"].numeric ?? 0)/100))
                    HStack {
                        Readout(name: "Current weight", value: figure(row["currentWeight"].numeric,"%"))
                        Readout(name: "After contribution", value: figure(row["afterWeight"].numeric,"%"), color: Paint.violet)
                    }
                    if let reason = row["reason"].string { Caption(reason) }
                }
            }
        }.task(id: amount + "|" + String(cap) + "|" + selected.sorted().joined(separator:",")) {
            plan = nil
            issue = ""
            guard !amount.isEmpty else { return }
            do { try await Task.sleep(for:.milliseconds(220)) } catch { return }
            await calculate()
        }
    }
    private func calculate() async {
        plan = nil
        let normalized = Locale.current.decimalSeparator == "," ? amount.replacingOccurrences(of: ",", with: ".") : amount
        guard normalized.range(of: #"^\d+(\.\d{1,2})?$"#, options: .regularExpression) != nil,
              let dollars = Double(normalized), dollars > 0, dollars <= 100000000, !selected.isEmpty else {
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
        let now = data.demo ? (parseStamp("2026-10-17T00:00:00Z") ?? Date()) : Date()
        let input: [String:Any] = ["positions":positions,"quotes":prices,"candidates":selected.sorted(),"capPercent":cap,
                                   "budgetCents":Int((dollars*100).rounded()), "now":now.timeIntervalSince1970*1000]
        do {
            let answer = try await Calculations.shared.call(Datum(["mode":"monthly","input":input]))
            if Task.isCancelled { return }
            issue = answer["issues"].list.map(\.text).joined(separator: "\n")
            plan = answer
        } catch { issue = failureText(error) }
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
            if running { ProgressView() }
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
