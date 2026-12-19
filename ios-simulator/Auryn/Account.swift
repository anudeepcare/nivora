import SwiftUI

struct AccountPage: View {
    @AppStorage("auryn.stream") private var streaming = false
    @AppStorage("auryn.appearance") private var appearance = "system"
    @EnvironmentObject private var store: Store

    var body: some View {
        ContentPage {
            if let data = store.snapshot {
                let access = data.access
                let limits = access.limits
                AuroraPanel(tint: Paint.violet) {
                    HStack(spacing: 12) {
                        Glyph(name: "person.fill")
                        VStack(alignment: .leading, spacing: 3) {
                            Kicker(title: data.demo ? "Sample" : access.owner ? "Owner" : access.plan, color: Paint.violet)
                            Text(data.workspace.email ?? "AURYN account").font(.subheadline.bold()).textSelection(.enabled)
                        }
                        Spacer(minLength: 0)
                        if !data.demo {
                            Button { Task { await store.refresh(forcePrices: false) } } label: {
                                Image(systemName: "arrow.clockwise").frame(width: 44, height: 44)
                            }.disabled(store.busy || store.writing).accessibilityLabel("Refresh account")
                        }
                    }
                    if !data.demo {
                        Divider()
                        LazyVGrid(columns: [GridItem(.adaptive(minimum: 136), spacing: 12, alignment: .topLeading)]) {
                            Readout(name: "Research used", value: usage(access.researchUsed, limits.research))
                            Readout(name: "Watchlist", value: usage(data.workspace.watchlist.count, limits.watchlist))
                        }
                        if let until = access.grantUntil { ValueLine("Pro access until", stampText(until)) }
                        if access.sampleOnly { Caption("Market data is limited to samples for this account.") }
                    }
                }
                if let issue = store.issue { Caption(issue) }
                if !data.demo && access.owner {
                    Kicker(title: "Administration", color: Paint.amber).padding(.top, 6)
                    Surface(inset: 12, gap: 2) {
                        PlanPreview(current:access.preview ?? "owner")
                        Divider()
                        ModuleRow("New members & trial access", "/owner")
                        Divider()
                        ModuleRow("Grant history", "/audit")
                        Divider()
                        DisclosureGroup("Administration tools") {
                            ModuleRow("Feature access and limits", "/permissions")
                            Divider()
                            ModuleRow("Support inbox", "/inbox")
                            Divider()
                            ModuleRow("Testing sessions", "/validation")
                        }.font(.subheadline.weight(.medium)).tint(Color.primary).frame(minHeight:48)
                    }
                }
                Kicker(title: "This device").padding(.top, 6)
                Surface {
                    Picker("Appearance", selection: $appearance) {
                        Text("System").tag("system")
                        Text("Light").tag("light")
                        Text("Dark").tag("dark")
                    }.pickerStyle(.segmented)
                    Divider()
                    LockSettings()
                    if data.marketEnabled {
                        Divider()
                        Toggle("Stream quotes", isOn:$streaming).tint(Paint.green)
                        Caption("Updates the first 30 symbols in your holdings and watchlist while the app is active. Research uses its own dated snapshot.")
                        if streaming { Label(store.streamStatus, systemImage:"waveform.path.ecg").font(.caption).foregroundStyle(.secondary) }
                    }
                }
                if !data.demo {
                    Kicker(title: "Account tools").padding(.top, 6)
                    Surface(inset: 12, gap: 2) {
                        ModuleRow("Plans and access", "/plans")
                    }
                    Surface(inset:12, gap:2) {
                        DisclosureGroup("Help and information") {
                            ModuleRow("Help", "/help")
                            Divider()
                            ModuleRow("Contact", "/contact")
                            Divider()
                            ModuleRow("What’s new", "/changelog")
                            Divider()
                            ModuleRow("Privacy", "/privacy")
                            Divider()
                            ModuleRow("Terms", "/terms")
                        }.font(.subheadline.weight(.medium)).tint(Color.primary).frame(minHeight:48)
                    }
                }
                Button(role: .destructive) { Task { await store.leave() } } label: {
                    Label(data.demo ? "Exit sample" : "Sign out", systemImage: "rectangle.portrait.and.arrow.right")
                        .frame(maxWidth: .infinity, minHeight: 44)
                }.buttonStyle(.bordered).disabled(store.busy || store.writing)
            }
        }
        .navigationTitle("Account").navigationBarTitleDisplayMode(.inline)
        .interactiveDismissDisabled(store.writing)
    }

    private func usage(_ n: Int, _ maxCount: Int) -> String {
        if n < 0 { return "Unavailable" }
        return maxCount < 0 ? "\(n) · Unlimited" : "\(n) of \(maxCount)"
    }
}

private enum Period: String, CaseIterable {
    case today = "Today", yesterday = "Yesterday", month = "This month", all = "All"
}

struct OwnerDirectory: View {
    typealias Directory = SignupCounts.Directory
    @EnvironmentObject private var store: Store
    @State private var directory: Directory?
    @State private var period: Period = .month
    @State private var trialEligible = false
    @Environment(\.horizontalSizeClass) private var width
    @Environment(\.dynamicTypeSize) private var type
    @State private var query = ""
    @State private var limit = 10
    @State private var pending: String?
    @State private var loading = false
    @State private var problem: String?
    @State private var feedback: String?
    @State private var refreshID = 0

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("New members").font(.headline)
                Spacer()
                if loading { ProgressView().controlSize(.small) }
                Button { refreshID += 1 } label: {
                    Image(systemName: "arrow.clockwise").frame(width: 44, height: 44)
                }.disabled(loading || store.writing).accessibilityLabel("Refresh members")
            }
            if let feedback { Text(feedback).font(.subheadline) }
            if let problem { RetryLine(message: problem) { refreshID += 1 } }
            if let directory {
                if let counts = SignupCounts(directory) {
                    totals(counts, directory.accounts.filter { !$0.owner }.count)
                    Caption("Central time · Excludes the owner · \(stampText(directory.asOf)) local refresh")
                    if counts.partial { Caption("Partial directory. Counts include only the accounts returned.") }
                    SearchField(term: $query, prompt: "Search email in this period")
                    Toggle("Eligible for a 30-day trial", isOn: $trialEligible).font(.subheadline)
                    members(directory)
                } else { Caption("Signup dates are unavailable. Refresh to try again.") }
            }
            ModuleRow("Grant history and activity", "/audit")
            ModuleRow("Feature access and limits", "/permissions")
        }
        .task(id: refreshID) { await reload() }
        .onChange(of: trialEligible) { _, _ in limit = 10 }
        .onChange(of: query) { _, _ in limit = 10 }
        .alert("Grant 30 days of Pro?", isPresented: Binding(
            get: { pending != nil }, set: { if !$0 { pending = nil } }
        ), presenting: pending) { email in
            Button("Grant trial") { Task { await grant(email) } }
            Button("Cancel", role: .cancel) {}
        } message: { email in
            Text("Give \(email) complimentary access for 30 days. This changes the real account.")
        }
    }

    private func totals(_ counts: SignupCounts, _ total: Int) -> some View {
        let values: [Period: Int] = [.today: counts.today, .yesterday: counts.yesterday, .month: counts.month, .all: total]
        let n = type.isAccessibilitySize ? 1 : (width == .regular ? 4 : 2)
        return LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: n), spacing: 8) {
            ForEach(Period.allCases, id: \.self) { key in
                Button {
                    period = key
                    limit = 10
                } label: {
                    HStack {
                        Text(key.rawValue).font(.footnote.weight(.medium))
                        Spacer(minLength: 3)
                        Text(String(values[key] ?? 0)).font(.title3.bold().monospacedDigit())
                    }
                    .padding(.horizontal, 11).frame(maxWidth: .infinity, minHeight: 54)
                    .background(period == key ? Paint.violet.opacity(0.12) : Paint.soft, in: RoundedRectangle(cornerRadius: 11))
                    .foregroundStyle(period == key ? Paint.violet : Color.primary)
                }.buttonStyle(.plain).accessibilityAddTraits(period == key ? .isSelected : [])
            }
        }
    }

    private func filter(_ source: Directory) -> [Directory.Member] {
        var calendar = Calendar(identifier: .gregorian)
        guard let zone = TimeZone(identifier: "America/Chicago"), let date = parseStamp(source.asOf) else { return [] }
        calendar.timeZone = zone
        let yesterday = calendar.date(byAdding: .day, value: -1, to: date)
        return source.accounts.filter { member in
            guard !member.owner, query.isEmpty || member.email.localizedCaseInsensitiveContains(query) else { return false }
            if trialEligible && (!member.confirmed || member.email.isEmpty || member.membership?.source != "free") { return false }
            if period == .all { return true }
            guard let created = parseStamp(member.created) else { return false }
            switch period {
            case .today: return calendar.isDate(created, inSameDayAs: date)
            case .yesterday: return yesterday.map { calendar.isDate(created, inSameDayAs: $0) } ?? false
            case .month: return calendar.isDate(created, equalTo: date, toGranularity: .month)
            case .all: return true
            }
        }
    }

    @ViewBuilder private func members(_ source: Directory) -> some View {
        let list = filter(source)
        if list.isEmpty { Caption("No matching signups for this period.") }
        ForEach(list.prefix(limit).indices, id: \.self) { index in
            let member = list[index]
            Surface(gap: 6) {
                Text(member.email.isEmpty ? "Email unavailable" : member.email).font(.subheadline.bold()).textSelection(.enabled)
                Caption("Joined \(stampText(member.created)) · \(member.methods?.joined(separator: ", ") ?? "")")
                Caption(member.last.map { "Last sign-in " + stampText($0) } ?? "No sign-in recorded")
                if let access = member.membership {
                    Text(access.source.capitalized + (access.until.map { " · Until " + stampText($0) } ?? ""))
                        .font(.footnote.weight(.medium)).foregroundStyle(Paint.green)
                    if !member.confirmed { Caption("Waiting for email confirmation") }
                    else if access.source == "free" && !member.email.isEmpty {
                        Button("Grant 30 days of Pro") { pending = member.email }
                            .font(.subheadline.weight(.semibold)).buttonStyle(.bordered).frame(minHeight: 44)
                            .disabled(store.busy || loading || store.writing)
                    }
                } else { Caption("Access status unavailable") }
            }
        }
        if list.count > limit { Button("Show more members") { limit += 10 }.frame(minHeight: 44) }
    }

    private func reload() async {
        guard store.snapshot?.access.owner == true else { return }
        problem = nil
        loading = true
        defer { loading = false }
        do {
            let result: Directory = try await store.request("owner/accounts")
            try Task.checkCancellation()
            directory = result
        } catch {
            guard !Task.isCancelled else { return }
            directory = nil
            problem = failureText(error)
        }
    }

    private func grant(_ email: String) async {
        guard !loading, !store.writing, store.snapshot?.access.owner == true,
              directory?.accounts.contains(where: {
                  $0.email == email && $0.confirmed && !$0.owner && $0.membership?.source == "free"
              }) == true else { return }
        let until = ISO8601DateFormatter().string(from: Date().addingTimeInterval(30 * 86400))
        do {
            try await store.save("owner/access", values: [
                "action": "grant", "email": email, "cohort": "friends", "expiresAt": until,
                "reason": "30-day friend trial"
            ])
            feedback = "Granted \(email) Pro until \(stampText(until))."
        } catch { feedback = "Couldn’t confirm the trial. Check membership before retrying." }
        await reload()
    }
}
