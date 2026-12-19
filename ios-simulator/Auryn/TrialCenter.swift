import SwiftUI

struct TrialCenter: View {
    private struct Trial: Identifiable {
        let id: String
        let email: String
        let cohort: String
        let end: Date
        let revoked: Bool
        init?(_ row: Datum) {
            guard let id = row["user_id"].string, UUID(uuidString: id) != nil,
                  let email = row["email"].string, !email.isEmpty,
                  let end = parseStamp(row["expires_at"].string) else { return nil }
            self.id = id
            self.email = email
            self.end = end
            cohort = row["cohort"].string ?? "friends"
            revoked = !row["revoked_at"].missing
        }
        var extensionDate: Date { end.addingTimeInterval(30 * 86400) }
        func active(_ now: Date) -> Bool { !revoked && end > now }
    }
    private struct Change {
        let trial: Trial
        let extend: Bool
    }
    @EnvironmentObject private var store: Store
    @State private var reply = Datum.empty
    @State private var scope = 0
    @State private var query = ""
    @State private var busy = false
    @State private var notice = ""
    @State private var pending: Change?
    @State private var now = Date()
    private var trials: [Trial] { reply["grants"].list.compactMap(Trial.init).sorted { $0.end < $1.end } }
    private func soon(_ trial: Trial) -> Bool { trial.active(now) && trial.end <= now.addingTimeInterval(7 * 86400) }
    private var rows: [Trial] {
        trials.filter { trial in
            (scope == 2 || (scope == 0 ? trial.active(now) : soon(trial))) &&
            (query.isEmpty || trial.email.localizedCaseInsensitiveContains(query) || trial.cohort.localizedCaseInsensitiveContains(query))
        }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            AuroraPanel(tint: Paint.green) {
                HStack {
                    Kicker(title: "Complimentary Pro", color: Paint.green)
                    Spacer()
                    Button { Task { await load() } } label: {
                        Image(systemName: "arrow.clockwise").frame(width: 44, height: 44)
                    }.accessibilityLabel("Refresh trials").disabled(busy)
                }
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 125), spacing: 10, alignment: .topLeading)]) {
                    Readout(name: "Active trials", value: reply.missing ? "—" : String(trials.filter { $0.active(now) }.count), color: Paint.green)
                    Readout(name: "End in 7 days", value: reply.missing ? "—" : String(trials.filter { soon($0) }.count), color: Paint.amber)
                }
                Caption("Latest 100 grants · Earliest expiry first")
            }
            Picker("Trial status", selection: $scope) {
                Text("Active").tag(0)
                Text("Ending soon").tag(1)
                Text("All").tag(2)
            }.pickerStyle(.segmented)
            SearchField(term: $query, prompt: "Email or group")
            if !notice.isEmpty { Text(notice).font(.callout) }
            if busy { ProgressView() }
            if !busy && !reply.missing && rows.isEmpty { Caption("No trials match this filter.") }
            ForEach(rows) { trial in
                Surface { trialLine(trial) }
            }
            if !reply.missing {
                Branch(title: "Recent activity", value: reply["audit"])
                Branch(title: "Plan settings", value: reply["config"])
                Branch(title: "All grant records", value: reply["grants"])
            }
        }
        .task { await load() }
        .alert(pending?.extend == true ? "Extend trial by 30 days?" : "End this trial?", isPresented: Binding(
            get: { pending != nil }, set: { if !$0 { pending = nil } }
        ), presenting: pending) { change in
            Button(change.extend ? "Extend trial" : "End trial", role: change.extend ? nil : .destructive) {
                Task { await apply(change) }
            }
            Button("Cancel", role: .cancel) {}
        } message: { change in
            Text(change.extend
                ? "\(change.trial.email) will have complimentary Pro until \(change.trial.extensionDate.formatted())."
                : "Complimentary Pro for \(change.trial.email) will end immediately. Paid subscriptions stay unchanged.")
        }
    }
    private func trialLine(_ trial: Trial) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(trial.email).font(.subheadline.bold()).textSelection(.enabled)
            Caption(trial.cohort + " · " + (trial.revoked ? "Revoked" : (trial.active(now) ? "Ends " : "Ended ") + trial.end.formatted()))
            if trial.active(now) {
                HStack(spacing: 18) {
                    if trial.extensionDate <= now.addingTimeInterval(365 * 86400) {
                        Button("Add 30 days") { pending = Change(trial: trial, extend: true) }
                    }
                    Button("End trial", role: .destructive) { pending = Change(trial: trial, extend: false) }
                }.buttonStyle(.bordered).disabled(busy || store.busy || store.writing)
            }
        }
    }
    private func load() async {
        guard !busy, store.snapshot?.access.owner == true, store.snapshot?.demo == false else { return }
        busy = true
        defer { busy = false }
        do {
            reply = try await store.request("owner/access")
            now = Date()
            notice = ""
        } catch {
            reply = .empty
            notice = "Couldn’t refresh trial records. Try again."
        }
    }
    private func apply(_ change: Change) async {
        let trial = change.trial
        guard !busy, store.snapshot?.access.owner == true, trial.active(Date()) else { return }
        busy = true
        var success = false
        do {
            if change.extend {
                let end = ISO8601DateFormatter().string(from: trial.extensionDate)
                try await store.save("owner/access", values: ["action":"grant", "email":trial.email,
                    "expiresAt":end, "cohort":trial.cohort, "reason":"30-day extension"])
            } else {
                try await store.save("owner/access", values: ["action":"revoke", "userId":trial.id])
            }
            success = true
        } catch { success = false }
        busy = false
        await load()
        if !success { notice = "Couldn’t confirm the change. Refresh and check this email before retrying." }
        else if !reply.missing { notice = change.extend ? "Trial extended for \(trial.email)." : "Trial ended for \(trial.email)." }
    }
}
