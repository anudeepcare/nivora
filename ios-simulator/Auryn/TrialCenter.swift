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
    private struct GrantAction {
        let email, group: String
        let end: Date
        let reason: String
    }
    @State private var recipient = ""
    @State private var cohort = ""
    @State private var reason = ""
    @State private var expiry = Date().addingTimeInterval(30 * 86400)
    @State private var proposed: GrantAction?
    @State private var ending: String?
    @State private var reply = Datum.empty
    @State private var scope = 0
    @State private var query = ""
    @State private var busy = false
    @State private var notice = ""
    @State private var pending: Change?
    @State private var now = Date()
    @Environment(\.dynamicTypeSize) private var type
    @State private var trials: [Trial] = []
    private func soon(_ trial: Trial) -> Bool { trial.active(now) && trial.end <= now.addingTimeInterval(7 * 86400) }
    private var rows: [Trial] {
        trials.filter { trial in
            (scope == 2 || (scope == 0 ? trial.active(now) : soon(trial))) &&
            (query.isEmpty || trial.email.localizedCaseInsensitiveContains(query) || trial.cohort.localizedCaseInsensitiveContains(query))
        }
    }
    var body: some View {
        let matches = rows
        VStack(alignment: .leading, spacing: 12) {
            AuroraPanel(tint: Paint.green) {
                HStack {
                    Kicker(title: "Complimentary Pro", color: Paint.green)
                    Spacer()
                    Button { Task { await load() } } label: {
                        Image(systemName: "arrow.clockwise").frame(width: 44, height: 44)
                    }.accessibilityLabel("Refresh trials").disabled(busy)
                }
                LazyVGrid(columns: [GridItem(type > .xLarge ? .flexible() : .adaptive(minimum: 125), spacing: 10, alignment: .topLeading)]) {
                    Readout(name: "Active trials", value: reply.missing ? "—" : String(trials.filter { $0.active(now) }.count), color: Paint.green)
                    Readout(name: "End in 7 days", value: reply.missing ? "—" : String(trials.filter { soon($0) }.count), color: Paint.amber)
                }
                Caption("Latest 100 grants · Earliest expiry first")
            }
            if !reply.missing && editable { groupPanel }
            if store.snapshot?.access.preview != nil { Caption("Return to Owner in Account to edit trials.") }
            Picker("Trial status", selection: $scope) {
                Text("Active").tag(0)
                Text("Ending soon").tag(1)
                Text("All").tag(2)
            }.aurynChoice(minimum: 262)
            SearchField(term: $query, prompt: "Email or group")
            if !notice.isEmpty { Text(notice).font(.callout) }
            if busy { WaitingLine("Updating trials") }
            if !busy && !reply.missing && matches.isEmpty { Caption("No trials match this filter.") }
            if !matches.isEmpty {
                LazyVStack(alignment: .leading, spacing: 8) {
                    ForEach(matches) { trial in
                        Surface(inset: 12, gap: 6) { trialLine(trial) }
                    }
                }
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
    private var editable: Bool {
        store.snapshot?.access.owner == true && store.snapshot?.access.preview == nil && store.snapshot?.demo == false
    }
    private var groups: [String] {
        Set(trials.map(\.cohort).filter { !$0.isEmpty && $0.count <= 40 }).sorted()
    }
    private var groupName: String { cohort.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var selected: [Trial] { trials.filter { $0.cohort == groupName && $0.active(now) } }
    private var controlsBlocked: Bool { busy || store.writing || store.busy || !editable }
    private var groupPanel: some View {
        Surface {
            DisclosureGroup {
                VStack(alignment: .leading, spacing: 10) {
                    TextField("Group name", text: $cohort).textFieldStyle(.roundedBorder)
                        .autocorrectionDisabled().textInputAutocapitalization(.never)
                    let existing = groups
                    if !existing.isEmpty {
                        Menu("Choose an existing group", systemImage: "person.3") {
                            ForEach(existing, id: \.self) { label in Button(label) { cohort = label } }
                        }.frame(minHeight: 44)
                    }
                    TextField("Existing account email", text: $recipient).keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never).autocorrectionDisabled().textFieldStyle(.roundedBorder)
                    Text("Pro until").font(.subheadline.weight(.medium)).accessibilityHidden(true)
                    DatePicker("Pro until", selection: $expiry, in: now...now.addingTimeInterval(365 * 86400),
                               displayedComponents: [.date, .hourAndMinute]).labelsHidden()
                    TextField("Reason (optional)", text: $reason).textFieldStyle(.roundedBorder)
                    Button("Grant or update access") {
                        proposed = GrantAction(email: recipient.trimmingCharacters(in: .whitespacesAndNewlines),
                                               group: groupName, end: expiry, reason: reason)
                    }.buttonStyle(.bordered).frame(minHeight: 44)
                        .disabled(!canGrant).accessibilityIdentifier("trials.grant")
                    let matchingGroup = selected
                    if !matchingGroup.isEmpty {
                        Divider()
                        Text("Active in this group · \(matchingGroup.count)").font(.subheadline.weight(.medium))
                        ForEach(matchingGroup) { trial in
                            Text(verbatim: trial.email).font(.footnote).textSelection(.enabled)
                        }
                        Caption("Only the latest 100 grants are listed. Ending group access also affects members outside this list.")
                        Button("End access for this group", role: .destructive) { ending = groupName }
                            .frame(minHeight: 44).accessibilityIdentifier("trials.endGroup")
                    }
                }.disabled(controlsBlocked)
            } label: {
                Label("Manage groups and grants", systemImage: "person.2.badge.gearshape")
                    .font(.subheadline.weight(.medium)).frame(minHeight: 44)
            }
        }
        .alert("Save complimentary Pro?", isPresented: Binding(
            get: { proposed != nil }, set: { if !$0 { proposed = nil } }
        ), presenting: proposed) { grant in
            Button("Save grant") { Task { await submit(grant, revoke: nil) } }
            Button("Cancel", role: .cancel) {}
        } message: { grant in
            Text("\(grant.email) will join “\(grant.group)” until \(grant.end.formatted()). This replaces any existing complimentary grant, including a later expiry.")
        }
        .alert("End complimentary Pro for the entire group?", isPresented: Binding(
            get: { ending != nil }, set: { if !$0 { ending = nil } }
        ), presenting: ending) { group in
            Button("End group access", role: .destructive) { Task { await submit(nil, revoke: group) } }
            Button("Cancel", role: .cancel) {}
        } message: { group in
            Text("All complimentary grants in “\(group)” will end immediately, including any outside the latest 100 records. Paid subscriptions stay unchanged.")
        }
    }
    private var canGrant: Bool {
        let email = recipient.trimmingCharacters(in: .whitespacesAndNewlines)
        return email.count <= 254 && email.range(of: #"^\S+@\S+\.\S+$"#, options: .regularExpression) != nil
            && !groupName.isEmpty && groupName.utf16.count <= 40 && reason.utf16.count <= 240
            && expiry > Date() && expiry <= Date().addingTimeInterval(365 * 86400)
    }
    private func submit(_ grant: GrantAction?, revoke: String?) async {
        guard !controlsBlocked else { return }
        let values: [String:Any]
        if let grant, canGrant, grant.end > Date() {
            values = ["action":"grant", "email":grant.email, "cohort":grant.group,
                      "reason":grant.reason, "expiresAt":ISO8601DateFormatter().string(from: grant.end)]
        } else if let revoke, revoke == groupName, !selected.isEmpty {
            values = ["action":"revoke-cohort","cohort":revoke]
        } else { return }
        busy = true
        var success = false
        do {
            try await store.save("owner/access", values: values)
            success = true
            recipient = ""
            reason = ""
        } catch { success = false }
        busy = false
        await load()
        if !success { notice = "Couldn’t confirm this change. Check the refreshed list before retrying." }
        else if !reply.missing {
            notice = grant.map { "Access saved for " + $0.email + "." } ?? "Group access ended."
        }
    }
    private func trialLine(_ trial: Trial) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(trial.email).font(.subheadline.weight(.medium)).textSelection(.enabled)
            Caption(trial.cohort + " · " + (trial.revoked ? "Revoked" : (trial.active(now) ? "Ends " : "Ended ") + trial.end.formatted()))
            if trial.active(now) && editable {
                let actions = type > .large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6))
                                            : AnyLayout(HStackLayout(spacing: 12))
                actions {
                    if trial.extensionDate <= now.addingTimeInterval(365 * 86400) {
                        Button("Add 30 days") { pending = Change(trial: trial, extend: true) }
                    }
                    Button("End trial", role: .destructive) { pending = Change(trial: trial, extend: false) }
                }.font(.subheadline).buttonStyle(.bordered).disabled(busy || store.busy || store.writing)
            }
        }
    }
    private func load() async {
        guard !busy, store.snapshot?.access.owner == true, store.snapshot?.demo == false else { return }
        busy = true
        defer { busy = false }
        do {
            let response: Datum = try await store.request("owner/access")
            trials = response["grants"].list.compactMap(Trial.init).sorted { $0.end < $1.end }
            reply = response
            now = Date()
            notice = ""
        } catch {
            trials = []
            reply = .empty
            notice = "Couldn’t refresh trial records. Try again."
        }
    }
    private func apply(_ change: Change) async {
        let trial = change.trial
        guard !controlsBlocked, trial.active(Date()) else { return }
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
