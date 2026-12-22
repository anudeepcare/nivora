import SwiftUI

// All operations go to the same simulated-account routes as the desktop product.
struct Practice: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dynamicTypeSize) private var type
    @State private var plans = [Datum]()
    @State private var runs = [Datum]()
    @State private var result = Datum.empty
    @State private var status = Datum.empty
    @State private var symbol = ""
    @State private var side = "buy"
    @State private var shares = 1
    @State private var price = ""
    @State private var cap = 10
    @State private var reserve = "0"
    @State private var busy = false
    @State private var message = ""
    @State private var pending: Confirmation?
    @State private var statusIssue = ""
    @State private var adding = false

    private struct Confirmation {
        let title: String
        let explanation: String
        let payload: [String: Any]
    }
    private var permitted: Bool {
        store.snapshot?.access.capabilities?.paperTrading == true && store.snapshot?.demo == false
    }
    private var ticker: String { symbol.trimmingCharacters(in: .whitespacesAndNewlines).uppercased() }
    private func enteredAmount(_ input: String) -> Double? {
        let clean = input.trimmingCharacters(in: .whitespacesAndNewlines)
        let value = Locale.current.decimalSeparator == "," ? clean.replacingOccurrences(of: ",", with: ".") : clean
        return Double(value)
    }
    private var draft: [String: Any]? {
        guard ticker.range(of: #"^[A-Z][A-Z0-9.-]{0,9}$"#, options: .regularExpression) != nil,
              let limit = enteredAmount(price), (0.01...100000).contains(limit),
              let cash = enteredAmount(reserve), cash.isFinite, cash >= 0 else { return nil }
        return ["symbol":ticker, "side":side, "quantity":shares, "limitPrice":(limit*100).rounded()/100,
                "maxPositionPct":cap, "minimumCash":cash, "enabled":false]
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack {
                Label {
                    Text("Paper account").font(.body.weight(.medium)).foregroundStyle(Paint.ink)
                } icon: {
                    Image(systemName: "testtube.2").font(.subheadline).foregroundStyle(Paint.violet)
                }.accessibilityAddTraits(.isHeader)
                Spacer()
                Button { Task { await load() } } label: {
                    Label("Refresh", systemImage: "arrow.clockwise").labelStyle(.iconOnly)
                        .frame(width: 44, height: 44).contentShape(Rectangle())
                }
            }
            Caption("Simulated orders only. Your saved holdings and cash stay unchanged.")
            if !status.missing {
                accountBalance
            }
            if !statusIssue.isEmpty { Caption(statusIssue) }
            if busy { WaitingLine("Updating practice account") }
            if !message.isEmpty { Text(message).font(.callout.weight(.medium)).textSelection(.enabled) }
            if !result.missing {
                if !result["executionEnabled"].missing {
                    ValueLine("Simulated execution", result["executionEnabled"].text)
                }
                if !result["scheduleEnabled"].missing {
                    ValueLine("Scheduled runs", result["scheduleEnabled"].text)
                }
                DisclosureGroup(isExpanded: $adding) {
                    form.padding(.vertical, 8)
                } label: {
                    Label("New practice plan", systemImage: "plus.circle")
                        .font(.subheadline.weight(.medium)).foregroundStyle(Paint.violet)
                        .frame(minHeight: 44)
                }
                SectionTitle("Monthly plans")
                if plans.isEmpty {
                    Caption("No plans saved.")
                } else {
                    LazyVStack(alignment: .leading, spacing: 10) {
                        ForEach(plans.indices, id: \.self) { i in
                            VStack(alignment: .leading, spacing: 6) {
                                plan(plans[i])
                                Divider()
                            }
                        }
                    }
                }
                if !plans.isEmpty {
                    Button("Pause all plans", role: .destructive) {
                        pending = Confirmation(title: "Pause all plans", explanation: "Submitted paper orders stay open. Cancel them individually under Recent runs.", payload: ["op":"pause-all"])
                    }
                }
                SectionTitle("Recent runs")
                if runs.isEmpty {
                    Caption("No simulated orders yet.")
                } else {
                    LazyVStack(alignment: .leading, spacing: 10) {
                        ForEach(runs.indices, id: \.self) { i in
                            VStack(alignment: .leading, spacing: 6) {
                                run(runs[i])
                                Divider()
                            }
                        }
                    }
                }
            }
        }.disabled(busy || !permitted)
        .interactiveDismissDisabled(busy)
        .task { await load() }
        .alert(pending?.title ?? "Paper account", isPresented: Binding(
            get: { pending != nil }, set: { if !$0 { pending = nil } }
        ), presenting: pending) { action in
            Button("Confirm") { Task { await load(action) } }
            Button("Go back", role: .cancel) {}
        } message: { action in Text(action.explanation) }
    }

    private var accountBalance: some View {
        AuroraPanel {
            let equity = figure(status["equity"].numeric, "money")
            let buyingPower = figure(status["buyingPower"].numeric, "money")
            let stacked = type > .xLarge || max(equity.count, buyingPower.count) > 12
            let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 9))
                                 : AnyLayout(HStackLayout(alignment: .top, spacing: 10))
            layout {
                Readout(name: "Practice equity", value: equity)
                Readout(name: "Buying power", value: buyingPower)
            }
            Divider()
            Branch(title: "Simulated positions", value: status["positions"])
        }
    }

    private var form: some View {
        VStack(alignment: .leading, spacing: 12) {
            TextField("US ticker", text: $symbol).textInputAutocapitalization(.characters).autocorrectionDisabled()
                .frame(minHeight: 44)
            Picker("Side", selection: $side) {
                Text("Buy").tag("buy")
                Text("Sell").tag("sell")
            }.aurynChoice(minimum: 142)
            Stepper("Whole shares · \(shares)", value: $shares, in: 1...10000)
            TextField("Limit per share (USD)", text: $price).keyboardType(.decimalPad).frame(minHeight: 44)
            Stepper("Position cap · \(cap)%", value: $cap, in: 1...50)
            Text("Minimum cash (USD)").font(.subheadline)
            TextField("Minimum cash", text: $reserve).keyboardType(.decimalPad).frame(minHeight: 44)
            if let draft {
                let details = summary(Datum(draft))
                Text(details).font(.callout.monospacedDigit())
                Button("Save paused plan") {
                    pending = Confirmation(title: "Save practice plan?", explanation: details + "\nThe plan starts paused.", payload: ["op":"save", "body":draft])
                }.buttonStyle(SolidAction())
            } else { Caption("Enter a US ticker, a positive USD limit and a nonnegative cash reserve.") }
        }.textFieldStyle(.roundedBorder)
    }

    private func summary(_ fields: Datum) -> String {
        let action = fields["side"].text.capitalized + " " + fields["quantity"].text + " " + fields["symbol"].text
        let limit = figure(fields["limitPrice"].numeric, "money")
        let reserve = figure(fields["minimumCash"].numeric, "money")
        return action + " at " + limit + " limit · " + fields["maxPositionPct"].text + "% cap · Keep " + reserve + " cash"
    }

    private var actionLayout: AnyLayout {
        type > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
                       : AnyLayout(HStackLayout(spacing: 8))
    }

    @ViewBuilder private func plan(_ item: Datum) -> some View {
        let armed = item["enabled"].raw as? Bool == true
        let explanation = summary(item["body"])
        Text(explanation).font(.subheadline.weight(.medium))
        Caption(armed ? "Armed" : "Paused")
        if let id = item["id"].string {
            actionLayout {
                Button(armed ? "Pause" : "Arm plan") {
                    let note = armed ? "Open paper orders stay open." : "If scheduling is enabled this plan may execute once each calendar month."
                    pending = Confirmation(title: armed ? "Pause plan?" : "Arm practice plan?", explanation: explanation + "\n" + note, payload: ["op":"toggle", "id":id, "enabled":!armed])
                }
                if armed && result["executionEnabled"].raw as? Bool == true {
                    Button("Run simulation") {
                        pending = Confirmation(title: "Submit simulated order?", explanation: explanation + "\nThis uses the current month’s run if accepted.", payload: ["op":"run", "id":id])
                    }
                }
            }.buttonStyle(.bordered)
        }
    }

    @ViewBuilder private func run(_ row: Datum) -> some View {
        let state = row["status"].text
        ValueLine(stampText(row["created_at"].string), human(state))
        if let detail = row["detail"].string { Caption(detail) }
        Branch(title: "Order record", value: row)
        if let id = row["id"].string, !["filled","canceled","expired","rejected","done_for_day","replaced","blocked"].contains(state) {
            let order = row["client_order_id"].string ?? id
            actionLayout {
                Button("Reconcile") {
                    pending = Confirmation(title: "Reconcile paper order?", explanation: order, payload: ["op":"reconcile","id":id])
                }
                Button("Cancel order", role: .destructive) {
                    pending = Confirmation(title: "Request paper cancellation?", explanation: order + "\nAlready filled shares remain in the paper account.", payload: ["op":"cancel","id":id])
                }
            }.buttonStyle(.bordered)
        }
    }

    private func load(_ change: Confirmation? = nil) async {
        guard permitted, !busy else { return }
        busy = true
        defer { busy = false }
        message = ""
        statusIssue = ""
        if let change {
            do {
                let answer = try await store.post("paper-plans", change.payload)
                message = answer["message"].string ?? answer["detail"].string ?? answer["status"].text
                if change.payload["op"] as? String == "save" { adding = false; symbol = ""; price = "" }
            } catch {
                message = "Action unconfirmed. Check recent runs and reconcile before trying again."
            }
        }
        do {
            let snapshot: Datum = try await store.request("paper-plans")
            plans = snapshot["plans"].list
            runs = snapshot["runs"].list
            result = snapshot
        } catch {
            plans = []
            runs = []
            result = .empty
            message += " Couldn’t reload plans. Refresh to check the current state."
        }
        do {
            let snapshot: Datum = try await store.request("paper-status")
            guard snapshot["mode"].text == "paper" else { throw RequestFailure(code: 422) }
            status = snapshot
        } catch { status = .empty; statusIssue = "Practice balance unavailable. Check the paper connection or refresh later." }
    }
}
