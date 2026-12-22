import SwiftUI
import UserNotifications
import UIKit

struct NotesEditor: View {
    @EnvironmentObject private var store: Store
    let symbol: String
    @State private var fields: [String:String] = [:]
    @State private var ready = false
    @State private var working = false
    @State private var message = ""
    @State private var review: Datum?
    @State private var retry = 0
    private func field(_ name: String, _ fallback: String = "") -> Binding<String> {
        Binding(get: { fields[name] ?? fallback }, set: { fields[name] = $0; message = ""; review = nil })
    }
    @FocusState private var editing: String?
    @Environment(\.dynamicTypeSize) private var size
    private func input(_ key: String, _ label: String, _ prompt: String, lines: Int = 1) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.subheadline.weight(.medium))
            TextField(prompt, text: field(key), axis: .vertical).lineLimit(lines...max(lines, 8))
                .focused($editing, equals: key).font(.callout)
                .padding(12).frame(minHeight: 46).background(Paint.soft.opacity(0.60), in: RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(editing == key ? Paint.violet : Paint.hairline))
        }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 15) {
            if ready { form }
            else if message.isEmpty { WaitingLine("Loading notes") }
            else { RetryLine(message: message) { retry += 1 } }
        }.task(id: retry) {
            guard !ready else { return }
            message = ""
            do {
                let result: Datum = try await store.request("documents", ["kind":"note","key":symbol])
                let docs = result["documents"].list
                try Task.checkCancellation()
                if let record = docs.first(where: { $0["key"].string == symbol }) {
                    guard let body = record["body"].raw as? [String:String] else { throw RequestFailure(code: 422) }
                    fields = body
                } else if docs.count >= 200 {
                    message = "Only the latest 200 notes were returned. Editing is paused to protect older notes."
                    return
                }
                ready = true
            } catch { message = failureText(error) }
        }
    }
    private func option(_ title: String, _ selected: Binding<String>, _ values: [String]) -> some View {
        Menu {
            Picker(title, selection: selected) {
                ForEach(values, id: \.self) { Text(human($0)).tag($0) }
            }
        } label: {
            VStack(alignment: .leading, spacing: 5) {
                Kicker(title: title)
                HStack {
                    Text(human(selected.wrappedValue)).font(.subheadline.weight(.medium)).foregroundStyle(Paint.ink)
                    Spacer(minLength: 3)
                    Image(systemName: "chevron.down").font(.caption.weight(.medium)).foregroundStyle(Paint.violet)
                }
            }.padding(11).background(Paint.violet.opacity(0.065), in: RoundedRectangle(cornerRadius: 13))
        }.buttonStyle(.plain)
    }
    @ViewBuilder private var form: some View {
        let layout = size > .large ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout(spacing: 8))
        let parts = ["thesis","counterargument","milestone","condition"]
        let done = parts.filter { !(fields[$0] ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }.count
        AuroraPanel(tint: Paint.amber) {
            HStack {
                Label(symbol + " thesis", systemImage: "note.text").font(.headline.weight(.medium))
                Spacer()
                Text("\(done) of 4").font(.caption.weight(.medium))
            }
            ProgressView(value: Double(done), total: 4).tint(Paint.amber)
            if let date = fields["reviewDate"], !date.isEmpty { Caption("Next review · " + stampText(date)) }
            else { Caption("Record your case, a risk and a milestone, then set a condition to review.") }
        }
        layout {
            option("Status", field("status","researching"), ["researching","intact","review","broken"])
            option("Horizon", field("horizon","long-term"), ["long-term","swing","tactical"])
        }
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 270), spacing: 14, alignment: .topLeading)], spacing: 12) {
            input("thesis", "Why \(symbol)?", "The strongest reason to own it", lines: 2)
            input("counterargument","Opposing case","What could undermine the business?", lines: 2)
            input("milestone","Next milestone","Specific result or event")
            input("condition","What would change your mind?", "A condition you can check")
        }
        if let thesis = fields["thesis"], !thesis.isEmpty {
            Button("Organize my thesis", systemImage: "text.badge.checkmark") {
                var sentences: [String] = []
                thesis.enumerateSubstrings(in: thesis.startIndex..<thesis.endIndex, options: .bySentences) { part, _, _, _ in
                    if let part { sentences.append(part) }
                }
                var filled = 0
                for (key, words) in [("counterargument",["risk","however","unless","downside","concern"]),("milestone",["next","quarter","by 20","milestone"]),("condition",["if ","below","above","reconsider","invalidate"])] {
                    guard (fields[key] ?? "").trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else { continue }
                    if let sentence = sentences.first(where: { s in words.contains { s.lowercased().contains($0) } }) {
                        fields[key] = sentence
                        filled += 1
                    }
                }
                message = filled > 0 ? "Draft updated. Review the suggested fields before saving." : "No matching sentences for the empty fields."
            }.frame(minHeight:44)
            DeviceExplanation(evidence: thesis)
        }
        DisclosureGroup("Review and sources") {
            VStack(spacing: 12) {
                input("reviewDate","Next review","YYYY-MM-DD")
                input("evidenceDate","Evidence date","YYYY-MM-DD")
                input("sourceUrl","Source URL","https://").autocorrectionDisabled().textInputAutocapitalization(.never)
            }.padding(.top, 10)
        }
        if !symbol.contains("/") && store.snapshot?.access.features.financials == true {
            Toggle("Monitor a financial threshold", isOn: Binding(get: { fields["monitorEnabled"] == "true" },
                          set: { fields["monitorEnabled"] = String($0); message = ""; review = nil }))
            if fields["monitorEnabled"] == "true" {
                Picker("Metric", selection: field("monitorMetric","margin")) {
                    Text("Operating margin below (%)").tag("margin")
                    Text("Interest coverage below (×)").tag("interestCoverage")
                    Text("Current ratio below (×)").tag("currentRatio")
                    Text("Stock pay / revenue above (%)").tag("sbcRevenue")
                }
                input("monitorThreshold","Threshold","Enter a value").keyboardType(.numbersAndPunctuation)
            }
        }
        if !(fields["thesis"] ?? "").isEmpty {
            PDFAction(title:"Private memo PDF") {
                let rows = ["thesis","counterargument","milestone","condition","reviewDate","status"].compactMap { key -> String? in
                    guard let value = fields[key], !value.isEmpty else {return nil}
                    return key.capitalized + " · " + value
                }
                return ResearchPages(name:symbol,stamp:ISO8601DateFormatter().string(from:Date()),sections:[.init(title:"Private memo · includes draft",rows:rows)])
            }
        }
        Button(working ? "Saving…" : "Save research note") { Task { await save() } }.buttonStyle(SolidAction())
            .disabled(working || store.writing)
        if !message.isEmpty { Caption(message) }
        VersionHistory(symbol:symbol).id(symbol + String(working))
        if let review { Branch(title: "Threshold check", value: review) }
    }
    private func save() async {
        guard !working else { return }
        working = true
        defer { working = false }
        let values = fields
        do {
            try await store.save("documents", values: ["kind":"note","key":symbol,"body":values])
            guard values == fields else { return }
            message = "Saved for \(symbol)."
            if values["monitorEnabled"] == "true" {
                do { review = try await store.post("thesis-monitor", ["symbol":symbol]) }
                catch { message = "Saved. The threshold check is unavailable." }
            }
        } catch { message = failureText(error) }
    }
}

private enum AlertInput {
    static let noAmount: Set<String> = ["new-filing", "company-news", "analyst-news", "insider-news", "pace-change"]
    static func threshold(_ category: String, _ level: String, _ ticker: String) -> Double? {
        if noAmount.contains(category) { return 0 }
        let text = level.trimmingCharacters(in: .whitespacesAndNewlines)
        let raw = Locale.current.decimalSeparator == "," ? text.replacingOccurrences(of: ",", with: ".") : text
        guard let value = Double(raw), value.isFinite else { return nil }
        switch category {
        case "day-down": return (0.01...100).contains(value) ? value : nil
        case "day-up": return (0.01...1000).contains(value) ? value : nil
        case "atlas-change": return (0.1...10).contains(value) ? value : nil
        case "monthly-zone": return value.rounded() == value && (0...4).contains(value) ? value : nil
        case "earnings-soon": return value.rounded() == value && (1...30).contains(value) ? value : nil
        case "interest-below", "sbc-above", "current-below": return (0...1000).contains(value) ? value : nil
        case "margin-below": return (-1000...1000).contains(value) ? value : nil
        case "exposure-approach", "exposure-cross":
            return value > 0 && value <= 1_000_000_000 && !ticker.contains("/") ? value : nil
        default: return value > 0 ? value : nil
        }
    }
}

struct AlertDesk: View {
    @EnvironmentObject private var store: Store
    @State private var symbol = ""
    @State private var category = "day-down"
    @State private var level = "10"
    @State private var rules = [Datum]()
    @State private var activeCount: Int?
    @State private var unreadEvents = [Datum]()
    @State private var events = [Datum]()
    @State private var editing = false
    @State private var delivery = false
    @State private var working = false
    @State private var problem: String?
    @State private var removal: String?
    @State private var check: Datum?
    @State private var unreadOnly = false
    private let noAmount = AlertInput.noAmount
    private let labels = ["day-down":"Daily drop (%)", "day-up":"Daily gain (%)",
                          "company-news":"Company news", "analyst-news":"Analyst headlines", "insider-news":"Insider headlines",
                          "atlas-change":"Atlas score change", "pace-change":"Completed Pace change",
                          "price-above":"Price above ($)", "price-below":"Price below ($)", "monthly-zone":"Monthly Pace (0–4)",
                          "earnings-soon":"Days before earnings (1–30)", "new-filing":"New filing", "interest-below":"Interest coverage below (×)",
                          "exposure-approach":"Approaching an exposure strike ($)", "exposure-cross":"Crossing an exposure strike ($)",
                          "sbc-above":"Stock pay / revenue above (%)", "current-below":"Current ratio below (×)", "margin-below":"Operating margin below (%)"]
    private var ticker: String { symbol.trimmingCharacters(in: .whitespacesAndNewlines).uppercased() }
    private var available: [String] {
        let exposure = store.snapshot?.marketEnabled == true && store.snapshot?.access.features.options == true
        let order = ["day-down","day-up","price-below","price-above","company-news","analyst-news","insider-news",
                     "pace-change","monthly-zone","atlas-change","earnings-soon","new-filing","margin-below",
                     "interest-below","sbc-above","current-below","exposure-approach","exposure-cross"]
        return order.filter { exposure || !$0.hasPrefix("exposure-") }
    }
    private var threshold: Double? { AlertInput.threshold(category, level, ticker) }
    private var canCreate: Bool {
        validTicker(ticker) && available.contains(category) && threshold != nil
    }
    @ViewBuilder private func checkSummary(_ result: Datum) -> some View {
        let issues = result["errors"].list.compactMap { $0.string }
        let checked = result["checked"].text
        let total = result["total"].text
        let created = result["created"].text
        VStack(alignment: .leading, spacing: 4) {
            if result["total"].numeric == 0 {
                Caption("No active custom rules. Portfolio updates run separately on a schedule.")
            } else {
                Caption("Checked " + checked + " of " + total + " rules · " + created + " new")
                if let remaining = result["remaining"].numeric, remaining > 0 {
                    Caption("Check again to continue with the remaining rules.")
                }
            }
            if !issues.isEmpty {
                DisclosureGroup("Check issues (" + String(issues.count) + ")") {
                    ForEach(issues.indices, id: \.self) { index in Caption(issues[index]) }
                }.font(.subheadline)
            }
        }.accessibilityElement(children: .contain)
    }
    private var activity: some View {
        let unread = unreadEvents
        let shown = unreadOnly ? unread : events
        return VStack(alignment: .leading, spacing: 10) {
            if !events.isEmpty {
                Picker("Activity", selection: $unreadOnly) {
                    Text("All · \(events.count)").tag(false)
                    Text("Unread · \(unread.count)").tag(true)
                }.aurynChoice(minimum: 198).accessibilityIdentifier("alerts.filter")
            }
            if shown.isEmpty && activeCount != nil && !working && problem == nil {
                Caption(unreadOnly ? "You’re caught up." : "Recent alert events appear here.")
            }
            LazyVStack(alignment: .leading, spacing: 6) {
                ForEach(shown.indices, id: \.self) { i in
                    eventRow(shown[i])
                }
            }
        }
    }

    private func eventRow(_ record: Datum) -> some View {
        let company = record["symbol"].text
        return VStack(alignment: .leading, spacing: 6) {
            if company.uppercased() != "ACCOUNT", validTicker(company), let data = store.snapshot, data.marketEnabled {
                let lens = destination(record)
                let link = Ticker(symbol: company, view: lens.allowed(data, company) ? lens : .chart)
                NavigationLink(value: link) {
                    HStack {
                        CompanyMark(symbol: company, size: 28)
                        Text(record["title"].text).font(.subheadline.weight(.medium)).multilineTextAlignment(.leading)
                        Spacer(minLength: 5)
                        Image(systemName: "chevron.right").font(.caption.weight(.medium)).foregroundStyle(Paint.violet)
                    }.frame(minHeight: 44).contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityHint("Open research for " + company)
            } else { Text(record["title"].text).font(.subheadline.weight(.medium)) }
            if let detail = record["detail"].string, !detail.isEmpty, detail != record["title"].string {
                Text(verbatim: detail).font(.footnote).foregroundStyle(Paint.muted)
                    .fixedSize(horizontal: false, vertical: true)
                if let source = record["source_url"].string, let url = URL(string: source), url.scheme == "https", url.host != nil {
                    Link("Read original source ↗", destination: url).font(.footnote.weight(.medium)).frame(minHeight: 44)
                }
            }
            HStack(spacing: 8) {
                Text(stampText(record["created_at"].string)).font(.caption)
                    .foregroundStyle(Paint.muted).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                if record["read_at"].missing {
                    Button { Task { await run("read", record["id"].text) } } label: {
                        Text("Mark read").font(.footnote.weight(.medium))
                            .frame(minHeight: 44).contentShape(Rectangle())
                    }.layoutPriority(1)
                }
            }
            Divider()
        }
    }
    // Keep the event destinations aligned with lib/research-inbox.ts.
    private func destination(_ record: Datum) -> Lens {
        if record["rule_key"].text.hasPrefix("thesis:") { return .notes }
        switch record["event_key"].text.components(separatedBy: ":").first ?? "" {
        case "price", "trend", "range": return .chart
        case "valuation": return .valuation
        case "monthly": return .pace
        case "earnings", "filing", "news": return .news
        case "financial": return .financials
        case "exposure": return .options
        default: return .atlas
        }
    }
    private var guidance: String? {
        switch category {
        case "day-down", "day-up": return "Enter a positive percentage, such as 10. Checks compare with the previous close. Each rule alerts at most once per market day."
        case "price-above", "price-below": return "Enter a fixed USD price. The rule alerts once when a checked price meets your level."
        case "company-news": return "New company headlines after you save this rule."
        case "analyst-news": return "Company headlines about analyst calls and price targets. These are keyword matches."
        case "insider-news": return "Headlines matching insider keywords. Verify trades in filings."
        case "pace-change": return "A change in the completed monthly Pace zone after the first reading."
        case "atlas-change": return "Enter a change of 0.1 to 10 points. The first check records a baseline for the balanced score."
        default: return nil
        }
    }

    private var createForm: some View {
        DisclosureGroup("New alert", isExpanded: $editing) {
            VStack(alignment: .leading, spacing: 12) {
                TextField("Symbol", text: $symbol).textInputAutocapitalization(.characters)
                    .autocorrectionDisabled().textFieldStyle(.roundedBorder)
                    .accessibilityIdentifier("alerts.symbol")
                Picker("Condition", selection: $category) {
                    ForEach(available, id: \.self) { Text(labels[$0] ?? $0).tag($0) }
                }.pickerStyle(.menu).onChange(of: category) { _, _ in
                    level = category.hasPrefix("day-") ? "10" : ""
                }
                if let guidance { Caption(guidance) }
                if category == "monthly-zone" {
                    Picker("Completed month", selection: $level) {
                        Text("Pick").tag("")
                        ForEach(0...4, id: \.self) { Text("P\($0)").tag(String($0)) }
                    }.aurynChoice(minimum: 289)
                } else if !noAmount.contains(category) {
                    TextField(category.hasPrefix("exposure-") ? "Strike in USD" : "Threshold", text: $level)
                        .keyboardType(.numbersAndPunctuation).textFieldStyle(.roundedBorder)
                        .accessibilityIdentifier("alerts.threshold")
                    if category.hasPrefix("exposure-") {
                        Caption("Use a stock symbol and a measured strike. The first check sets a baseline. Later checks look for a move within 0.5% or a crossing.")
                    }
                    if !level.isEmpty && threshold == nil { Caption("Check the value and units for this condition.") }
                }
                Button("Create alert") { Task { await run("add") } }.buttonStyle(SolidAction())
                    .disabled(!canCreate || store.writing)
            }.padding(.vertical, 10)
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Group {
                    if let active = activeCount {
                        Text(active == 1 ? "1 active custom rule" : String(active) + " active custom rules")
                    } else {
                        Text(problem == nil ? "Checking rules…" : "Rules unavailable")
                    }
                }
                .font(.subheadline.weight(.medium)).monospacedDigit()
                .frame(maxWidth: .infinity, alignment: .leading)
                Button { Task { await run("check") } } label: {
                    Text("Check rules").font(.footnote.weight(.medium)).opacity(working ? 0 : 1)
                        .frame(minWidth: 74, minHeight: 44).contentShape(Rectangle())
                        .overlay { if working { ActivityMark(immediate: true) } }
                }.disabled(working).accessibilityLabel(working ? "Updating alerts" : "Check rules")
            }
            if let check { checkSummary(check) }
            if let problem { RetryLine(message: problem) { Task { await run() } } }
            deliveryRow
            createForm.disabled(working)
            if !rules.isEmpty { savedRules.disabled(working) }
            Divider()
            SectionTitle("Activity")
            activity.disabled(working)
        }.task { await run() }
        .confirmationDialog("Remove this alert?", isPresented: Binding(get: { removal != nil }, set: { if !$0 { removal = nil } }), presenting: removal) { id in
            Button("Remove alert", role: .destructive) { Task { await run("delete", id) } }
        }
    }
    private var deliveryRow: some View {
        Button { delivery = true } label: {
            HStack(spacing: 11) {
                Image(systemName: "bell.badge").font(.body.weight(.medium))
                    .foregroundStyle(Paint.violet).frame(width: 26).accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 3) {
                    Text("Alert delivery").font(.subheadline.weight(.medium)).foregroundStyle(Paint.ink)
                    Text(store.snapshot?.access.preview == nil
                        ? "Portfolio updates, email and push"
                        : "Exit plan preview to manage delivery")
                        .font(.footnote).foregroundStyle(Paint.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .multilineTextAlignment(.leading)
                Image(systemName: "chevron.right").font(.caption.weight(.medium))
                    .foregroundStyle(Paint.muted).accessibilityHidden(true)
            }
            .padding(.horizontal, 11).padding(.vertical, 10)
            .background(Paint.violet.opacity(0.055), in: RoundedRectangle(cornerRadius: 14))
            .frame(minHeight: 44).contentShape(Rectangle())
        }.accessibilityIdentifier("alerts.delivery")
            .accessibilityHint("Manage automatic checks, delivery tests and quiet hours")
            .disabled(store.snapshot?.access.preview != nil)
            .sheet(isPresented: $delivery) { AlertPreferences() }
    }

    private var savedRules: some View {
        DisclosureGroup("Saved rules · \(rules.count)") {
            LazyVStack(alignment: .leading, spacing: 0) {
                ForEach(rules.indices, id: \.self) { i in
                    ruleRow(rules[i])
                }
            }
        }
    }

    private func ruleRow(_ row: Datum) -> some View {
        let fields = row["body"]
        let symbol = fields["symbol"].text
        let rule = fields["type"].text
        let title = labels[rule] ?? human(rule)
        let threshold = fields["threshold"]
        // Datum.text rounds at four decimals. A saved low-priced threshold
        // must not appear as zero, or as a different trigger.
        let raw = (threshold.raw as? NSNumber)?.stringValue ?? threshold.text
        let amount = noAmount.contains(rule) || threshold.missing ? "" : " · " + raw
        return HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 3) {
                Text(verbatim: symbol).font(.subheadline.weight(.medium))
                Text(verbatim: title + amount).font(.footnote.monospacedDigit())
                    .foregroundStyle(Paint.muted).fixedSize(horizontal: false, vertical: true)
                if fields["enabled"].raw as? Bool != true { Caption("Paused") }
            }.frame(maxWidth: .infinity, alignment: .leading)
            Button(role: .destructive) { removal = row["key"].text } label: {
                Label("Delete", systemImage: "trash").labelStyle(.iconOnly)
                    .frame(width: 44, height: 44).contentShape(Rectangle())
            }.accessibilityHint(Text("Remove the alert for " + symbol))
        }.padding(.vertical, 5)
    }

    private func run(_ op: String = "", _ key: String = "") async {
        guard !working else { return }
        working = true
        defer { working = false }
        problem = nil
        do {
            if op == "add" || op == "delete" || op == "check" { check = nil }
            if op == "add" {
                guard canCreate else { return }
                let values: [String:Any] = ["symbol":ticker, "type":category, "threshold":threshold ?? 0, "enabled":true, "name":labels[category] ?? category]
                try await store.save("documents", values: ["kind":"alert","key":UUID().uuidString,"body":values])
                editing = false; level = category.hasPrefix("day-") ? "10" : ""; symbol = ""
            } else if op == "delete" {
                try await store.save("documents", values: ["kind":"alert","key":key,"op":"delete"])
            } else if op == "read" { _ = try await store.post("alerts", ["op":op,"id":key]) }
            else if op == "check" { check = try await store.post("alerts", ["op":op,"zone":TimeZone.autoupdatingCurrent.identifier]) }
            if op != "read" && op != "check" {
                let docs: Datum = try await store.request("documents", ["kind":"alert"])
                try Task.checkCancellation()
                let saved = docs["documents"].list
                rules = saved
                activeCount = saved.reduce(0) { $0 + ($1["body"]["enabled"].raw as? Bool == true ? 1 : 0) }
            }
            if op != "add" && op != "delete" {
                let list: Datum = try await store.request("alerts")
                try Task.checkCancellation()
                let recent = list["events"].list
                events = recent
                unreadEvents = recent.filter { $0["read_at"].missing }
            }
        } catch { if !Task.isCancelled { problem = failureText(error) } }
    }
}

// MARK: Delivery
// A rule belongs to the account. A push subscription belongs to this
// installation and can be removed independently from any signed-in device.
struct SmartPreferences: Codable, Equatable {
    var mode = "Off"
    var watch = true, news = true, filings = true, research = true
    var overnight = false, amounts = false
    var threshold = 5, weight = 20
    var favorites = ""
}
struct DeliverySettings: Codable, Equatable {
    var smart: SmartPreferences? = nil
    var automatic: Bool
    var email: Bool
    var digest: Bool
    var portfolioDrop: Double
    var quiet: Bool
    var start: String
    var end: String
    var zone: String
    var preview: Bool

    // A missing key means the service does not yet support this preference.
    // Synthesized Codable omits nil fields when saving to older services.
    var holdingMoves: Bool? = nil
    var portfolioBrief: Bool? = nil
    var dailyEmailOnly: Bool? = nil
    var dailyMovePush: Bool? = nil

    mutating func setMoves(_ enabled: Bool) {
        holdingMoves = enabled
        if !enabled { dailyMovePush = nil }
    }

    mutating func setBrief(_ enabled: Bool) {
        portfolioBrief = enabled
        if !enabled && dailyEmailOnly == true {
            email = false
            dailyEmailOnly = false
        }
    }

    var offersHoldingAlerts: Bool {
        holdingMoves != nil && portfolioBrief != nil
    }

    var usesHoldingAlerts: Bool {
        holdingMoves == true || portfolioBrief == true
    }

    mutating func setAutomatic(_ enabled: Bool) {
        automatic = enabled
        if !enabled {
            smart?.mode = "Off"
            if holdingMoves != nil { setMoves(false) }
            if portfolioBrief != nil { setBrief(false) }
        }
    }

    mutating func setEmail(_ enabled: Bool) {
        email = enabled
        if !enabled, portfolioBrief != nil { setBrief(false) }
    }

    func dropPercentage(_ input: String, hasAccess: Bool) -> Double? {
        // A hidden percentage must never prevent an opt-out. Keep the saved
        // threshold while monitoring is off, unless access has expired.
        guard hasAccess else { return 0 }
        guard automatic else { return portfolioDrop }
        let text = input.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { return 0 }
        guard let value = Double(text.replacingOccurrences(of: ",", with: ".")),
              value == 0 || (0.01...100).contains(value) else { return nil }
        return value
    }
}

struct DeliveryStatus: Decodable {
    struct Capabilities: Decodable {
        let automatic, email, ios: Bool
        let portfolio: Bool?
        var portfolioPreset: Bool? = nil
        var intelligent: Bool? = nil
    }
    struct Device: Decodable, Identifiable {
        let id: String
        let platform: String
    }
    let capabilities: Capabilities
    var settings: DeliverySettings
    let devices: [Device]
    var zoneSaved: Bool? = nil
    var lastScan: String? = nil
    var recentTests: [Receipt]? = nil

    struct Receipt: Decodable, Equatable {
        let channel: String
        let deviceId: String?
        let status: String
        let created: String
        var message: String {
            switch status {
            case "accepted": return channel == "ios" ? "Accepted by Apple" : "Accepted by email provider"
            case "queued": return "Waiting for the next check"
            case "failed": return "Unsuccessful · Check access and retry"
            default: return "Status unavailable"
            }
        }
    }

    // A first-time subscriber starts in the device zone. Saved schedules
    // remain stable across travel. Older servers may not send the flag.
    func initialZone(_ zone: TimeZone) -> Self {
        var status = self
        if zoneSaved == false {
            let id = zone.identifier
            if id == "GMT" {
                status.settings.zone = "UTC"
            } else if id.hasPrefix("GMT+") || id.hasPrefix("GMT-") {
                let offset = zone.secondsFromGMT() / 60
                status.settings.zone = String(format: "%@%02d:%02d", offset < 0 ? "-" : "+", abs(offset) / 60, abs(offset) % 60)
            } else {
                status.settings.zone = id
            }
        }
        return status
    }

    func receipt(_ channel: String, installation: String) -> Receipt? {
        guard channel == "ios" || channel == "email" else { return nil }
        return recentTests?.first {
            $0.channel == channel && (channel == "ios"
                ? $0.deviceId?.lowercased() == installation.lowercased()
                : $0.deviceId == nil)
        }
    }

    static func safeTest(scope: String?, title: String, body: String, subtitle: String) -> Bool {
        scope == "alerts" && title == "Test notification" &&
            body == "AURYN notifications are working." && subtitle.isEmpty
    }

    // Legacy responses omit this capability. The account's feature gate
    // remains authoritative in that case.
    func allowsPortfolio(hasAccess: Bool) -> Bool {
        hasAccess && capabilities.portfolio != false
    }

    // Never broaden an existing subscription or assume that an older server
    // can restrict email to the daily letter. Installation alone does nothing.
    func portfolioPreset(hasAccess: Bool) -> DeliverySettings? {
        guard (settings.smart?.mode ?? "Off") == "Off", allowsPortfolio(hasAccess: hasAccess), capabilities.portfolioPreset == true,
              capabilities.portfolio == true, capabilities.automatic,
              settings.offersHoldingAlerts, settings.holdingMoves == false,
              !settings.email || capabilities.email else { return nil }
        var preset = settings
        preset.setAutomatic(true)
        preset.setMoves(true)
        preset.dailyMovePush = true
        if capabilities.email {
            preset.setEmail(true)
            preset.setBrief(true)
            if !settings.email { preset.dailyEmailOnly = true }
        }
        return preset
    }

    func confirms(_ expected: DeliverySettings) -> Bool {
        settings.automatic && settings.holdingMoves == true &&
            settings.dailyMovePush == expected.dailyMovePush &&
            settings.email == expected.email &&
            settings.portfolioBrief == expected.portfolioBrief &&
            (settings.dailyEmailOnly == true) == (expected.dailyEmailOnly == true)
    }

    func contains(_ installation: String) -> Bool {
        devices.contains { $0.platform == "ios" && $0.id.lowercased() == installation }
    }

    func portfolioIssue(for draft: DeliverySettings, hasAccess: Bool) -> String? {
        guard settings.offersHoldingAlerts, draft.usesHoldingAlerts else { return nil }
        guard allowsPortfolio(hasAccess: hasAccess) else {
            return "Portfolio access has changed. Turn off the stock alerts below to save."
        }
        guard capabilities.automatic, draft.automatic else {
            return "Turn on automatic checks or switch off the stock alerts below to save."
        }
        if draft.portfolioBrief == true && (!capabilities.email || !draft.email) {
            return "Enable verified email delivery or turn off the closing email to save."
        }
        return nil
    }
}

@MainActor
final class AlertDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken data: Data) {
        DeviceAlerts.shared.received(data.map { String(format: "%02x", $0) }.joined())
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        DeviceAlerts.shared.received(nil)
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter,
                                            willPresent notification: UNNotification,
                                            withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        // Only the fixed, nonfinancial test may appear over a locked workspace.
        let content = notification.request.content
        let safe = DeliveryStatus.safeTest(scope: content.userInfo["auryn"] as? String,
                                           title: content.title, body: content.body, subtitle: content.subtitle)
        completionHandler(safe ? [.banner, .list, .sound] : [])
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                            withCompletionHandler completionHandler: @escaping () -> Void) {
        guard response.actionIdentifier == UNNotificationDefaultActionIdentifier,
              response.notification.request.content.userInfo["auryn"] as? String == "alerts" else {
            completionHandler()
            return
        }
        Task { @MainActor in
            DeviceAlerts.shared.openInbox = true
            completionHandler()
        }
    }
}

@MainActor
final class DeviceAlerts: ObservableObject {
    static let shared = DeviceAlerts()
    @Published var openInbox = false
    @Published private(set) var syncing = false
    private let installationKey = "auryn.push.installation"
    private let ownerKey = "auryn.push.optInAccount"
    private let defaults = UserDefaults.standard
    private var waiting: CheckedContinuation<String, Error>?
    private var operation = UUID()
    private weak var activeStore: Store?
    private var refreshedOwner: String?

    var environment: String? {
        #if targetEnvironment(simulator)
        return nil
        #else
        guard Configuration.ready, !Configuration.identity.isStaging || Configuration.identity.isLiveStaging else { return nil }
        guard let value = Bundle.main.object(forInfoDictionaryKey: "AurynPushEnvironment") as? String,
              value == "production" || value == "sandbox" else { return nil }
        return value
        #endif
    }

    var id: String {
        if let value = defaults.string(forKey: installationKey), UUID(uuidString: value) != nil { return value }
        let value = UUID().uuidString.lowercased()
        defaults.set(value, forKey: installationKey)
        return value
    }

    enum RegistrationIssue: Error { case permission, unavailable, failed }

    func received(_ token: String?) {
        if let waiting {
            self.waiting = nil
            if let token, !token.isEmpty { waiting.resume(returning: token) }
            else { waiting.resume(throwing: RegistrationIssue.failed) }
        } else if let token, !token.isEmpty, let store = activeStore {
            // A later APNs token rotation can arrive without a fresh request.
            Task { await resume(store, replacement: token) }
        }
    }

    private func requestToken() async throws -> String {
        let expected = operation
        return try await withCheckedThrowingContinuation { continuation in
            waiting = continuation
            UIApplication.shared.registerForRemoteNotifications()
            Task {
                try? await Task.sleep(for: .seconds(12))
                if operation == expected, waiting != nil { received(nil) }
            }
        }
    }

    private func register(_ store: Store, owner: String, token: String, expected: UUID) async throws -> DeliveryStatus {
        guard expected == operation, store.notificationOwner == owner, let environment else { throw CancellationError() }
        let registration = Configuration.identity.isLiveStaging ? "register-staging-ios" : "register"
        let status = try await store.delivery(["op":registration,"id":id,"platform":"ios",
                                               "environment":environment,"token":token])
        guard expected == operation, store.notificationOwner == owner else { throw CancellationError() }
        guard status.contains(id) else { throw RegistrationIssue.failed }
        defaults.set(owner, forKey: ownerKey)
        activeStore = store
        refreshedOwner = owner
        return status
    }

    // Only the explicit action in Delivery may show Apple's permission prompt.
    func enable(_ store: Store) async throws -> DeliveryStatus {
        guard !syncing, let owner = store.notificationOwner, environment != nil else { throw RegistrationIssue.unavailable }
        syncing = true
        operation = UUID()
        let expected = operation
        defer { syncing = false }
        let allowed = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
        guard allowed else { throw RegistrationIssue.permission }
        guard operation == expected, owner == store.notificationOwner else { throw CancellationError() }
        let token = try await requestToken()
        do { return try await register(store, owner: owner, token: token, expected: expected) }
        catch {
            if operation == expected && defaults.string(forKey: ownerKey) == nil {
                UIApplication.shared.unregisterForRemoteNotifications()
            }
            throw error
        }
    }

    // Only renew a previously accepted subscription. A server-side removal
    // from another device wins over the locally remembered preference.
    func resume(_ store: Store, replacement: String? = nil) async {
        guard !syncing, let owner = store.notificationOwner,
              let saved = defaults.string(forKey: ownerKey) else { return }
        guard owner == saved else { forget(); return }
        guard environment != nil else { return }
        syncing = true
        operation = UUID()
        let expected = operation
        defer { syncing = false }
        do {
            let permission = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
            guard operation == expected, store.notificationOwner == owner else { return }
            guard permission == .authorized || permission == .provisional || permission == .ephemeral else {
                try await disable(store)
                return
            }
            guard replacement != nil || refreshedOwner != owner else { return }
            let status = try await store.delivery()
            guard operation == expected, store.notificationOwner == owner else { return }
            guard status.contains(id) else { forget(); return }
            guard status.capabilities.ios else { return }
            let token: String
            if let replacement { token = replacement }
            else { token = try await requestToken() }
            _ = try await register(store, owner: owner, token: token, expected: expected)
        } catch {
            // No automatic permission prompt or delivery retries in a tight loop.
            refreshedOwner = nil
        }
    }

    private func forget() {
        operation = UUID()
        if waiting != nil { received(nil) }
        activeStore = nil
        refreshedOwner = nil
        defaults.removeObject(forKey: ownerKey)
        UIApplication.shared.unregisterForRemoteNotifications()
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    }

    @discardableResult func disable(_ store: Store) async throws -> DeliveryStatus {
        forget()
        return try await store.delivery(["op":"remove","id":id])
    }

    func disconnect(account: String?) -> String? {
        openInbox = false
        let prior = defaults.string(forKey: ownerKey)
        let remove = prior != nil && prior == account
        if prior != nil || syncing { forget() }
        return remove ? id : nil
    }
}

extension Store {
    func delivery(_ fields: [String:Any]? = nil) async throws -> DeliveryStatus {
        let body = try fields.map { try JSONSerialization.data(withJSONObject: $0) }
        let value: DeliveryStatus = try await request("notifications", body: body)
        return value.initialZone(.autoupdatingCurrent)
    }
}

struct AlertPreferences: View {
    @Environment(\.dynamicTypeSize) private var type
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var phase
    @ObservedObject private var push = DeviceAlerts.shared
    @State private var snapshot: DeliveryStatus?
    @State private var draft = DeliverySettings(automatic: false, email: false, digest: false, portfolioDrop: 0,
                                                 quiet: false, start: "22:00", end: "07:00",
                                                 zone: TimeZone.current.identifier, preview: false)
    @State private var dropText = ""
    @State private var pending = false
    @State private var notice = ""
    @State private var issue = ""
    @State private var permissionDenied = false
    @State private var removing: DeliveryStatus.Device?
    @State private var discard = false
    @State private var requested: String?
    @State private var testRefresh = UUID()
    @State private var awaitingTests: Set<String> = []


    private var blocked: Bool { pending || push.syncing }
    private var drop: Double? {
        draft.dropPercentage(dropText, hasAccess: portfolioAccess)
    }
    private var edited: DeliverySettings {
        var value = draft
        value.portfolioDrop = drop ?? 0
        return value
    }
    private var changed: Bool {
        guard let snapshot else { return false }
        return draft != snapshot.settings || (portfolioAccess && drop != draft.portfolioDrop)
    }
    private var portfolioAccess: Bool {
        guard let active = store.snapshot, let snapshot else { return false }
        let entitled = active.marketEnabled && active.access.preview == nil && active.access.features.portfolio
        return snapshot.allowsPortfolio(hasAccess: entitled)
    }
    private var portfolioIssue: String? {
        snapshot?.portfolioIssue(for: draft, hasAccess: portfolioAccess)
    }
    private var invalid: Bool {
        drop == nil || (draft.quiet && draft.start == draft.end) || portfolioIssue != nil
    }

    var body: some View {
        NavigationStack {
            Group {
                if let snapshot {
                    Form {
                        if snapshot.capabilities.intelligent != true, !changed, let option = snapshot.portfolioPreset(hasAccess: portfolioAccess) {
                            portfolioStart(snapshot, option: option).listRowBackground(Paint.paper)
                        }
                        if snapshot.capabilities.intelligent == true || smartEnabled {
                            smartControls(snapshot).listRowBackground(Paint.paper)
                        }
                        monitoring(snapshot).listRowBackground(Paint.paper)
                        channels(snapshot).listRowBackground(Paint.paper)
                        if (!smartEnabled || snapshot.capabilities.intelligent != true) && snapshot.settings.offersHoldingAlerts && (portfolioAccess || snapshot.settings.usesHoldingAlerts) {
                            holdingAlerts(snapshot).listRowBackground(Paint.paper)
                        }
                        if draft.automatic { summaries.listRowBackground(Paint.paper) }
                        quietHours.listRowBackground(Paint.paper)
                        devices(snapshot).listRowBackground(Paint.paper)
                    }
                    .scrollContentBackground(.hidden)
                    .listSectionSpacing(16)
                    .scrollDismissesKeyboard(.interactively)
                    .background(Paint.canvas)
                    .disabled(blocked)
                } else if pending {
                    WaitingLine("Checking delivery")
                } else if !issue.isEmpty {
                    RetryLine(message: issue) { Task { await fetch() } }.padding()
                }
            }
            .navigationTitle("Alert delivery")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(changed ? "Cancel" : "Done") {
                        if changed { discard = true } else { dismiss() }
                    }.disabled(pending)
                }
                ToolbarItem(placement: .confirmationAction) {
                    if changed {
                        Button("Save") { Task { await save() } }.disabled(blocked || invalid)
                            .accessibilityIdentifier("alerts.saveDelivery")
                    }
                }
            }
            .safeAreaInset(edge: .bottom) { status }
            .confirmationDialog("Discard unsaved changes?", isPresented: $discard) {
                Button("Discard", role: .destructive) { dismiss() }
            }
            .confirmationDialog("Stop notifications on this device?", isPresented: Binding(
                get: { removing != nil }, set: { if !$0 { removing = nil } }), presenting: removing) { item in
                Button("Disconnect", role: .destructive) { Task { await remove(item) } }
            }
            .confirmationDialog("Queue a test alert?", isPresented: Binding(
                get: { requested != nil }, set: { if !$0 { requested = nil } }), presenting: requested) { channel in
                Button(channel == "email" ? "Send test email" : "Send test push") { Task { await test(channel) } }
            } message: { _ in
                Text("No price change needed. You can send up to three tests per hour across all devices and email.")
            }
        }
        .interactiveDismissDisabled(pending || changed)
        .task { await fetch() }
        .task(id: testRefresh) { await followTests() }
        .onChange(of: phase) { _, next in
            if next == .active {
                Task { await checkPermission() }
                if !awaitingTests.isEmpty { testRefresh = UUID() }
            }
        }
    }

    @ViewBuilder private var status: some View {
        if snapshot != nil {
            if pending {
                WaitingLine("Updating delivery", immediate: true).background(Paint.canvas)
            } else if !issue.isEmpty || !notice.isEmpty {
                Text(verbatim: issue.isEmpty ? notice : issue)
                    .font(.footnote.weight(.medium)).multilineTextAlignment(.center)
                    .foregroundStyle(issue.isEmpty ? Paint.green : Paint.ink)
                    .frame(maxWidth: .infinity).padding(12).background(Paint.canvas)
            }
        }
    }

    private func portfolioStart(_ state: DeliveryStatus, option: DeliverySettings) -> some View {
        let canPush = state.capabilities.ios && push.environment != nil && !permissionDenied
        let device = canPush ? "Allow push for the first move each day." : "Push is off on this device."
        return Section {
            VStack(alignment: .leading, spacing: 8) {
                Label("Portfolio updates", systemImage: "bell.badge")
                    .font(.headline.weight(.medium)).foregroundStyle(Paint.ink)
                Text("Get inbox alerts when a stock or crypto holding rises or falls 5% from its prior close. " + device)
                    .font(.subheadline).foregroundStyle(Paint.muted)
                if option.email {
                    Label(option.dailyEmailOnly == true
                          ? "One closing email with stock names and moves."
                          : "Your email setting includes individual moves and one closing brief.",
                          systemImage: "envelope")
                        .font(.footnote).foregroundStyle(Paint.green)
                }
                Button("Enable portfolio updates") {
                    Task { await subscribe(option, requestPush: canPush) }
                }
                .buttonStyle(SolidAction())
                .accessibilityIdentifier("alerts.portfolioPreset")
            }.padding(.vertical, 5)
        } footer: {
            Text("Updates as your holdings change. Other moves stay in your inbox.")
            if !state.settings.automatic {
                Text("Enables automatic checks for your saved rules.")
                if option.digest { Text("Resumes your morning briefing.") }
                if option.portfolioDrop > 0 { Text("Resumes your portfolio drop alert.") }
            }
            if option.preview { Text("Push previews stay on.") }
        }
    }

    private var smartEnabled: Bool { (draft.smart?.mode ?? "Off") != "Off" }
    private var signals: Binding<SmartPreferences> {
        Binding(get: { draft.smart ?? SmartPreferences() }, set: { draft.smart = $0 })
    }
    private func smartControls(_ state: DeliveryStatus) -> some View {
        Section {
            Picker("Monitoring", selection: Binding(get: { signals.wrappedValue.mode }, set: { mode in
                if mode != "Off" && !smartEnabled {
                    draft.setAutomatic(true)
                    draft.setMoves(false)
                    draft.quiet = true
                    draft.start = "22:00"
                    draft.end = "07:00"
                    draft.preview = false
                    dropText = "3"
                }
                signals.wrappedValue.mode = mode
            })) {
                Text("Off").tag("Off")
                if state.capabilities.intelligent == true || smartEnabled {
                    ForEach(["Essential", "Balanced", "Comprehensive"], id: \.self) { Text($0).tag($0) }
                }
            }
            if smartEnabled {
                TextField("Favorites, e.g. APP, VST, BTC/USD", text: signals.favorites)
                    .textInputAutocapitalization(.characters).autocorrectionDisabled().accessibilityLabel("Favorite symbols")
                Picker("First price push", selection: signals.threshold) {
                    ForEach([5,10,15,20], id: \.self) { Text("±\($0)%").tag($0) }
                }
                Picker("Stock weight", selection: signals.weight) {
                    ForEach([10,15,20,25,30,50,100], id: \.self) { Text($0 == 100 ? "Off" : "\($0)%").tag($0) }
                }
                Toggle("Include watchlist", isOn: signals.watch)
                Toggle("Material news", isOn: signals.news)
                Toggle("SEC filings", isOn: signals.filings)
                Toggle("Research and earnings", isOn: signals.research)
                Toggle("Overnight crypto outside quiet hours", isOn: signals.overnight)
                Toggle("Dollar impact in alerts and email", isOn: signals.amounts)
                Caption("Add up to 20 favorites. Moves start in the inbox at 3%. Higher levels alert once per direction. Six routine smart pushes per day. Scans rotate and may miss brief moves.")
            }
        } header: { Label("Intelligent alerts", systemImage: "waveform.path.ecg") } footer: { Text("Balanced follows your holdings, watchlist and favorites. Essential raises ordinary moves to 10%. Comprehensive adds analyst, technical and insider updates. Enabling replaces the first-move rule, sets a 3% portfolio drop, hides previews and sets quiet hours from 10 PM to 7 AM. Save to apply.") }
    }

    private func monitoring(_ state: DeliveryStatus) -> some View {
        Section {
            Toggle("Automatic checks", isOn: Binding(
                get: { draft.automatic }, set: { draft.setAutomatic($0) }))
                .accessibilityIdentifier("alerts.automatic")
                .disabled(!state.capabilities.automatic && !draft.automatic)
        } footer: {
            if !state.capabilities.automatic {
                Text("Automatic checks are unavailable for this account. You can check custom rules manually.")
            } else if !state.settings.offersHoldingAlerts && portfolioAccess {
                Text("This server supports custom rules only. Automatic portfolio updates need a server upgrade.")
            } else if draft.automatic {
                Text("The server checks for work every 5 minutes, even with AURYN closed. Delayed quotes and busy periods can slow alerts.")
                if state.settings.automatic, let date = parseStamp(state.lastScan) {
                    Text("Last scan started · " + date.formatted(date: .abbreviated, time: .shortened))
                }
            } else {
                Text("Enable to monitor saved rules while AURYN is closed.")
            }
        }
    }

    private func channels(_ state: DeliveryStatus) -> some View {
        Section {
            if state.contains(push.id) {
                if permissionDenied { systemSettings }
                else if state.capabilities.ios && push.environment != nil {
                    Label("Connected to this device", systemImage: "checkmark.circle")
                        .font(.subheadline).foregroundStyle(Paint.green)
                    Button("Test push on this device") { requested = "ios" }.disabled(changed)
                        .accessibilityIdentifier("alerts.testPush")
                    testStatus(state, channel: "ios")
                } else { Caption("Push is paused for this build or service.") }
                Button("Disconnect this device", role: .destructive) {
                    removing = state.devices.first { $0.id.lowercased() == push.id && $0.platform == "ios" }
                }.disabled(changed)
            } else if push.environment == nil {
                Label("Push requires a signed build with notifications enabled on a physical device.", systemImage: "bell.slash").font(.footnote).foregroundStyle(Paint.muted)
            } else if !state.capabilities.ios {
                Label(state.capabilities.automatic ? "Push service isn’t configured for this build. Check the server’s Apple push settings." : "Push requires an account with alert delivery access.", systemImage: "bell.slash")
                    .font(.footnote).foregroundStyle(Paint.muted)
            } else if permissionDenied {
                systemSettings
            } else {
                Button { Task { await connect() } } label: { Label("Enable on this device", systemImage: "bell") }
                    .disabled(changed).accessibilityIdentifier("alerts.connect")
            }
            if state.capabilities.intelligent == true {
                Toggle("Daily closing email", isOn: Binding(get: { draft.email && draft.portfolioBrief == true }, set: { enabled in
                    draft.setEmail(enabled); draft.setBrief(enabled); draft.dailyEmailOnly = enabled
                })).disabled((!draft.automatic || !state.capabilities.email || !portfolioAccess) && !draft.email)
                Caption("One summary around 4:30 PM Central on covered US trading days. No individual emails. Requires automatic checks and verified email.")
            } else {
            Toggle("Email my account", isOn: Binding(
                get: { draft.email }, set: { draft.setEmail($0) }))
                .accessibilityIdentifier("alerts.email")
                .disabled(!state.capabilities.email && !draft.email)
            if draft.email && draft.portfolioBrief == true && state.capabilities.intelligent != true && state.capabilities.portfolioPreset == true {
                Toggle("Only the closing email", isOn: Binding(
                    get: { draft.dailyEmailOnly == true }, set: { draft.dailyEmailOnly = $0 }))
                    .accessibilityIdentifier("alerts.dailyOnly")
            }
            }
            if !state.capabilities.email { Caption("Email is unavailable. Check that your account email is verified.") }
            else if state.settings.email && draft.email {
                Button("Test email") { requested = "email" }.disabled(changed)
                    .accessibilityIdentifier("alerts.testEmail")
                testStatus(state, channel: "email")
            } else if draft.email {
                Caption("Tap Save to make Test email available here.")
            }
            if !state.devices.isEmpty {
                Toggle("Show details in push alerts", isOn: $draft.preview)
                Caption("Details may appear on a locked screen on all connected devices.")
            }
        } header: { Text("Delivery") } footer: {
            if changed { Text("Save changes before connecting a device or sending a test.") }
            else if push.environment != nil && state.capabilities.ios && !state.contains(push.id) && !permissionDenied { Text("Enable push and allow notifications, then send a test to this device. Opening the inbox alone doesn’t enable push.") }
            else if draft.dailyEmailOnly == true { Text("Other alerts stay in your inbox and on connected devices.") }
            else if state.contains(push.id) { Text("Push stays on until you disconnect or sign out.") }
        }
    }

    private var systemSettings: some View {
        Button("Allow notifications in Settings") {
            if let url = URL(string: UIApplication.openNotificationSettingsURLString) { UIApplication.shared.open(url) }
        }
    }

    private func holdingAlerts(_ state: DeliveryStatus) -> some View {
        let automatic = portfolioAccess && state.capabilities.automatic && draft.automatic
        let emailReady = automatic && state.capabilities.email && draft.email
        let moves = Binding<Bool>(get: { draft.holdingMoves == true }, set: { draft.setMoves($0) })
        let brief = Binding<Bool>(get: { draft.portfolioBrief == true }, set: { draft.setBrief($0); if $0 { draft.dailyEmailOnly = true } })
        return Section {
            if let portfolioIssue {
                Label(portfolioIssue, systemImage: "exclamationmark.circle")
                    .font(.footnote).foregroundStyle(Paint.amber)
                    .fixedSize(horizontal: false, vertical: true)
            }
            // Existing consent can always be withdrawn, including after a
            // plan change or when a delivery channel becomes unavailable.
            if !smartEnabled { VStack(alignment: .leading, spacing: 4) {
                Toggle("Holding moves of ±5%", isOn: moves)
                    .accessibilityIdentifier("alerts.holdingMoves")
                    .disabled(!automatic && !moves.wrappedValue)
                Text(draft.dailyMovePush == true
                     ? "One push for the first move each day. Your inbox shows each stock and direction once per session."
                     : "From the previous close, once per stock in each direction per US session.")
                    .font(.footnote).foregroundStyle(Paint.muted)
            }.padding(.vertical, 3) }
            if state.capabilities.intelligent != true { VStack(alignment: .leading, spacing: 4) {
                Toggle("Closing email", isOn: brief)
                    .accessibilityIdentifier("alerts.portfolioBrief")
                    .disabled(!emailReady && !brief.wrappedValue)
                Text("Around 4:30 PM Central on covered US trading days. Includes symbols and returns. Combined returns require all prices.")
                    .font(.footnote).foregroundStyle(Paint.muted)
            }.padding(.vertical, 3) }
        } header: {
            Text("Portfolio stocks")
        } footer: {
            if portfolioIssue == nil && !emailReady {
                Text(automatic
                     ? "Verify your address and enable “Email my account” for the closing email."
                     : "Turn on automatic checks for both options. The closing email also needs verified email delivery.")
            }
        }
    }

    private var summaries: some View {
        Section {
            Toggle("Morning briefing", isOn: $draft.digest)
            if draft.digest { Caption("Around 8 AM · " + draft.zone.replacingOccurrences(of: "_", with: " ")) }
            if portfolioAccess {
                let layout = type > .xxLarge
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: 3))
                    : AnyLayout(HStackLayout(alignment: .center, spacing: 8))
                layout {
                    Text("Stock or crypto drop").frame(maxWidth: .infinity, alignment: .leading)
                    HStack(spacing: 4) {
                        TextField("Off", text: $dropText)
                            .multilineTextAlignment(.trailing).keyboardType(.decimalPad)
                            .monospacedDigit().frame(minWidth: 64, idealWidth: 76, maxWidth: 108, minHeight: 44)
                            .accessibilityLabel("Stock or crypto drop in percent")
                            .accessibilityIdentifier("alerts.drop")
                        if !dropText.isEmpty {
                            Text("%").foregroundStyle(Paint.muted).fixedSize().accessibilityHidden(true)
                        }
                    }.layoutPriority(1)
                }
                if drop == nil { Caption("Enter 0.01 to 100, or clear the field to turn it off.") }
            }
        } header: { Text(portfolioAccess ? "Portfolio and briefing" : "Briefing") } footer: {
            if portfolioAccess {
                Text("Stocks and crypto are checked separately. Each group needs fresh USD prices for all its holdings. Clear to turn off.")
            }
        }
    }

    private func clock(_ value: Binding<String>) -> Binding<Date> {
        let calendar = Calendar(identifier: .gregorian)
        return Binding(get: {
            let pieces = value.wrappedValue.split(separator: ":")
            let hour = Int(pieces.first ?? "0") ?? 0
            let minute = Int(pieces.last ?? "0") ?? 0
            return calendar.date(from: DateComponents(year: 2000, month: 1, day: 15, hour: hour, minute: minute)) ?? Date()
        }, set: { time in
            value.wrappedValue = String(format: "%02d:%02d", calendar.component(.hour, from: time),
                                        calendar.component(.minute, from: time))
        })
    }

    private var quietHours: some View {
        Section {
            Toggle("Quiet hours", isOn: $draft.quiet)
            if draft.quiet {
                DatePicker("Start", selection: clock($draft.start), displayedComponents: .hourAndMinute)
                DatePicker("End", selection: clock($draft.end), displayedComponents: .hourAndMinute)
                if draft.start == draft.end { Caption("Choose different start and end times.") }
            }
            LabeledContent("Time zone", value: draft.zone.replacingOccurrences(of: "_", with: " "))
            if draft.zone != TimeZone.current.identifier {
                Button("Use this device’s time zone") { draft.zone = TimeZone.current.identifier }
            }
        } footer: { Text("These times apply across your account.") }
    }

    @ViewBuilder private func devices(_ state: DeliveryStatus) -> some View {
        let others = state.devices.filter { $0.platform != "ios" || $0.id.lowercased() != push.id }
        if !others.isEmpty {
            Section("Other devices") {
                ForEach(others) { device in
                    HStack {
                        let name = device.platform == "ios" ? "Apple device" : "Web app"
                        Text(name + " · " + String(device.id.suffix(5)))
                        Spacer()
                        Button("Disconnect", role: .destructive) { removing = device }.disabled(changed)
                            .frame(minHeight: 44)
                    }
                }
            }
        }
    }

    private func checkPermission() async {
        permissionDenied = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus == .denied
    }

    private func set(_ value: DeliveryStatus) {
        snapshot = value
        draft = value.settings
        dropText = draft.portfolioDrop == 0 ? "" : number(draft.portfolioDrop, digits: 4)
    }

    private func perform(_ operation: () async throws -> Void) async {
        guard !pending else { return }
        pending = true
        issue = ""
        notice = ""
        defer { pending = false }
        do { try await operation() }
        catch DeviceAlerts.RegistrationIssue.permission { await checkPermission() }
        catch is DeviceAlerts.RegistrationIssue { issue = "Couldn’t register this device. Check notifications and try again." }
        catch is CancellationError { issue = "Reopen delivery after signing in." }
        catch {
            if let failure = error as? RequestFailure, [404, 503].contains(failure.code) {
                issue = "Delivery is unavailable. You can still review your alerts."
            } else { issue = failureText(error) }
        }
    }
    private func fetch() async {
        await perform {
            let state = try await store.delivery()
            set(state)
            await checkPermission()
            for channel in ["ios", "email"] where state.receipt(channel, installation: push.id)?.status == "queued" {
                awaitingTests.insert(channel)
            }
            if !awaitingTests.isEmpty { testRefresh = UUID() }
        }
    }
    private func subscribe(_ option: DeliverySettings, requestPush: Bool) async {
        guard !changed, !blocked, let owner = store.notificationOwner,
              let old = snapshot, old.portfolioPreset(hasAccess: portfolioAccess) == option else { return }
        await perform {
            var connected = requestPush && old.contains(push.id) && !permissionDenied
            if requestPush && !connected {
                do {
                    let result = try await push.enable(store)
                    guard store.notificationOwner == owner else { throw CancellationError() }
                    set(result)
                    connected = result.contains(push.id)
                } catch DeviceAlerts.RegistrationIssue.permission {
                    await checkPermission()
                } catch is CancellationError {
                    throw CancellationError()
                } catch {
                    connected = false
                }
            }
            guard store.notificationOwner == owner, !Task.isCancelled else { throw CancellationError() }
            let current = try await store.delivery()
            guard store.notificationOwner == owner else { throw CancellationError() }
            guard current.portfolioPreset(hasAccess: portfolioAccess) == option else {
                set(current)
                issue = "Delivery changed. Review your current settings."
                return
            }
            let encoded = try JSONEncoder().encode(option)
            let result = try await store.delivery(["op":"settings","settings":try JSONSerialization.jsonObject(with: encoded)])
            guard store.notificationOwner == owner else { throw CancellationError() }
            set(result)
            guard result.confirms(option) else {
                issue = "Some delivery options were unavailable. Review the saved settings."
                return
            }
            let active = requestPush && result.capabilities.ios && push.environment != nil && connected && result.contains(push.id)
            let channel = active ? "Push and inbox on." : "Inbox on. Push is off on this device."
            notice = channel + (result.settings.portfolioBrief == true ? " Closing email on." : "")
        }
    }

    private func save() async {
        guard changed, !blocked, !invalid else { return }
        await perform {
            let body = try JSONEncoder().encode(edited)
            let state = try await store.delivery(["op":"settings","settings":try JSONSerialization.jsonObject(with: body)])
            set(state)
            notice = "Delivery settings saved"
        }
    }
    private func connect() async {
        await perform {
            set(try await push.enable(store))
            notice = "Push enabled on this device"
        }
    }
    private func remove(_ device: DeliveryStatus.Device) async {
        await perform {
            if device.platform == "ios" && device.id.lowercased() == push.id {
                set(try await push.disable(store))
            } else {
                set(try await store.delivery(["op":"remove","id":device.id]))
            }
            notice = "Device disconnected"
        }
    }
    @ViewBuilder private func testStatus(_ state: DeliveryStatus, channel: String) -> some View {
        if let receipt = state.receipt(channel, installation: push.id), let date = parseStamp(receipt.created) {
            VStack(alignment: .leading, spacing: 3) {
                Text("Last test · " + date.formatted(date: .abbreviated, time: .shortened))
                    .foregroundStyle(Paint.muted)
                Text(receipt.message).foregroundStyle(Paint.ink)
            }.font(.footnote).accessibilityElement(children: .combine)
        } else if awaitingTests.contains(channel) {
            Caption("Test queued · Waiting for the next check")
        }
    }

    // Refresh only receipts, never overwrite a draft or a newer subscription.
    private func followTests() async {
        guard let owner = store.notificationOwner else { return }
        for step in 0..<12 {
            guard !awaitingTests.isEmpty, !Task.isCancelled, phase == .active,
                  store.notificationOwner == owner else { return }
            if step > 0 {
                do { try await Task.sleep(for: .seconds(30)) } catch { return }
            }
            guard !Task.isCancelled, phase == .active, owner == store.notificationOwner else { return }
            if blocked { continue }
            guard let latest = try? await store.delivery() else { continue }
            guard !Task.isCancelled, owner == store.notificationOwner else { return }
            if blocked { continue }
            guard let receipts = latest.recentTests else { return }
            snapshot?.lastScan = latest.lastScan
            snapshot?.recentTests = receipts
            awaitingTests = awaitingTests.filter { channel in
                guard let receipt = latest.receipt(channel, installation: push.id) else { return true }
                return receipt.status == "queued"
            }
            if awaitingTests.isEmpty { return }
        }
    }

    private struct TestQueued: Decodable { let queued: Bool }
    private func test(_ channel: String) async {
        await perform {
            var payload = ["op":"test", "channel":channel]
            if channel == "ios" { payload["id"] = push.id }
            let result: TestQueued = try await store.request("notifications", body: JSONSerialization.data(withJSONObject: payload))
            guard result.queued else { throw RequestFailure(code: 503) }
            if snapshot?.recentTests != nil {
                snapshot?.recentTests?.removeAll { $0.channel == channel }
                awaitingTests.insert(channel)
                testRefresh = UUID()
            } else {
                notice = "Test queued. Check this device or your inbox after the next 5-minute cycle."
            }
        }
    }
}

private struct VersionHistory: View {
    @EnvironmentObject private var store: Store
    let symbol:String
    @State private var opened=false
    @State private var versions:[Datum]=[]
    @State private var message=""
    var body:some View {
        DisclosureGroup("Decision journal",isExpanded:$opened) {
            Caption("Up to 20 previous versions. Editing the current note preserves its previous version.")
            if !message.isEmpty { Caption(message) }
            ForEach(versions.indices,id: \.self) { i in
                let version=versions[i]
                let body=version["body"]
                DisclosureGroup(stampText(version["saved_at"].string) + " · " + body["status"].text) {
                    ForEach(["thesis","counterargument","milestone","condition"],id: \.self) { field in
                        if let value=body[field].string,!value.isEmpty {
                            Text(field.capitalized).font(.caption.bold())
                            Text(verbatim:value).textSelection(.enabled)
                        }
                    }
                }
            }
        }.task(id:opened) {
            versions=[]
            guard opened else {return}
            message="Loading journal…"
            do {
                let result:Datum = try await store.request("note-history",["key":symbol])
                try Task.checkCancellation()
                versions=result["versions"].list
                message=versions.isEmpty ? "No previous versions." : ""
            } catch { if !Task.isCancelled {message="History unavailable. Close and reopen to retry."} }
        }
    }
}
