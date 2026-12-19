import SwiftUI

// All operations go to the same simulated-account routes as the desktop product.
struct Practice: View {
    @EnvironmentObject private var store: Store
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
    private var draft: [String: Any]? {
        guard ticker.range(of: #"^[A-Z][A-Z0-9.-]{0,9}$"#, options: .regularExpression) != nil,
              let limit = Double(price), (0.01...100000).contains(limit),
              let cash = Double(reserve), cash.isFinite, cash >= 0 else { return nil }
        return ["symbol":ticker, "side":side, "quantity":shares, "limitPrice":(limit*100).rounded()/100,
                "maxPositionPct":cap, "minimumCash":cash, "enabled":false]
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Label("Paper account", systemImage: "testtube.2").font(.headline)
                Spacer()
                Button("Refresh", systemImage: "arrow.clockwise") { Task { await load() } }.labelStyle(.iconOnly).frame(width: 44, height: 44)
            }
            Caption("Simulated orders only. Your saved holdings and cash stay unchanged.")
            if !status.missing {
                AuroraPanel {
                    HStack {
                        Readout(name: "Practice equity", value: figure(status["equity"].numeric, "money"))
                        Readout(name: "Buying power", value: figure(status["buyingPower"].numeric, "money"))
                    }
                    Branch(title: "Simulated positions", value: status["positions"])
                }
            }
            if !statusIssue.isEmpty { Caption(statusIssue) }
            if busy { ProgressView() }
            if !message.isEmpty { Text(message).font(.callout.weight(.medium)).textSelection(.enabled) }
            if !result.missing {
                ValueLine("Simulated execution", result["executionEnabled"].text)
                ValueLine("Scheduled runs", result["scheduleEnabled"].text)
                DisclosureGroup("New practice plan", isExpanded: $adding) { form.padding(.vertical) }
                SectionTitle("Monthly plans")
                let plans = result["plans"].list
                if plans.isEmpty { Caption("No plans saved.") }
                ForEach(plans.indices, id: \.self) { i in
                    plan(plans[i])
                    Divider()
                }
                if !plans.isEmpty {
                    Button("Pause all plans", role: .destructive) {
                        pending = Confirmation(title: "Pause all plans", explanation: "Submitted paper orders stay open. Cancel them individually under Recent runs.", payload: ["op":"pause-all"])
                    }
                }
                SectionTitle("Recent runs")
                let runs = result["runs"].list
                if runs.isEmpty { Caption("No simulated orders yet.") }
                ForEach(runs.indices, id: \.self) { i in
                    run(runs[i])
                    Divider()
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

    private var form: some View {
        VStack(alignment: .leading, spacing: 12) {
            TextField("US ticker", text: $symbol).textInputAutocapitalization(.characters).autocorrectionDisabled()
            Picker("Side", selection: $side) {
                Text("Buy").tag("buy")
                Text("Sell").tag("sell")
            }.pickerStyle(.segmented)
            Stepper("Whole shares · \(shares)", value: $shares, in: 1...10000)
            TextField("Limit per share (USD)", text: $price).keyboardType(.decimalPad)
            Stepper("Position cap · \(cap)%", value: $cap, in: 1...50)
            Text("Minimum cash (USD)").font(.subheadline)
            TextField("Minimum cash", text: $reserve).keyboardType(.decimalPad)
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

    @ViewBuilder private func plan(_ item: Datum) -> some View {
        let armed = item["enabled"].raw as? Bool == true
        let explanation = summary(item["body"])
        Text(explanation).font(.subheadline.weight(.semibold))
        Caption(armed ? "Armed" : "Paused")
        if let id = item["id"].string {
            HStack {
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
            HStack {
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
        do { result = try await store.request("paper-plans") }
        catch { result = .empty; message += " Couldn’t reload plans. Refresh to check the current state." }
        do {
            let snapshot: Datum = try await store.request("paper-status")
            guard snapshot["mode"].text == "paper" else { throw RequestFailure(code: 422) }
            status = snapshot
        } catch { status = .empty; statusIssue = "Practice balance unavailable. Check the paper connection or refresh later." }
    }
}
