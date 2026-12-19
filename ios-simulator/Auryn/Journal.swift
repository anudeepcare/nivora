import SwiftUI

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
            else if message.isEmpty { ProgressView("Loading notes") }
            else { RetryLine(message: message) { retry += 1 } }
        }.task(id: retry) {
            guard !ready else { return }
            message = ""
            do {
                let result: Datum = try await store.request("documents", ["kind":"note"])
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
                    Text(human(selected.wrappedValue)).font(.subheadline.bold()).foregroundStyle(.primary)
                    Spacer(minLength: 3)
                    Image(systemName: "chevron.down").font(.caption.bold()).foregroundStyle(Paint.violet)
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
                Label(symbol + " thesis", systemImage: "note.text").font(.headline)
                Spacer()
                Text("\(done) of 4").font(.caption.bold())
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
        Button(working ? "Saving…" : "Save research note") { Task { await save() } }.buttonStyle(SolidAction())
            .disabled(working || store.writing)
        if !message.isEmpty { Caption(message) }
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

struct AlertDesk: View {
    @EnvironmentObject private var store: Store
    @State private var symbol = ""
    @State private var category = "price-above"
    @State private var level = ""
    @State private var rules = [Datum]()
    @State private var events = [Datum]()
    @State private var editing = false
    @State private var working = false
    @State private var problem: String?
    @State private var removal: String?
    @State private var check: Datum?
    private let labels = ["price-above":"Price above ($)", "price-below":"Price below ($)", "monthly-zone":"Monthly Pace (0–4)",
                          "earnings-soon":"Days before earnings (1–30)", "new-filing":"New filing", "interest-below":"Interest coverage below (×)",
                          "sbc-above":"Stock pay / revenue above (%)", "current-below":"Current ratio below (×)", "margin-below":"Operating margin below (%)"]
    private var threshold: Double? { category == "new-filing" ? 0 : Double(level) }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Readout(name: "Unread", value: String(events.filter { $0["read_at"].missing }.count), color: Paint.violet)
                Readout(name: "Active rules", value: String(rules.filter { $0["body"]["enabled"].raw as? Bool == true }.count))
                if working { ProgressView() }
                Button("Check now") { Task { await run("check") } }.buttonStyle(.bordered)
            }
            if let check { Branch(title: "Last check", value: check) }
            if let problem { RetryLine(message: problem) { Task { await run() } } }
            DisclosureGroup("New alert", isExpanded: $editing) {
                VStack(alignment: .leading, spacing: 10) {
                    TextField("Symbol", text: $symbol).textInputAutocapitalization(.characters).autocorrectionDisabled().textFieldStyle(.roundedBorder)
                    Picker("Condition", selection: $category) {
                        ForEach(labels.keys.sorted(), id: \.self) { Text(labels[$0] ?? $0).tag($0) }
                    }.onChange(of: category) { _,_ in level = "" }
                    if category != "new-filing" {
                        TextField("Threshold", text: $level).keyboardType(.numbersAndPunctuation).textFieldStyle(.roundedBorder)
                    }
                    Button("Create alert") { Task { await run("add") } }.buttonStyle(SolidAction())
                        .disabled(!validTicker(symbol.uppercased()) || threshold?.isFinite != true)
                }.padding(.vertical, 10)
            }
            if !rules.isEmpty { savedRules }
            Divider()
            SectionTitle("Activity")
            if events.isEmpty && !working { Caption("Recent alert events appear here.") }
            ForEach(events.indices, id: \.self) { i in
                let record = events[i]
                HStack {
                    Text(record["title"].text).font(.headline)
                    Spacer()
                    if record["read_at"].missing {
                        Button("Mark read") { Task { await run("read", record["id"].text) } }.font(.subheadline)
                    }
                }
                Text(record["detail"].text).font(.subheadline)
                Caption(stampText(record["created_at"].string))
                Divider()
            }
        }.disabled(working).task { await run() }
        .confirmationDialog("Remove this alert?", isPresented: Binding(get: { removal != nil }, set: { if !$0 { removal = nil } }), presenting: removal) { id in
            Button("Remove alert", role: .destructive) { Task { await run("delete", id) } }
        }
    }
    private var savedRules: some View {
        DisclosureGroup("Saved rules · \(rules.count)") {
            ForEach(rules.indices, id: \.self) { i in
                let row = rules[i]
                let b = row["body"]
                HStack {
                    VStack(alignment: .leading) {
                        Text(b["symbol"].text).bold()
                        Text((labels[b["type"].text] ?? b["type"].text) + (b["type"].text == "new-filing" ? "" : " " + b["threshold"].text)).font(.subheadline)
                        if b["enabled"].raw as? Bool != true { Caption("Paused") }
                    }
                    Spacer()
                    Button("Delete", systemImage: "trash", role: .destructive) { removal = row["key"].text }
                        .labelStyle(.iconOnly).frame(width: 44, height: 44)
                }.padding(.vertical, 7)
            }
        }
    }
    private func run(_ op: String = "", _ key: String = "") async {
        guard !working else { return }
        working = true
        defer { working = false }
        problem = nil
        do {
            if op == "add", let limit = threshold, limit.isFinite {
                let values: [String:Any] = ["symbol":symbol.uppercased(), "type":category, "threshold":limit, "enabled":true, "name":labels[category] ?? category]
                try await store.save("documents", values: ["kind":"alert","key":UUID().uuidString,"body":values])
                editing = false; level = ""; symbol = ""
            } else if op == "delete" {
                try await store.save("documents", values: ["kind":"alert","key":key,"op":"delete"])
            } else if op == "read" { _ = try await store.post("alerts", ["op":op,"id":key]) }
            else if op == "check" { check = try await store.post("alerts", ["op":op]) }
            let docs: Datum = try await store.request("documents", ["kind":"alert"])
            rules = docs["documents"].list
            let list: Datum = try await store.request("alerts")
            events = list["events"].list
        } catch { problem = failureText(error) }
    }
}
