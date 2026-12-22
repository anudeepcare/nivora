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
                .frame(minHeight: 44).accessibilityLabel(name)
        }
    }
}

struct PositionEditor: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    let item: Workspace.Position?
    var initialSymbol = ""
    @State private var initialized = false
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
                    if let warning { Text(warning).font(.footnote).foregroundStyle(Paint.loss) }
                    if check {
                        Button("Reload portfolio") { Task { await store.refresh(); dismiss() } }
                    } else {
                        Button("Review holding") {
                            if valid { review = true } else { warning = "Check the ticker, quantity, cost and three-letter currency." }
                        }
                    }
                }
                if let item, !check && store.snapshot?.access.preview == nil && store.snapshot?.demo == false {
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
                guard !initialized else { return }
                initialized = true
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
        guard store.snapshot?.demo == false, store.snapshot?.access.preview == nil, valid, !pending, let units = decimal(quantity), let basis = (cash ? Optional(1.0) : decimal(cost)) else { return }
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
    var onSaved: () -> Void = {}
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
                    } else if store.snapshot?.access.preview == nil {
                        Button("Edit managed funds and debt") { edit = true }
                    }
                } else if error == nil { WaitingLine("Reading balances") }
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
        guard store.snapshot?.demo == false, store.snapshot?.access.preview == nil, !pending, let value = decimal(debt) else { return }
        pending = true
        defer { pending = false }
        var body: [String: Any] = ["margin_debt": value, "managed_value": NSNull()]
        if !managed.isEmpty {
            guard let amount = decimal(managed) else { return }
            body["managed_value"] = amount
        }
        do {
            try await store.save("account-balances", values: body)
            onSaved()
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
            case "buy", "sell": return number(quantity, digits: 10) + " × " + money(price, currency, detail: true)
            default: return money(amount, currency)
            }
        }
    }
    let rows: [Row]
    let revision: Int
    let accounts: [String]
    let latestFirst: [Row]
    let byAccount: [String: [Row]]
    let usdTotals: [String: Totals]

    struct Totals {
        var count = 0
        var net = 0.0
        var fees = 0.0

        mutating func add(_ row: Row) {
            count += 1
            if row.type == "deposit" { net += row.amount }
            if row.type == "withdrawal" { net -= row.amount }
            fees += row.fee
            if row.type == "fee" { fees += row.amount }
        }
    }

    init(rows: [Row], revision: Int) {
        self.rows = rows
        self.revision = revision
        // The server and editor need the original transaction order. Build a
        // separate view index once for every returned revision.
        accounts = Set(rows.map(\.account)).filter { !$0.isEmpty }.sorted()
        let ordered = rows.reversed().sorted { $0.date > $1.date }
        latestFirst = ordered
        byAccount = Dictionary(grouping: ordered, by: \.account)
        // Keep the original arithmetic order and USD-only scope. A named
        // account is counted once in its own totals and once in All accounts.
        var summaries: [String: Totals] = [:]
        for row in rows where row.currency == "USD" {
            summaries["", default: Totals()].add(row)
            if !row.account.isEmpty { summaries[row.account, default: Totals()].add(row) }
        }
        usdTotals = summaries
    }

    private enum CodingKeys: String, CodingKey { case rows, revision }
    init(from decoder: Decoder) throws {
        let data = try decoder.container(keyedBy: CodingKeys.self)
        self.init(rows: try data.decode([Row].self, forKey: .rows),
                  revision: try data.decode(Int.self, forKey: .revision))
    }
}

struct LedgerPage: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    var showHistory = false
    var startRecording = false
    @State private var ledger: Ledger?
    @State private var error: String?
    @State private var adding = false
    @State private var completed = false
    @State private var showPerformance = false
    @State private var account = ""
    @ViewBuilder private func journal(_ ledger: Ledger) -> some View {
        let accounts = ledger.accounts
        let rows = account.isEmpty ? ledger.latestFirst : (ledger.byAccount[account] ?? [])
        let usd = ledger.usdTotals[account] ?? Ledger.Totals()
        Surface(inset: 13, gap: 5) {
            if !accounts.isEmpty {
                Picker("Activity", selection: $account) {
                    Text("All accounts").tag("")
                    ForEach(accounts, id: \.self) { Text($0).tag($0) }
                }.pickerStyle(.menu).frame(minHeight: 44)
            }
            if usd.count == 0 {
                Caption("No USD transactions to total in this account selection.")
            } else {
                ValueLine("Net deposits", money(usd.net))
                ValueLine("Fees", money(usd.fees))
                if usd.count != rows.count { Caption("Totals include only USD transactions.") }
            }
        }
        LazyVStack(alignment: .leading, spacing: 0) {
            ForEach(rows) { entry in
                ledgerLine(entry)
            }
        }
    }

    private func ledgerLine(_ entry: Ledger.Row) -> some View {
        let title = entry.symbol.isEmpty ? entry.type.capitalized : entry.type.capitalized + " " + entry.symbol
        let fee = entry.fee > 0 ? "Fee " + money(entry.fee, entry.currency) : ""
        let detail = [entry.account, stampText(entry.date), fee].filter { !$0.isEmpty }.joined(separator: " · ")
        return VStack(alignment: .leading, spacing: 2) {
            ValueLine(title, entry.description)
            Text(verbatim: detail).font(.caption).foregroundStyle(Paint.muted)
                .fixedSize(horizontal: false, vertical: true)
            Divider().padding(.top, 8)
        }
        .padding(.top, 7).accessibilityElement(children: .combine)
    }
    private var writable: Bool { store.snapshot?.access.preview == nil && store.snapshot?.demo == false }

    var body: some View {
        ZStack {
            if startRecording, writable, !completed, let ledger {
                RecordTransaction(ledger: ledger, cancel: { dismiss() }) {
                    completed = true
                    Task { await load() }
                }
            } else {
                transactions
            }
        }.task { showPerformance = showHistory; await load() }
    }

    private var transactions: some View {
        NavigationStack {
            ContentPage {
                Caption("USD activity is recorded separately from your saved holdings.")
                if let error { RetryLine(message: error) { Task { await load() } } }
                if let ledger {
                    if writable { Button("Record transaction") { adding = true }.buttonStyle(SolidAction()) }
                    if store.snapshot?.marketEnabled == true, store.snapshot?.access.features.portfolio == true {
                        DisclosureGroup("Performance · SPY and QQQ", isExpanded: $showPerformance) {
                            Caption("The comparison covers all accounts.")
                            AccountPerformance(ledger: ledger).id(ledger.revision)
                        }.padding(.vertical, 8)
                    }
                    if ledger.rows.isEmpty { Caption("No transactions recorded.") }
                    else { journal(ledger) }
                } else if error == nil { WaitingLine("Reading transactions") }
            }
            .navigationTitle("Transactions").navigationBarTitleDisplayMode(.inline).toolbar { CloseButton() }
            .sheet(isPresented: $adding) {
                if let ledger {
                    RecordTransaction(ledger: ledger, cancel: { adding = false }) {
                        adding = false
                        Task { await load() }
                    }
                }
            }
        }
    }
    private func load() async {
        error = nil
        ledger = nil
        do {
            let latest: Ledger = try await store.request("transactions")
            try Task.checkCancellation()
            if !latest.rows.contains(where: { $0.account == account }) { account = "" }
            ledger = latest
        }
        catch { if !Task.isCancelled { self.error = failureText(error) } }
    }
}

// This view loads the ledger only when the user opens Actual account.
// The existing completeness confirmation still gates the history job.
struct LedgerHistory: View {
    @EnvironmentObject private var store: Store
    @State private var ledger: Ledger?
    @State private var error: String?
    @State private var showLedger = false
    @State private var revision = 0
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let error {
                RetryLine(message: error) { revision += 1 }
            } else if let ledger {
                AccountPerformance(ledger: ledger).id(ledger.revision)
                Button("Review transactions", systemImage: "list.bullet.rectangle") { showLedger = true }
                    .font(.subheadline.weight(.medium)).frame(minHeight: 44)
            } else { WaitingLine("Reading transactions") }
        }
        .task(id: revision) {
            ledger = nil
            error = nil
            do {
                let response: Ledger = try await store.request("transactions")
                try Task.checkCancellation()
                ledger = response
            } catch { if !Task.isCancelled { self.error = failureText(error) } }
        }
        .sheet(isPresented: $showLedger, onDismiss: { revision += 1 }) { LedgerPage() }
    }
}

private struct RecordTransaction: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dynamicTypeSize) private var type
    let ledger: Ledger
    var cancel: (() -> Void)? = nil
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

    private func input(_ title: String, _ prompt: String, _ field: Binding<String>,
                       numeric: Bool = false, ticker: Bool = false) -> some View {
        let stacked = type > .xLarge
        let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2))
                             : AnyLayout(HStackLayout(spacing: 12))
        return layout {
            Text(title).font(.subheadline).foregroundStyle(Paint.muted)
                .fixedSize(horizontal: false, vertical: true).accessibilityHidden(true)
            TextField(title, text: field, prompt: Text(prompt))
                .font(.subheadline.monospacedDigit()).foregroundStyle(Paint.ink)
                .keyboardType(numeric ? .decimalPad : .default)
                .textInputAutocapitalization(ticker ? .characters : .never)
                .autocorrectionDisabled().multilineTextAlignment(stacked ? .leading : .trailing)
                .frame(minWidth: 90, maxWidth: .infinity, minHeight: 44)
                .accessibilityLabel(title)
        }
    }

    private var details: some View {
        Section {
            Picker("Activity", selection: $kind) {
                ForEach(choices, id: \.self) { Text($0 == "buy" ? "Purchase" : $0.capitalized).tag($0) }
            }.onChange(of: kind) { _, _ in units = ""; amount = ""; price = ""; fee = "" }
            input("Account", "Broker name", $account)
            DatePicker("Date", selection: $date, in: ...Date(), displayedComponents: .date)
                .datePickerStyle(.compact)
            if needsSymbol { input("Ticker", "Symbol", $symbol, ticker: true) }
        }.listRowBackground(Paint.paper)
    }

    private var amounts: some View {
        Section {
            if trade {
                input("Quantity", "0", $units, numeric: true)
                input("Price per unit · USD", "0.00", $price, numeric: true)
            } else if kind == "split" {
                input("New / old share ratio", "0", $units, numeric: true)
            } else {
                input("Amount · USD", "0.00", $amount, numeric: true)
            }
            if kind != "split" { input("Additional fee · USD", "Optional", $fee, numeric: true) }
        }.listRowBackground(Paint.paper)
    }

    var body: some View {
        NavigationStack {
            Form {
                details
                amounts
                Section {
                    if let warning { Text(warning).font(.footnote).foregroundStyle(Paint.loss) }
                    if blocked { Button("Reload ledger", action: finish) }
                    else {
                        Button("Review entry") {
                            if entry != nil { warning = nil; confirming = true }
                            else { warning = "Check the account, ticker, amounts and quantity." }
                        }.buttonStyle(SolidAction())
                        Caption("Ledger only. No trade is placed and saved holdings stay unchanged. Record same-day entries in order.")
                    }
                }
                .listRowSeparator(.hidden)
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets(top: 5, leading: 0, bottom: 5, trailing: 0))
            }
            .font(.subheadline)
            .listSectionSpacing(12)
            .contentMargins(.top, 12, for: .scrollContent)
            .scrollContentBackground(.hidden)
            .background { AurynBackdrop() }
            .disabled(pending).scrollDismissesKeyboard(.interactively)
            .navigationTitle("Record transaction").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel", action: cancel ?? finish).disabled(pending) } }
            .confirmationDialog("Record this \(kind)?", isPresented: $confirming, titleVisibility: .visible) {
                Button("Save entry") { Task { await save() } }
                Button("Cancel", role: .cancel) {}
            } message: {
                if let e = entry { Text("\(e.account) · \(e.date) · \(e.symbol) \(e.description) · Fee \(money(e.fee))") }
            }
        }.interactiveDismissDisabled(pending)
    }

    private func save() async {
        guard store.snapshot?.demo == false, store.snapshot?.access.preview == nil, let entry, !pending, !blocked else { return }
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

private struct AccountHistory: Decodable, Sendable {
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
                    if loading { WaitingLine(progress) }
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
            Caption(stampText(first.date) + " – " + stampText(last.date))
            if history.points.count > 1 { LedgerChart(points: history.points) }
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
            let payload = response["result"]
            let decoded = await Task.detached(priority: .userInitiated) {
                payload.decode(AccountHistory.self)
            }.value
            guard !Task.isCancelled, confirmed else { return }
            guard let result = decoded else {
                warning = "History isn’t complete. Check coverage and calculate again to resume."
                return
            }
            guard result.revision == ledger.revision else { throw RequestFailure(code: 409) }
            report = result
        } catch {
            guard !Task.isCancelled, confirmed else { return }
            switch (error as? RequestFailure)?.code {
            case 409: warning = "The ledger has changed. Close this sheet and reopen Performance to check it."
            case 422: warning = "History is unavailable. Check deposits, dates and symbol coverage in the saved ledger."
            default: warning = failureText(error)
            }
        }
    }
}


private struct LedgerChart: View {
    let points: [AccountHistory.Point]
    private let plot: [Int]
    private let low: Double
    @State private var selection: Int?

    init(points: [AccountHistory.Point]) {
        self.points = points
        // Plot at most 384 marks per series. Always preserve both endpoints
        // and each interval's extreme values. Selection reads the full ledger.
        let strideSize = max(1, (points.count + 190) / 191)
        var indices: [Int] = []
        if !points.isEmpty { indices.append(0) }
        if points.count <= 384 {
            indices = Array(points.indices)
        } else {
            for start in stride(from: 1, to: points.count - 1, by: strideSize) {
                let stop = min(points.count - 1, start + strideSize)
                var minimum = start
                var maximum = start
                for i in start..<stop {
                    if points[i].equity < points[minimum].equity { minimum = i }
                    if points[i].equity >= points[maximum].equity { maximum = i }
                }
                indices.append(min(minimum, maximum))
                if minimum != maximum { indices.append(max(minimum, maximum)) }
            }
            indices.append(points.count - 1)
        }
        plot = indices
        low = indices.lazy.map { points[$0].equity }.min() ?? 0
    }

    var body: some View {
        let index = min(max(0, selection ?? points.count - 1), points.count - 1)
        let selected = points[index]
        ValueLine(stampText(selected.date), money(selected.equity))
        Chart {
            ForEach(plot, id: \.self) { i in
                let amount = points[i].equity
                AreaMark(x: .value("Session", i), yStart: .value("Minimum", low), yEnd: .value("Equity", amount))
                    .foregroundStyle(LinearGradient(colors: [Paint.violet.opacity(0.16), .clear], startPoint: .top, endPoint: .bottom))
                LineMark(x: .value("Session", i), y: .value("Equity", amount))
                    .foregroundStyle(Paint.violet)
                    .lineStyle(StrokeStyle(lineWidth: 2.3, lineCap: .round, lineJoin: .round))
            }
            if selection != nil {
                RuleMark(x: .value("Selected", index)).foregroundStyle(Paint.muted.opacity(0.82))
            }
            PointMark(x: .value("Session", index), y: .value("Equity", selected.equity))
                .foregroundStyle(Paint.violet).symbolSize(CGFloat(48))
        }
        .chartYAxis {
            AxisMarks(position: .leading, values: .automatic(desiredCount: 4)) { _ in
                AxisGridLine(stroke: StrokeStyle(lineWidth: 1, dash: [3, 4]))
                    .foregroundStyle(Paint.hairline)
                AxisValueLabel().font(.caption2.monospacedDigit()).foregroundStyle(Paint.muted)
            }
        }
        .chartYScale(domain: .automatic(includesZero: false))
        .chartXScale(domain: 0...max(1, points.count - 1))
        .chartXAxis(.hidden).chartXSelection(value: $selection).frame(height: 180)
        .accessibilityLabel("Account equity in USD")
        .accessibilityValue(stampText(selected.date) + ", " + money(selected.equity))
        if plot.count < points.count {
            Caption("The line shows interval highs and lows. Select a date to read its exact equity.")
        }
    }
}
