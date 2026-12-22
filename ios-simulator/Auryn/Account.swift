import SwiftUI

struct AccountPage: View {
    @AppStorage("auryn.stream") private var streaming = true
    @State private var settings = false
    @Environment(\.dynamicTypeSize) private var textSize
    @AppStorage("auryn.appearance") private var appearance = "system"
    @EnvironmentObject private var store: Store

    var body: some View {
        ContentPage {
            if let data = store.snapshot {
                let access = data.access
                identity(data)
                if let issue = store.issue { RetryLine(message: issue) { Task { await store.refresh(forcePrices: false) } } }
                if !data.demo && access.owner { administration(access) }
                Button { settings = true } label: {
                    Surface(inset: 12) {
                        HStack(spacing: 12) {
                            Glyph(name: "slider.horizontal.3", color: Paint.green)
                            VStack(alignment: .leading, spacing: 3) {
                                Text("Research preferences").font(.subheadline.weight(.medium))
                                Caption("Signals, chart defaults & portfolio limits")
                            }
                            Spacer(minLength: 0)
                            Image(systemName: "chevron.right").font(.caption.weight(.medium)).foregroundStyle(Paint.muted)
                        }.frame(minHeight: 44)
                    }.contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityIdentifier("account.preferences")
                Kicker(title: "This device").padding(.top, 6)
                Surface {
                    Label("Appearance", systemImage: "circle.lefthalf.filled").font(.subheadline.weight(.medium)).accessibilityHidden(true)
                    Picker("Appearance", selection: $appearance) {
                        Text("System").tag("system")
                        Text("Light").tag("light")
                        Text("Dark").tag("dark")
                    }.aurynChoice(minimum: 208)
                    if !data.demo {
                        Divider()
                        LockSettings()
                        Label(store.rememberMe ? "Session saved on this device" : "Sign in again after the app closes",
                              systemImage: store.rememberMe ? "bookmark.fill" : "clock")
                            .font(.footnote).foregroundStyle(Paint.muted)
                    }
                    if data.marketEnabled {
                        Divider()
                        QuoteSettings(streaming: $streaming, symbols: data.symbols)
                    }
                }
                if !data.demo {
                    Kicker(title: "Account and support").padding(.top, 6)
                    Surface(inset: 12, gap: 2) {
                        ModuleRow("Plans and access", "/plans")
                        Divider()
                        ModuleRow("What’s new", "/changelog")
                        Divider()
                        DisclosureGroup("Help and information") {
                            ModuleRow("Help", "/help")
                            Divider()
                            ModuleRow("Contact", "/contact")
                            Divider()
                            ModuleRow("Privacy", "/privacy")
                            Divider()
                            ModuleRow("Terms", "/terms")
                        }.font(.subheadline.weight(.medium)).tint(Color.primary).frame(minHeight:48)
                        if access.preview == nil {
                            Divider()
                            NavigationLink {
                                AccountDeletionPage()
                            } label: {
                                HStack {
                                    Label("Delete account", systemImage: "person.crop.circle.badge.minus")
                                        .foregroundStyle(Paint.loss)
                                    Spacer()
                                    Image(systemName: "chevron.right").foregroundStyle(Paint.muted)
                                }.font(.subheadline.weight(.medium)).frame(minHeight: 44).contentShape(Rectangle())
                            }.buttonStyle(.plain).accessibilityIdentifier("account.deletion")
                        }
                    }
                }
                Button(role: .destructive) { Task { await store.leave() } } label: {
                    Label(data.demo ? "Exit sample" : "Sign out", systemImage: "rectangle.portrait.and.arrow.right")
                        .frame(maxWidth: .infinity, minHeight: 44)
                }.buttonStyle(.bordered).disabled(store.busy || store.writing)
            }
        }
        .navigationTitle("Account").navigationBarTitleDisplayMode(.inline)
        .sheet(isPresented: $settings) {
            NavigationStack { WorkspacePreferencePage() }
        }
        .interactiveDismissDisabled(store.writing)
    }

    private func identity(_ data: Snapshot) -> some View {
        let access = data.access
        let plan = access.owner ? "Owner" : access.plan.capitalized
        let badge = data.demo ? "Sample" : (access.preview.map { $0.capitalized + " preview" } ?? plan)
        let address = data.workspace.email ?? ""
        return PrismPanel(inset: 16, gap: 12) {
            HStack(spacing: 10) {
                if textSize <= .xLarge {
                    Group {
                        if let initial = address.first, initial.isLetter {
                            Text(String(initial).uppercased()).font(.title3.weight(.medium))
                        } else { Image(systemName: "person.fill") }
                    }
                    .foregroundStyle(Paint.green).frame(width: 44, height: 44)
                    .background(Paint.green.opacity(0.14), in: Circle())
                    .overlay(Circle().strokeBorder(Paint.green.opacity(0.32))).accessibilityHidden(true)
                }
                VStack(alignment: .leading, spacing: 3) {
                    Label(badge, systemImage: access.owner && access.preview == nil ? "shield.fill" : "person.crop.circle")
                        .font(.caption.weight(.medium)).foregroundStyle(Paint.amber)
                    Text(verbatim: address.isEmpty ? "AURYN account" : address)
                        .font(.subheadline.weight(.medium)).foregroundStyle(Paint.ink)
                        .fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
                }.frame(maxWidth: .infinity, alignment: .leading)
                if !data.demo {
                    Button { Task { await store.refresh(forcePrices: false) } } label: {
                        Group {
                            if store.busy { ActivityMark( immediate: true) }
                            else { Image(systemName: "arrow.clockwise").foregroundStyle(Paint.ink) }
                        }.frame(width: 44, height: 44).background(Paint.muted.opacity(0.11), in: Circle())
                    }.buttonStyle(.plain).disabled(store.busy || store.writing).accessibilityLabel("Refresh account")
                }
            }
            if !data.demo {
                Rectangle().fill(Paint.muted.opacity(0.18)).frame(height: 1)
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 16, alignment: .topLeading), count: textSize > .xLarge ? 1 : 2), spacing: 12) {
                    allocation("Research used", access.researchUsed, access.limits.research, Paint.green)
                    allocation("Watchlist", data.workspace.watchlist.count, access.limits.watchlist, Paint.violet)
                }
                if let until = access.grantUntil {
                    Label("Pro until " + stampText(until), systemImage: "calendar")
                        .font(.footnote.weight(.medium)).foregroundStyle(Paint.amber)
                }
                if access.sampleOnly { Text("Sample market data only").font(.footnote).foregroundStyle(Paint.muted) }
            } else {
                Text("Explore with sample data. Changes reset when you leave.").font(.footnote).foregroundStyle(Paint.muted)
            }
        }
    }

    private func allocation(_ name: String, _ used: Int, _ cap: Int, _ color: Color) -> some View {
        let fraction = cap > 0 ? CGFloat(min(max(used, 0), cap)) / CGFloat(cap) : 0
        return VStack(alignment: .leading, spacing: 6) {
            Text(name).font(.caption.weight(.medium)).foregroundStyle(Paint.muted)
            if used < 0 { Text("Unavailable").font(.subheadline).foregroundStyle(Paint.muted) }
            else {
                let count = Text(used.formatted()).font(.title3.weight(.medium)).foregroundStyle(Paint.ink)
                let limit = Text(cap < 0 ? "Unlimited" : "of " + cap.formatted())
                    .font(.caption.weight(.medium)).foregroundStyle(Paint.muted)
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .firstTextBaseline, spacing: 5) { count; limit }.fixedSize()
                    VStack(alignment: .leading, spacing: 2) { count; limit }
                }.monospacedDigit()
                if cap > 0 {
                    ProgressView(value: Double(fraction)).tint(color).accessibilityHidden(true)
                }
            }
        }.accessibilityElement(children: .combine)
    }

    private func administration(_ access: Access) -> some View {
        Surface(inset: 12, gap: 4) {
            Kicker(title: "Administration", color: Paint.amber)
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
            }.font(.subheadline.weight(.medium)).tint(Color.primary).frame(minHeight: 44)
            Divider()
            if let preview = access.preview {
                PlanPreview(current: preview)
            } else {
                DisclosureGroup("Preview member access") { PlanPreview(current: "owner") }
                    .font(.subheadline.weight(.medium)).tint(Color.primary).frame(minHeight: 44)
            }
        }
    }
}

// Keep high-frequency receipt updates local to this part of the account sheet.
private struct QuoteSettings: View {
    @EnvironmentObject private var store: Store
    @Binding var streaming: Bool
    let symbols: [String]

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Toggle(isOn: $streaming) {
                Label("Stream quotes", systemImage: "waveform.path.ecg")
            }.tint(Paint.green)
            if streaming {
                if store.streamList(symbols).isEmpty {
                    Caption("Open a stock or save a symbol to start streaming.")
                } else {
                    Caption(streamSummary).monospacedDigit()
                        .accessibilityIdentifier("account.streamStatus")
                }
            }
            if !symbols.isEmpty {
                TimelineView(.periodic(from: .now, by: 60)) { context in
                    let minutes = Int(QuoteSelection.interval(for: symbols, at: context.date) / 60)
                    Caption("Saved prices · Every \(minutes) min while open")
                }
            }
            DisclosureGroup("How prices refresh") {
                VStack(alignment: .leading, spacing: 8) {
                    if !symbols.isEmpty {
                        if let checked = store.lastSavedCheck {
                            Caption("Last full price check · " + localStamp(checked)).monospacedDigit()
                        }
                        if let message = store.priceMessage { Caption(message) }
                    }
                    Caption("When open, AURYN can receive trades once a second for up to 30 symbols, including the stock you’re viewing.")
                    Caption("Saved prices refresh about every 2 minutes from premarket through after-hours, then every 15 minutes. Saving crypto keeps the 2-minute schedule.")
                    Caption("Last trade uses your local time. A refresh only changes that time if a newer trade arrives. Prices can be delayed.")
                }.padding(.vertical, 6)
            }
            .font(.footnote.weight(.medium)).tint(Paint.muted)
            .frame(minHeight: 44)
        }
    }

    private var streamSummary: String {
        switch store.streamStatus {
        case .reconnecting: return "Reconnecting · Price checks continue"
        case .unavailable: return "Stream unavailable · Price checks continue"
        case .waiting, .receiving:
            guard let receipt = store.lastStreamReceipt else { return "Waiting for new trades" }
            return "Stream update received · " + localStamp(receipt)
        }
    }

    private func localStamp(_ date: Date) -> String {
        let today = Calendar.autoupdatingCurrent.isDateInToday(date)
        return date.formatted(date: today ? .omitted : .abbreviated, time: .standard)
    }
}

private enum Period: String, CaseIterable {
    case today = "Today", yesterday = "Yesterday", month = "This month", all = "All"
}

struct OwnerDirectory: View {
    typealias Directory = SignupCounts.Directory
    @EnvironmentObject private var store: Store
    @State private var directory: Directory?
    @State private var membersByDate: [Period: [Directory.Member]] = [:]
    @State private var counts: SignupCounts?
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
            PrismPanel(inset: 16, gap: 10) {
                HStack {
                    Label("Member signups", systemImage: "person.2.fill").font(.headline.weight(.medium)).foregroundStyle(Paint.ink)
                    Spacer(minLength: 4)
                    Button { refreshID += 1 } label: {
                        Group {
                            if loading { ActivityMark( immediate: true) }
                            else { Image(systemName: "arrow.clockwise").foregroundStyle(Paint.ink) }
                        }.frame(width: 44, height: 44).background(Paint.muted.opacity(0.11), in: Circle())
                    }.buttonStyle(.plain).disabled(loading || store.writing).accessibilityLabel("Refresh members")
                }
                if let counts {
                    totals(counts, membersByDate[.all]?.count ?? 0)
                    Text("Central time · Owner excluded").font(.caption.weight(.medium)).foregroundStyle(Paint.muted)
                }
            }
            if let feedback { Text(feedback).font(.subheadline) }
            if let problem { RetryLine(message: problem) { refreshID += 1 } }
            if let directory {
                if let counts {
                    Caption("Updated " + stampText(directory.asOf) + " local time")
                    if store.snapshot?.access.preview != nil { Caption("Return to Owner in Account to grant trials.") }
                    if counts.partial { Caption("Partial directory. Counts include only the accounts returned.") }
                    SearchField(term: $query, prompt: "Search email in this period")
                    Toggle("Eligible for a 30-day trial", isOn: $trialEligible).font(.subheadline).tint(Paint.green)
                    members()
                } else { Caption("Signup dates are unavailable. Refresh to try again.") }
            }
            Surface(inset: 12, gap: 2) {
                ModuleRow("Grant history and activity", "/audit")
                Divider()
                ModuleRow("Feature access and limits", "/permissions")
            }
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
                    VStack(alignment: .leading, spacing: 4) {
                        Text(key.rawValue).font(.caption.weight(.semibold)).foregroundStyle(period == key ? Paint.green : Paint.muted)
                        Text((values[key] ?? 0).formatted()).font(.title2.weight(.medium).monospacedDigit()).foregroundStyle(Paint.ink)
                    }
                    .padding(.horizontal, 12).padding(.vertical, 9).frame(maxWidth: .infinity, minHeight: 58, alignment: .leading)
                    .background(period == key ? Paint.green.opacity(0.16) : Paint.muted.opacity(0.07), in: RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(period == key ? Paint.green : Paint.muted.opacity(0.12)))
                }.buttonStyle(.plain).accessibilityAddTraits(period == key ? .isSelected : [])
            }
        }
    }

    // Parse join dates once per response, not once for every search keystroke.
    private func index(_ source: Directory) -> [Period: [Directory.Member]] {
        var calendar = Calendar(identifier: .gregorian)
        guard let zone = TimeZone(identifier: "America/Chicago"), let date = parseStamp(source.asOf) else { return [:] }
        calendar.timeZone = zone
        let prior = calendar.date(byAdding: .day, value: -1, to: date)
        var groups: [Period: [Directory.Member]] = [:]
        for member in source.accounts where !member.owner {
            groups[.all, default: []].append(member)
            guard let created = parseStamp(member.created) else { continue }
            if calendar.isDate(created, inSameDayAs: date) { groups[.today, default: []].append(member) }
            if let prior, calendar.isDate(created, inSameDayAs: prior) { groups[.yesterday, default: []].append(member) }
            if calendar.isDate(created, equalTo: date, toGranularity: .month) { groups[.month, default: []].append(member) }
        }
        return groups
    }

    @ViewBuilder private func members() -> some View {
        let list = (membersByDate[period] ?? []).filter { member in
            if trialEligible && (!member.confirmed || member.email.isEmpty || member.membership?.source != "free") { return false }
            return query.isEmpty || member.email.localizedCaseInsensitiveContains(query)
        }
        if list.isEmpty {
            Surface {
                Label("No matching signups", systemImage: "person.2").font(.subheadline.weight(.medium))
                if !query.isEmpty || trialEligible || period != .all {
                    Button("Show all members") { query = ""; trialEligible = false; period = .all; limit = 10 }
                        .font(.subheadline.weight(.medium)).frame(minHeight: 44)
                }
            }
        } else {
            HStack {
                Kicker(title: period.rawValue)
                Spacer()
                Text(list.count == 1 ? "1 member" : "\(list.count) members").font(.caption.weight(.semibold)).foregroundStyle(Paint.muted)
            }.padding(.top, 4)
        }
        ForEach(list.prefix(limit).indices, id: \.self) { index in
            let member = list[index]
            Surface(gap: 6) {
                Text(member.email.isEmpty ? "Email unavailable" : member.email).font(.subheadline.weight(.medium)).textSelection(.enabled)
                if let methods = member.methods, !methods.isEmpty {
                    Text(methods.map { $0.capitalized }.joined(separator: " · ")).font(.caption.weight(.medium)).foregroundStyle(Paint.violet)
                }
                Divider()
                ValueLine("Joined", stampText(member.created))
                ValueLine("Last sign-in", member.last.map { stampText($0) } ?? "Not recorded")
                if let access = member.membership {
                    Text(access.source.capitalized + (access.until.map { " · Until " + stampText($0) } ?? ""))
                        .font(.caption.weight(.semibold)).foregroundStyle(Paint.green)
                        .padding(.horizontal, 9).padding(.vertical, 5).background(Paint.green.opacity(0.1), in: Capsule())
                    if !member.confirmed { Caption("Waiting for email confirmation") }
                    else if access.source == "free" && !member.email.isEmpty && store.snapshot?.access.preview == nil {
                        Button("Grant 30 days of Pro") { pending = member.email }
                            .font(.subheadline.weight(.medium)).buttonStyle(.bordered).frame(minHeight: 44)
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
            membersByDate = index(result)
            counts = SignupCounts(result)
            directory = result
        } catch {
            guard !Task.isCancelled else { return }
            membersByDate = [:]
            counts = nil
            directory = nil
            problem = failureText(error)
        }
    }

    private func grant(_ email: String) async {
        guard !loading, !store.writing, store.snapshot?.access.owner == true, store.snapshot?.access.preview == nil,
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

struct WorkspacePreferencePage: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    @State private var draft = WorkspacePreferences()
    @State private var original: WorkspacePreferences?
    @State private var loading = true
    @State private var saving = false
    @State private var discard = false
    @State private var issue: String?
    @State private var conflict = false
    private var changed: Bool { original.map { draft != $0 } ?? false }
    private var preview: Bool { store.snapshot?.access.preview != nil }
    private var demo: Bool { store.snapshot?.demo == true }

    var body: some View {
        Group {
            if loading {
                WaitingLine("Loading preferences")
            } else if original == nil {
                ContentUnavailableView {
                    Label("Settings unavailable", systemImage: "wifi.exclamationmark")
                } description: {
                    Text(issue ?? "Check your connection and try again.")
                } actions: {
                    Button("Retry") { Task { await load() } }.buttonStyle(.bordered)
                }
            } else {
                Form {
                    if preview { Caption("Return to Owner to change your settings.") }
                    if demo { Caption("These changes stay in this demo session.") }
                    defaultsSection
                    panelsSection
                    limitsSection
                }.disabled(preview || saving).tint(Paint.violet)
                    .scrollContentBackground(.hidden).background { AurynBackdrop() }
            }
        }
        .navigationTitle("Research preferences").navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button(changed ? "Cancel" : "Done") {
                    if changed { discard = true } else { dismiss() }
                }.disabled(saving)
            }
            ToolbarItem(placement: .confirmationAction) {
                if saving { ActivityMark() }
                else if changed && !preview {
                    Button("Save") { Task { await save() } }
                        .disabled(store.busy || store.writing)
                        .accessibilityIdentifier("preferences.save")
                }
            }
        }
        .confirmationDialog("Discard changes?", isPresented:$discard, titleVisibility:.visible) {
            Button("Discard changes", role:.destructive) { dismiss() }
            Button("Keep editing", role:.cancel) {}
        }
        .alert("Settings weren’t saved", isPresented: Binding(get: {
            original != nil && issue != nil
        }, set: { if !$0 { issue = nil } })) {
            if conflict { Button("Reload latest") { Task { await load() } } }
            Button("Close",role:.cancel) {}
        } message: { Text(issue ?? "") }
        .interactiveDismissDisabled(changed || saving)
        .task { if original == nil { await load() } }
    }

    private var defaultsSection: some View {
        Section {
            Picker("Research style", selection: $draft.style) {
                ForEach(WorkspacePreferences.styles, id:\.self) { Text($0).tag($0) }
            }
            Picker("Time horizon", selection: $draft.horizon) {
                Text("Long term").tag("long")
                Text("Swing").tag("swing")
            }
            Picker("Detail", selection: $draft.detail) {
                Text("Simple").tag("essential")
                Text("Detailed").tag("advanced")
            }
            Picker("Chart period", selection: $draft.chartRange) {
                ForEach(WorkspacePreferences.ranges, id:\.self) { Text($0).tag($0) }
            }
            Picker("Watchlist order", selection: $draft.watchSort) {
                Text("Symbol").tag("name")
                Text("Price change").tag("change")
                Text("Review date").tag("review")
                Text("Upcoming earnings").tag("event")
            }
        } header: {
            Label("Research defaults",systemImage:"chart.line.uptrend.xyaxis").foregroundStyle(Paint.violet)
        } footer: {
            if !demo { Text("Saved to your AURYN account for new research views.") }
        }
    }

    @ViewBuilder private var panelsSection: some View {
        Section {
            flag("Business quality", "business", metric: true)
            flag("Valuation", "valuation", metric: true)
            flag("Technical conditions", "price", metric: true)
            flag("Ownership", "ownership", metric: true)
        } header: {
            Label("Overview evidence", systemImage:"square.grid.2x2").foregroundStyle(Paint.green)
        }
        Section {
            flag("Congressional transactions", "congressional")
            flag("Insider transactions", "insiders")
            flag("Institutional ownership", "institutions")
            flag("Options exposure", "options")
            flag("Technical indicators", "technicals")
        } header: {
            Label("Research panels", systemImage:"waveform.path.ecg").foregroundStyle(Paint.violet)
        } footer: { Text("Panels appear where your plan and the available data support them.") }
    }

    private func flag(_ label: String, _ key: String, metric: Bool = false) -> some View {
        let enabled = Binding<Bool>(get: {
            metric ? draft.visibleMetrics.contains(key) : !draft.hiddenSignals.contains(key)
        }, set: { isOn in
            if metric {
                draft.visibleMetrics = WorkspacePreferences.metrics.filter { $0 == key ? isOn : draft.visibleMetrics.contains($0) }
            } else {
                draft.hiddenSignals = WorkspacePreferences.signals.filter { $0 == key ? !isOn : draft.hiddenSignals.contains($0) }
            }
        })
        return Toggle(label, isOn: enabled).tint(Paint.green).accessibilityIdentifier("preferences." + key)
    }

    private var limitsSection: some View {
        Section {
            limit("Single holding", $draft.concentrationLimit, [10,15,20,25,30,40,50])
            limit("Loss per idea", $draft.maxLossPercent, [0.25,0.5,1,2,3,5,10])
            limit("Cash reserve", $draft.cashReservePercent, [0,5,10,15,20,25,50])
        } header: {
            Label("Portfolio review", systemImage:"chart.pie").foregroundStyle(Paint.amber)
        } footer: {
            Text("Holding weight uses priced investments. Defined-loss options and cash reserves use portfolio value including cash. These limits flag items for review.")
        }
    }

    private func limit(_ title: String, _ selection: Binding<Double?>, _ presets: [Double]) -> some View {
        let values = Set(presets + [selection.wrappedValue].compactMap { $0 }).sorted()
        return Picker(title, selection: selection) {
            Text("Off").tag(Double?.none)
            ForEach(values, id:\.self) { value in
                Text(number(value, digits: 4) + "%").tag(Optional(value))
            }
        }
    }

    @MainActor private func load() async {
        loading = true
        issue = nil
        original = nil
        defer { loading = false }
        do {
            let result = try await store.reloadPreferences()
            draft = result
            original = result
        } catch { issue = (error as? PreferenceIssue)?.errorDescription ?? failureText(error) }
    }

    @MainActor private func save() async {
        guard let original, changed, !saving else { return }
        saving = true
        conflict = false
        defer { saving = false }
        do {
            try await store.savePreferences(draft, original: original)
            dismiss()
        } catch let error as PreferenceIssue {
            if case .conflict = error { conflict = true }
            issue = error.errorDescription
        } catch { issue = failureText(error) }
    }
}

// Only an authenticated initiation. A confirmed response records a request,
// never a claim that data was already erased.
private struct AccountDeletionPage: View {
    private struct Status: Decodable, Sendable {
        let pending: Bool
        let days: Int
        let reference: String?
        let email: String?
        let confirmation: String?
        var period: String { String(days) + (days == 1 ? " day" : " days") }
    }

    @EnvironmentObject private var store: Store
    @State private var status: Status?
    @State private var busy = false
    @State private var confirm = false
    @State private var errorMessage: String?

    var body: some View {
        ContentPage {
            Surface {
                if busy {
                    ProgressView("Checking request…")
                } else if let errorMessage {
                    Caption(errorMessage)
                    Button("Try again") { Task { await check() } }.frame(minHeight: 44)
                } else if let status {
                    if status.pending, let reference = status.reference {
                        Label("Deletion requested", systemImage: "clock").font(.headline)
                        Text("We’ll email you when deletion is complete, within \(status.period) of your request. Your account is still active.")
                        Caption("Reference " + String(reference.prefix(8))).textSelection(.enabled)
                    } else if let address = status.email, let confirmation = status.confirmation {
                        Text(verbatim: address).font(.headline).textSelection(.enabled)
                        Text("Deletion permanently removes this account and its data across web and iOS, except records we must legally retain. Cancel any paid subscription separately.")
                        Caption("We process requests manually within " + status.period + " and email you when complete.")
                        Button("Request account deletion", role: .destructive) { confirm = true }
                            .frame(minHeight: 44).disabled(store.busy || store.writing)
                            .confirmationDialog("Request permanent deletion?", isPresented: $confirm, titleVisibility: .visible) {
                                Button("Confirm deletion request", role: .destructive) {
                                    Task { await check(confirmation: confirmation) }
                                }
                                Button("Keep account", role: .cancel) {}
                            }
                    }
                }
            }
        }
        .navigationTitle("Delete account")
        .navigationBarTitleDisplayMode(.inline)
        .task { await check() }
    }

    @MainActor private func check(confirmation: String? = nil) async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        errorMessage = nil
        do {
            var body: Data?
            if let confirmation {
                body = try JSONEncoder().encode(["action": "request-deletion", "confirmation": confirmation])
            }
            let result: Status = try await store.request("account-deletion", body: body)
            guard result.days > 0,
                  result.pending ? result.reference != nil : (confirmation == nil && result.confirmation != nil && result.email != nil)
            else { throw URLError(.badServerResponse) }
            status = result
        } catch {
            status = nil
            switch (error as? RequestFailure)?.code {
            case 401: errorMessage = "Sign in again to continue."
            case 403: errorMessage = "Exit preview and verify your email to continue."
            case 429: errorMessage = "Please try again later."
            default: errorMessage = "Couldn’t check your deletion request. Try again."
            }
        }
    }
}
