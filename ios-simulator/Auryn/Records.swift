import SwiftUI
import Charts

private func decimal(_ input: String) -> Double? {
    let clean = input.trimmingCharacters(in: .whitespacesAndNewlines)
    let normalized = Locale.current.decimalSeparator == "," ? clean.replacingOccurrences(of: ",", with: ".") : clean
    guard normalized.range(of: #"^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)$"#, options: .regularExpression) != nil,
          let n = Double(normalized), n.isFinite, n <= 1e12 else { return nil }
    return n
}

private struct Amount: View {
    let name: String
    @Binding var field: String
    init(_ name: String, _ field: Binding<String>) { self.name = name; _field = field }
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Caption(name)
            TextField("0", text: $field).keyboardType(.decimalPad).monospacedDigit()
                .frame(minHeight: 38).accessibilityLabel(name)
        }
    }
}

struct PositionEditor: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    let item: Workspace.Position?
    var initialSymbol = ""
    @State private var symbol = ""
    @State private var quantity = ""
    @State private var cost = ""
    @State private var currency = "USD"
    @State private var cash = false
    @State private var review = false
    @State private var warning: String?
    @State private var pending = false
    @State private var check = false
    @State private var removing = false

    private var ticker: String { cash ? "USD" : symbol.trimmingCharacters(in: .whitespaces).uppercased() }
    private var code: String { cash ? "USD" : currency.uppercased() }
    private var valid: Bool {
        (decimal(quantity) ?? 0) > 0 && (cash || (ticker != "USD" && validTicker(ticker) && decimal(cost) != nil &&
            code.range(of: #"^[A-Z]{3}$"#, options: .regularExpression) != nil))
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    if item == nil { Toggle("USD cash", isOn: $cash) }
                    if !cash {
                        TextField("Ticker or ETH/USD", text: $symbol).textInputAutocapitalization(.characters)
                            .autocorrectionDisabled().disabled(item != nil)
                    }
                    Amount(cash ? "Cash amount in USD" : "Quantity", $quantity)
                    if !cash {
                        Amount("Average cost per unit", $cost)
                        LabeledContent("Cost currency") {
                            TextField("USD", text: $currency).multilineTextAlignment(.trailing)
                                .textInputAutocapitalization(.characters).autocorrectionDisabled()
                                .accessibilityLabel("Recorded cost currency")
                        }
                    }
                } footer: {
                    Text("Updates your saved holdings only. Enter 0 if your cost is unknown. No broker order is placed.")
                }
                Section {
                    if let warning { Text(warning).font(.footnote).foregroundStyle(.red) }
                    if check {
                        Button("Reload portfolio") { Task { await store.refresh(); dismiss() } }
                    } else {
                        Button("Review holding") {
                            if valid { review = true } else { warning = "Check the ticker, quantity, cost and three-letter currency." }
                        }
                    }
                }
                if let item, !check && store.snapshot?.access.preview == nil {
                    Section {
                        Button("Remove record", role: .destructive) { removing = true }
                            .confirmationDialog("Remove \(number(item.quantity, digits: 10)) \(item.symbol) from saved holdings?", isPresented: $removing, titleVisibility: .visible) {
                                Button("Remove record", role: .destructive) { Task { await remove(item) } }
                                Button("Cancel", role: .cancel) {}
                            } message: { Text("This removes only this record. Your transaction history stays unchanged.") }
                    }
                }
            }
            .scrollDismissesKeyboard(.interactively).disabled(pending)
            .navigationTitle(item == nil ? "Add holding" : "Edit holding").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() }.disabled(pending) } }
            .confirmationDialog(item == nil ? "Add a separate holding?" : "Update this holding?", isPresented: $review, titleVisibility: .visible) {
                Button("Save \(ticker)") { Task { await save() } }
                Button("Cancel", role: .cancel) {}
            } message: {
                Text(cash ? "\(quantity) USD" : "\(ticker) · \(quantity) units at \(cost) \(code) each")
            }
            .onAppear {
                guard let item else { symbol = initialSymbol; return }
                symbol = item.symbol
                quantity = String(item.quantity)
                cost = String(item.cost)
                currency = item.currency ?? ""
                cash = item.assetType == "cash"
            }
        }.interactiveDismissDisabled(pending)
    }

    private func remove(_ item: Workspace.Position) async {
        guard !pending, !check, let snapshot = store.snapshot, !snapshot.demo, snapshot.access.preview == nil else { return }
        pending = true
        defer { pending = false }
        do {
            try await store.save("workspace", values: ["op":"remove-position", "id":item.id])
            await store.refresh(forcePrices: false)
            dismiss()
        } catch {
            check = true
            warning = "Removal couldn’t be confirmed. Reload the portfolio before retrying."
        }
    }

    private func save() async {
        guard valid, !pending, let units = decimal(quantity), let basis = (cash ? Optional(1.0) : decimal(cost)) else { return }
        pending = true
        defer { pending = false }
        var payload: [String: Any] = ["op": "position", "symbol": ticker, "quantity": units,
            "cost": basis, "currency": code, "assetType": cash ? "cash" : (ticker.contains("/") ? "crypto" : "stock")]
        if let item { payload["id"] = item.id }
        do {
            try await store.save("workspace", values: payload)
            await store.refresh(forcePrices: false)
            dismiss()
        } catch {
            check = true
            warning = "Save couldn’t be confirmed. Reload and check your holdings before entering it again."
        }
    }
}

struct BalanceResponse: Decodable {
    struct Values: Decodable {
        let margin_debt: Double
        let managed_value: Double?
        let updated_at: String?
    }
    let balances: Values?
}

struct BalancePage: View {
    @EnvironmentObject private var store: Store
    let summary: PortfolioSummary
    let showValue: Bool
    @State private var record: BalanceResponse?
    @State private var managed = ""
    @State private var debt = ""
    @State private var error: String?
    @State private var edit = false
    @State private var confirm = false
    @State private var pending = false

    var body: some View {
        NavigationStack {
            Form {
                if let error { Section { RetryLine(message: error) { Task { await load() } } } }
                if let record {
                    let saved = record.balances
                    Section("Recorded amounts · USD") {
                        ValueLine("USD cash", money(summary.cash))
                        if summary.partialCash { Caption("Cash with unconfirmed currency is excluded.") }
                        ValueLine("Managed", saved?.managed_value.map { money($0) } ?? "Unrecorded")
                        ValueLine("Margin debt", saved.map { money($0.margin_debt) } ?? "Unrecorded")
                        if showValue, let saved, let funds = saved.managed_value, !summary.partialCash, summary.count == summary.priced {
                            ValueLine("Estimated net equity", money(summary.value + summary.cash + funds - saved.margin_debt))
                            Caption("Priced investments plus cash and managed funds, less margin debt. Quotes may be delayed.")
                        }
                        if let time = saved?.updated_at { Caption("Balances saved " + stampText(time)) }
                    }
                    if edit {
                        Section("Edit balances · USD") {
                            Amount("Managed investments", $managed)
                            Amount("Margin debt", $debt)
                            Caption("Leave managed funds empty if unknown. Enter zero for no debt.")
                            Button("Review balances") { confirm = true }
                                .disabled(decimal(debt) == nil || (!managed.isEmpty && decimal(managed) == nil))
                        }
                    } else {
                        Button("Edit managed funds and debt") { edit = true }.disabled(store.snapshot?.access.preview != nil)
                    }
                } else if error == nil { ProgressView("Reading balances") }
            }.task { await load() }.disabled(pending)
                .navigationTitle("Cash & balances").navigationBarTitleDisplayMode(.inline)
                .toolbar { CloseButton() }
                .confirmationDialog("Replace saved balances?", isPresented: $confirm, titleVisibility: .visible) {
                    Button("Save balances") { Task { await save() } }
                    Button("Cancel", role: .cancel) {}
                } message: { Text("Managed funds \(managed.isEmpty ? "unknown" : managed + " USD") · Margin debt \(debt) USD") }
        }.interactiveDismissDisabled(pending)
    }

    private func load() async {
        do {
            let response: BalanceResponse = try await store.request("account-balances")
            record = response
            managed = response.balances?.managed_value.map { String($0) } ?? ""
            debt = response.balances.map { String($0.margin_debt) } ?? ""
            edit = false
            error = nil
        } catch { self.error = failureText(error) }
    }
    private func save() async {
        guard !pending, let value = decimal(debt) else { return }
        pending = true
        defer { pending = false }
        var body: [String: Any] = ["margin_debt": value, "managed_value": NSNull()]
        if !managed.isEmpty {
            guard let amount = decimal(managed) else { return }
            body["managed_value"] = amount
        }
        do {
            try await store.save("account-balances", values: body)
            await load()
            await store.refresh(forcePrices: false)
        } catch { self.error = "Check saved balances before retrying." }
    }
}

private struct Ledger: Decodable {
    struct Row: Codable, Identifiable {
        let id, account, date, type, symbol: String
        let quantity, price, amount, fee: Double
        let currency: String
        var description: String {
            switch type {
            case "split": return number(quantity, digits: 10) + "×"
            case "buy", "sell": return number(quantity, digits: 10) + " × " + money(price, detail: true)
            default: return money(amount)
            }
        }
    }
    let rows: [Row]
    let revision: Int
}

struct LedgerPage: View {
    @EnvironmentObject private var store: Store
    var showHistory = false
    @State private var ledger: Ledger?
    @State private var error: String?
    @State private var adding = false
    @State private var showPerformance = false
    @State private var account = ""
    @ViewBuilder private func journal(_ ledger: Ledger) -> some View {
        let accounts = Set(ledger.rows.map(\.account)).sorted()
        let rows = ledger.rows.filter { account.isEmpty || $0.account == account }
        let usd = rows.filter { $0.currency == "USD" }
        let net = usd.reduce(0.0) { $0 + ($1.type == "deposit" ? $1.amount : ($1.type == "withdrawal" ? -$1.amount : 0)) }
        let fees = usd.reduce(0.0) { $0 + $1.fee + ($1.type == "fee" ? $1.amount : 0) }
        Surface {
            Picker("Activity", selection: $account) {
                Text("All accounts").tag("")
                ForEach(accounts, id: \.self) { Text($0).tag($0) }
            }.pickerStyle(.menu)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 125), alignment: .leading)], spacing: 8) {
                Readout(name: "Net deposits", value: money(net), color: Paint.green)
                Readout(name: "Fees", value: money(fees), color: Paint.amber)
            }
            if usd.count != rows.count { Caption("Totals include only USD transactions.") }
        }
        ForEach(Array(rows.reversed()).sorted { $0.date > $1.date }) { entry in
            VStack(alignment: .leading, spacing: 4) {
                ValueLine(entry.type.capitalized + " " + entry.symbol, entry.description)
                Caption(entry.account + " · " + stampText(entry.date) + (entry.fee > 0 ? " · Fee " + money(entry.fee) : ""))
            }
            Divider()
        }
    }
    var body: some View {
        NavigationStack {
            ContentPage {
                Caption("USD activity is recorded separately from your saved holdings.")
                if let error { RetryLine(message: error) { Task { await load() } } }
                if let ledger {
                    if store.snapshot?.access.preview == nil {
                        Button("Record transaction") { adding = true }.buttonStyle(SolidAction())
                    }
                    if store.snapshot?.marketEnabled == true, store.snapshot?.access.features.portfolio == true {
                        DisclosureGroup("Performance · SPY and QQQ", isExpanded: $showPerformance) {
                            Caption("The comparison covers all accounts.")
                            AccountPerformance(ledger: ledger).id(ledger.revision)
                        }.padding(.vertical, 8)
                    }
                    if ledger.rows.isEmpty { Caption("No transactions recorded.") }
                    else { journal(ledger) }
                } else if error == nil { ProgressView("Reading transactions") }
            }
            .navigationTitle("Transactions").navigationBarTitleDisplayMode(.inline).toolbar { CloseButton() }
            .task { showPerformance = showHistory; await load() }
            .sheet(isPresented: $adding) {
                if let ledger { RecordTransaction(ledger: ledger) { adding = false; Task { await load() } } }
            }
        }
    }
    private func load() async {
        error = nil
        ledger = nil
        do {
            let latest: Ledger = try await store.request("transactions")
            if !latest.rows.contains(where: { $0.account == account }) { account = "" }
            ledger = latest
        }
        catch { self.error = failureText(error) }
    }
}

private struct RecordTransaction: View {
    @EnvironmentObject private var store: Store
    let ledger: Ledger
    let finish: () -> Void
    @State private var account = ""
    @State private var date = Date()
    @State private var kind = "buy"
    @State private var symbol = ""
    @State private var units = ""
    @State private var price = ""
    @State private var amount = ""
    @State private var fee = ""
    @State private var confirming = false
    @State private var pending = false
    @State private var warning: String?
    @State private var blocked = false
    private var choices: [String] { ["buy", "sell", "deposit", "withdrawal", "dividend", "fee", "split"] }
    private var trade: Bool { kind == "buy" || kind == "sell" }
    private var needsSymbol: Bool { trade || kind == "dividend" || kind == "split" }
    private var entry: Ledger.Row? {
        let ticker = needsSymbol ? symbol.uppercased().trimmingCharacters(in: .whitespaces) : ""
        let name = account.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty, name.count <= 80, !needsSymbol || validTicker(ticker) else { return nil }
        let q = trade || kind == "split" ? decimal(units) ?? 0 : 0
        let p = trade ? decimal(price) ?? 0 : 0
        let cash = trade || kind == "split" ? 0 : decimal(amount) ?? 0
        let charges = kind == "split" || fee.isEmpty ? 0 : decimal(fee) ?? -1
        guard charges >= 0, trade ? (q > 0 && p > 0) : (kind == "split" ? q > 0 : cash > 0) else { return nil }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.dateFormat = "yyyy-MM-dd"
        return Ledger.Row(id: UUID().uuidString, account: name, date: formatter.string(from: date),
                          type: kind, symbol: ticker, quantity: q, price: p, amount: cash, fee: charges, currency: "USD")
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Activity") {
                    Picker("Type", selection: $kind) {
                        ForEach(choices, id: \.self) { Text($0.capitalized).tag($0) }
                    }.onChange(of: kind) { _, _ in units = ""; amount = ""; price = ""; fee = "" }
                    TextField("Account name", text: $account)
                    DatePicker("Date", selection: $date, in: ...Date(), displayedComponents: .date)
                        .datePickerStyle(.compact)
                    if needsSymbol { TextField("Ticker", text: $symbol).textInputAutocapitalization(.characters).autocorrectionDisabled() }
                }
                Section("USD ledger") {
                    if trade || kind == "split" { Amount(kind == "split" ? "New / old share ratio" : "Quantity", $units) }
                    if trade { Amount("Price per unit", $price) }
                    if !trade && kind != "split" { Amount("Amount", $amount) }
                    if kind != "split" { Amount("Additional fee", $fee) }
                    Caption("Adds a separate record. Holdings stay unchanged. No trade is placed.")
                }
                Section {
                    if let warning { Text(warning).foregroundStyle(.red) }
                    if blocked { Button("Reload ledger", action: finish) }
                    else {
                        Button("Review entry") {
                            if entry != nil { confirming = true }
                            else { warning = "Check the account, ticker, amounts and quantity." }
                        }
                    }
                }
            }
            .disabled(pending).scrollDismissesKeyboard(.interactively)
            .navigationTitle("Record transaction").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel", action: finish).disabled(pending) } }
            .confirmationDialog("Record this \(kind)?", isPresented: $confirming, titleVisibility: .visible) {
                Button("Save entry") { Task { await save() } }
                Button("Cancel", role: .cancel) {}
            } message: {
                if let e = entry { Text("\(e.account) · \(e.date) · \(e.symbol) \(e.description) · Fee \(money(e.fee))") }
            }
        }.interactiveDismissDisabled(pending)
    }

    private func save() async {
        guard let entry, !pending, !blocked else { return }
        pending = true
        defer { pending = false }
        do {
            let rows = try JSONSerialization.jsonObject(with: JSONEncoder().encode(ledger.rows + [entry]))
            try await store.save("transactions", values: ["rows": rows, "revision": ledger.revision])
            finish()
        } catch {
            blocked = true
            warning = "Save couldn’t be verified. Reload the ledger and check it before entering this transaction again."
        }
    }
}

private struct AccountHistory: Decodable {
    struct Point: Decodable, Identifiable {
        let date: String
        let equity, cash, securities, netContributions, gain: Double
        var id: String { date }
    }
    struct Comparison: Decodable, Identifiable {
        struct Observation: Decodable { let date: String; let value: Double }
        let symbol, status, reason: String
        let points: [Observation]
        var id: String { symbol }
    }
    let revision: Int
    let status, reason, requestedThrough: String
    let lastValuationDate: String?
    let points: [Point]
    let benchmarks: [Comparison]?
}

private struct AccountPerformance: View {
    @EnvironmentObject private var store: Store
    let ledger: Ledger
    @State private var confirmed = false
    @State private var loading = false
    @State private var report: AccountHistory?
    @State private var job: Task<Void, Never>?
    @State private var progress = ""
    @State private var warning: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Caption("Uses the complete USD transaction ledger, including deposits and withdrawals. Only dates with reconciled market data qualify.")
            if !ledger.rows.isEmpty {
                Toggle("I’ve recorded every transaction since opening this account", isOn: $confirmed)
                    .font(.subheadline).disabled(loading)
                if confirmed {
                    if let warning { Caption(warning) }
                    if let report { results(report) }
                    if loading { ProgressView(progress).font(.caption) }
                    if warning != nil {
                        Button("Retry calculation") { job = Task { await calculate() } }.frame(minHeight:44).disabled(loading)
                    }
                }
            } else {
                Caption("Add your complete ledger to calculate history. Saved holdings alone cannot establish past account values.")
            }
        }.padding(.vertical, 9)
            .onChange(of:confirmed) { _,on in
                job?.cancel()
                if on { job = Task { await calculate() } }
                else { report = nil; warning = nil }
            }.onDisappear { job?.cancel() }
    }

    @ViewBuilder private func results(_ history: AccountHistory) -> some View {
        if history.status == "available", let first = history.points.first, let last = history.points.last {
            SectionTitle("Account equity · USD")
            Caption(first.date + " – " + last.date)
            if history.points.count > 1 {
                Chart(history.points.indices, id: \.self) { i in
                    LineMark(x: .value("Observation", i), y: .value("Account equity", history.points[i].equity))
                        .foregroundStyle(Paint.violet)
                }
                .chartYScale(domain: .automatic(includesZero: false))
                .chartXAxis(.hidden).frame(height: 135)
            }
            ValueLine("Closing equity", money(last.equity))
            ValueLine("Net contributions", money(last.netContributions))
            ValueLine("Gain / loss", money(last.gain))
            Caption("Equity includes deposits and withdrawals. Gain excludes net contributions.")
            if let benchmarks = history.benchmarks, !benchmarks.isEmpty {
                Caption("Hypothetical end values with the same deposits and withdrawals at adjusted closes.")
                ForEach(benchmarks) { item in
                    if item.status == "available", let point = item.points.last, point.date == last.date {
                        ValueLine(item.symbol, money(point.value))
                    } else {
                        Caption(item.symbol + " · " + item.reason)
                    }
                }
            }
            DisclosureGroup("Values by date") {
                LazyVStack {
                    ForEach(history.points.reversed()) { point in
                        ValueLine(point.date, money(point.equity))
                    }
                }
            }.font(.subheadline)
        } else {
            Caption(history.reason)
        }
    }

    private func calculate() async {
        guard !loading, confirmed, store.snapshot?.marketEnabled == true,
              store.snapshot?.access.features.portfolio == true else { return }
        loading = true
        warning = nil
        report = nil
        defer { loading = false }
        do {
            progress = "Reviewing saved transactions"
            var input: [String: Any] = ["confirmComplete": true, "revision": ledger.revision]
            var response = try await store.post("account-history/jobs", input)
            for _ in 0..<100 {
                try Task.checkCancellation()
                if !response["result"].missing || response["retry"].text == "Yes" { break }
                guard let id = response["id"].string else { throw RequestFailure(code: 422) }
                input["id"] = id
                progress = response["completed"].text + " of " + response["total"].text + " price checks"
                response = try await store.post("account-history/jobs", input)
            }
            try Task.checkCancellation()
            guard let result = response["result"].decode(AccountHistory.self) else {
                warning = "History isn’t complete. Check coverage and calculate again to resume."
                return
            }
            guard result.revision == ledger.revision else { throw RequestFailure(code: 409) }
            report = result
        } catch {
            switch (error as? RequestFailure)?.code {
            case 409: warning = "The ledger has changed. Close this sheet and reopen Performance to check it."
            case 422: warning = "History is unavailable. Check deposits, dates and symbol coverage in the saved ledger."
            default: warning = failureText(error)
            }
        }
    }
}
