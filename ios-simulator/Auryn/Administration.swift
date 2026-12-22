import SwiftUI
import PhotosUI

struct PlanPreview: View {
    @EnvironmentObject private var store: Store
    let current: String
    @State private var problem: String?
    var body: some View {
        VStack(alignment:.leading,spacing:8) {
            if current != "owner" { Text("Preview access").font(.subheadline.weight(.medium)) }
            Picker("Preview access",selection:Binding(get:{ current },set:{ value in
                Task {
                    do { try await store.switchPlan(value) }
                    catch { problem = "Couldn’t verify this plan. Check that access rules are enabled." }
                }
            })) {
                Text("Owner").tag("owner")
                Text("Free").tag("free")
                Text("Pro").tag("pro")
            }.aurynChoice(minimum: 233).disabled(store.busy || store.writing)
            Caption(problem ?? "Preview your own workspace under a member plan. Switching returns to Today. Research limits still apply.")
        }.padding(.vertical,8)
    }
}

struct FeatureAccess: View {
    @EnvironmentObject private var store: Store
    private struct Policy: Codable, Equatable {
        var mode: String
        var freeResearch, proResearch, freeWatchlist, proWatchlist, proAi: Int
        var rules: [String:String]
    }
    private struct Response: Decodable { let config: Policy; let enabled: Bool; let usage: Int }
    @Environment(\.dynamicTypeSize) private var type
    private let fields = ["overview","business","financials","value","technicals","analysts","news","advanced","options","portfolio","home","ai","longHistory"]
    private let labels = ["Decision Atlas","Business analysis","Statements","Value scenarios","Technicals & Pace","Analyst coverage","Company news","Advanced workbench","Options","Portfolio insights","Personalized Today","AI analysis","Long chart history"]
    @State private var loaded: Response?
    @State private var draft = Policy(mode:"beta",freeResearch:100,proResearch:-1,freeWatchlist:5,proWatchlist:50,proAi:10,rules:[:])
    @State private var working = false
    @State private var confirm = false
    @State private var notice: String?
    @State private var stale = false
    private var preview: Bool { store.snapshot?.access.preview != nil }
    var body: some View {
        VStack(alignment:.leading,spacing:12) {
            if let loaded {
                AuroraPanel(tint:Paint.green) {
                    Kicker(title:loaded.enabled ? "Access rules active" : "Access rules inactive",color:Paint.green)
                    ResearchColumns {
                        StudyTile(title:"Monthly research · Free",value:String(draft.freeResearch),ink:Paint.violet)
                        StudyTile(title:"Monthly research · Pro",value:draft.proResearch < 0 ? "Unlimited" : String(draft.proResearch),ink:Paint.green)
                    }
                    Caption("\(loaded.usage) usage records this month")
                }
                if preview { Caption("Return to Owner in Account to edit access rules.") }
                Surface {
                    Text("Account limits").font(.headline.weight(.medium))
                    Stepper("Free watchlist · \(draft.freeWatchlist)", value:$draft.freeWatchlist,in:0...1000)
                    Stepper("Pro watchlist · \(draft.proWatchlist)", value:$draft.proWatchlist,in:0...1000)
                    Stepper("Monthly Pro AI · \(draft.proAi)", value:$draft.proAi,in:0...1000)
                }.font(.subheadline).disabled(preview)
                Surface(gap:3) {
                    Text("Who can use each feature").font(.headline.weight(.medium)).padding(.bottom,8)
                    ForEach(fields.indices,id:\.self) { i in
                        if i > 0 { Divider() }
                        rule(i)
                    }
                }.disabled(preview)
                Button("Save access rules") { confirm = true }.buttonStyle(SolidAction())
                    .disabled(preview || stale || draft == loaded.config || store.writing)
            }
            if working { WaitingLine("Updating access") }
            if let notice { Text(notice).font(.callout).accessibilityAddTraits(.isStaticText) }
            Button("Reload saved settings",systemImage:"arrow.clockwise") { Task { await load() } }.frame(minHeight:44)
        }.disabled(working).task { if loaded == nil { await load() } }
            .confirmationDialog("Update access for all members?",isPresented:$confirm,titleVisibility:.visible) {
                Button("Apply changes") { Task { await apply() } }
                Button("Cancel",role:.cancel) {}
            } message: { Text("Changes affect the website and app. Members can lose access to tools you turn off.") }
    }
    private func rule(_ i:Int) -> some View {
        let key = fields[i]
        let layout = type > .large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 0))
                                   : AnyLayout(HStackLayout(spacing: 8))
        return layout {
            Text(labels[i]).fixedSize(horizontal: false, vertical: true).accessibilityHidden(true)
            if type <= .large { Spacer(minLength: 0) }
            Picker(labels[i],selection:Binding(get:{ draft.rules[key] ?? "pro" },set:{ draft.rules[key] = $0 })) {
                Text("Everyone").tag("free")
                Text("Pro").tag("pro")
                Text("Complimentary").tag("beta")
                Text("Off").tag("off")
            }.labelsHidden().pickerStyle(.menu).frame(minHeight: 44).layoutPriority(1)
        }.font(.subheadline).frame(minHeight:44)
    }
    private func load() async {
        guard !working else { return }
        working = true
        defer { working = false }
        do {
            let data:Response = try await store.request("owner/access")
            loaded = data
            draft = data.config
            stale = false
            notice = nil
        } catch { notice = failureText(error) }
    }
    private func apply() async {
        guard !working,!preview,let original = loaded,store.snapshot?.access.owner == true else { return }
        working = true
        defer { working = false }
        do {
            let check:Response = try await store.request("owner/access")
            guard check.config == original.config else {
                stale = true
                notice = "Another update was saved. Reload the rules before editing."
                return
            }
            let object = try JSONSerialization.jsonObject(with: JSONEncoder().encode(draft))
            try await store.save("owner/access",values:["action":"settings","config":object])
            let verified:Response = try await store.request("owner/access")
            guard verified.config == draft else { throw RequestFailure(code:409) }
            loaded = verified
            notice = "Saved and verified."
            await store.refresh(forcePrices:false)
        } catch { stale = true; notice = "Couldn’t confirm these changes. Reload to check the saved rules." }
    }
}

struct ValidationLog: View {
    @EnvironmentObject private var store: Store
    @State private var id = ""
    @State private var task = "company-research"
    @State private var when = Date()
    @State private var seconds = ""
    @State private var consent = false
    @State private var completed = false
    @State private var notes = ""
    @State private var receipt = ""
    @State private var revision = 0
    @State private var confirm = false
    private var allowed:Bool {
        consent && (1...14400).contains(Int(seconds) ?? 0) && notes.count <= 1500 &&
        id.range(of:#"^[A-Za-z0-9_-]{3,32}$"#,options:.regularExpression) != nil
    }
    var body: some View {
        VStack(alignment:.leading,spacing:12) {
            Surface {
                Text("Usability observation").font(.headline.weight(.medium))
                Caption("Use an anonymous code. Leave out names, contact details and investments.")
                TextField("Participant code",text:$id).textFieldStyle(.roundedBorder).autocorrectionDisabled()
                Picker("Task",selection:$task) {
                    ForEach(["company-research","explain-evidence","save-thesis","monthly-plan","find-methodology"],id:\.self) { Text(human($0)).tag($0) }
                }
                Text("Observed").font(.subheadline.weight(.medium)).accessibilityHidden(true)
                DatePicker("Observed",selection:$when,in:...Date()).labelsHidden()
                TextField("Duration in seconds",text:$seconds).keyboardType(.numberPad).textFieldStyle(.roundedBorder)
                Toggle("Task completed",isOn:$completed)
                TextField("Observations",text:$notes,axis:.vertical).lineLimit(2...6).textFieldStyle(.roundedBorder)
                Toggle("Participant gave consent",isOn:$consent)
                Button("Record observation") { confirm = true }.buttonStyle(SolidAction())
                    .disabled(!allowed || store.writing || store.snapshot?.access.preview != nil)
                if !receipt.isEmpty { Caption(receipt) }
            }.font(.subheadline)
            SourceLane(title:"Recorded observations",path:"owner/validation").id(revision)
        }.confirmationDialog("Save this session to your owner records?",isPresented:$confirm,titleVisibility:.visible) {
            Button("Save") { Task { await save() } }
            Button("Cancel",role:.cancel) {}
        }
    }
    private func save() async {
        guard allowed,let time = Int(seconds) else { return }
        do {
            try await store.save("owner/validation",values:["participant":id,"task":task,"observedAt":ISO8601DateFormatter().string(from:when),"seconds":time,"completed":completed,"consent":consent,"notes":notes])
            consent = false; completed = false; receipt = "Observation saved."; revision += 1
            id = ""; notes = ""; seconds = ""; when = Date()
        } catch { receipt = "Couldn’t confirm the save. Check recorded observations before retrying." }
    }
}

struct ContactForm: View {
    @EnvironmentObject private var store: Store
    @State private var category = "Technical issue"
    @State private var email = ""
    @State private var message = ""
    @State private var key = UUID()
    @State private var confirm = false
    @State private var photo: PhotosPickerItem?
    @State private var attached: Data?
    @State private var previewImage: UIImage?
    @State private var working = false
    @State private var loading = false
    @State private var feedback: String?
    private var address:String { email.trimmingCharacters(in:.whitespacesAndNewlines) }
    private var bodyText:String { message.trimmingCharacters(in:.whitespacesAndNewlines) }
    private var ready:Bool {
        (10...5000).contains(bodyText.utf16.count) && address.utf16.count <= 254 &&
        address.range(of:#"^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$"#,options:.regularExpression) != nil &&
        !working && !loading && store.snapshot?.access.preview == nil
    }
    var body: some View {
        Surface {
            Picker("Topic",selection:$category) {
                ForEach(["Technical issue","Billing","General enquiry","Feedback","Privacy concern"],id:\.self) { Text($0).tag($0) }
            }
            TextField("Reply email",text:$email).keyboardType(.emailAddress).textContentType(.emailAddress)
                .textInputAutocapitalization(.never).autocorrectionDisabled().textFieldStyle(.roundedBorder)
            TextField("What happened?",text:$message,axis:.vertical).lineLimit(4...10).textFieldStyle(.roundedBorder)
            Caption("\(bodyText.utf16.count) / 5,000 characters · Minimum 10")
            if loading { WaitingLine("Reading attachment") }
            if let previewImage, attached != nil {
                Image(uiImage: previewImage).resizable().scaledToFit().frame(maxHeight: 160)
                    .accessibilityLabel("Attached screenshot")
                Button("Remove screenshot",role:.destructive) { photo = nil; attached = nil; self.previewImage = nil }
                    .frame(minHeight: 44)
            } else {
                PhotosPicker(selection:$photo,matching:.images) {
                    Label("Attach a screenshot",systemImage:"paperclip").frame(minHeight:44)
                }
            }
            Caption("Remove personal, financial and sign-in details from your message and screenshot.")
            if let feedback { Text(feedback).font(.callout).textSelection(.enabled) }
            Button(working ? "Sending…" : "Send to support") { confirm = true }.buttonStyle(SolidAction()).disabled(!ready)
        }.disabled(working)
            .onAppear { if email.isEmpty { email = store.snapshot?.workspace.email ?? "" } }
            .onChange(of:[email,message,category]) { _,_ in key = UUID() }
            .task(id:photo) {
                key = UUID(); attached = nil; previewImage = nil
                guard let photo else { loading = false; return }
                loading = true
                defer { if !Task.isCancelled { loading = false } }
                guard let raw = try? await photo.loadTransferable(type: Data.self), !Task.isCancelled else {
                    if !Task.isCancelled { feedback = "Couldn’t read this image. No screenshot is attached." }
                    return
                }
                let compressed = await Task.detached(priority: .userInitiated) {
                    UIImage(data: raw)?.preparingThumbnail(of: CGSize(width: 1300, height: 1300))?
                        .jpegData(compressionQuality: 0.65)
                }.value
                guard !Task.isCancelled else { return }
                guard let data = compressed, data.count < 305000, let image = UIImage(data: data) else {
                    feedback = "Try a smaller image. No screenshot is attached."
                    return
                }
                previewImage = image
                attached = data; feedback = nil
            }
            .confirmationDialog("Send this message to AURYN?",isPresented:$confirm,titleVisibility:.visible) {
                Button("Send") { Task { await submit() } }
                Button("Cancel",role:.cancel) {}
            } message:{ Text(address + (attached == nil ? " · Text only" : " · Includes one screenshot")) }
    }
    private func submit() async {
        guard ready,store.snapshot?.demo != true else { return }
        working = true
        defer { working = false }
        do {
            var payload = ["id":key.uuidString.lowercased(),"email":address,"category":category,"message":bodyText,"page":"/contact"]
            if let attached { payload["screenshot"] = "data:image/jpeg;base64," + attached.base64EncodedString() }
            let receipt = try await store.contact(payload)
            feedback = "Received · " + receipt
            message = ""; photo = nil; attached = nil; previewImage = nil; key = UUID()
        } catch { feedback = "Couldn’t confirm delivery. Check your email before retrying. Reference " + key.uuidString.lowercased() }
    }
}

struct SupportInbox: View {
    @EnvironmentObject private var store: Store
    @Environment(\.openURL) private var openURL
    @State private var delivery = Datum.empty
    @State private var deliverySession: UUID?
    @State private var retrySession: UUID?
    @State private var retrying = false
    @State private var retryFeedback: String?
    @State private var query = ""
    @State private var status = "all"
    @State private var priority = "all"
    @State private var cursor = ""
    @State private var rows: [Datum] = []
    @State private var working = false
    @State private var notice: String?
    @State private var sequence = UUID()
    @State private var searching = true
    @State private var selected = Set<String>()
    @State private var newStatus = ""
    @State private var newPriority = ""
    @State private var assign = false
    @State private var owner = ""
    @State private var confirm = false
    private let states = ["new","in_progress","resolved"]
    private let priorities = ["normal","high","urgent"]
    private var filters:[String] { [query,status,priority] }
    private func picker(_ name:String,_ values:[String],_ field:Binding<String>,change:Bool = false) -> some View {
        Picker(name,selection:field) {
            Text(change ? "No change" : "All " + name.lowercased()).tag(change ? "" : "all")
            ForEach(values,id:\.self) { Text(human($0)).tag($0) }
        }
    }
    var body: some View {
        VStack(alignment:.leading,spacing:12) {
            if !delivery.missing { deliveryPanel }
            SearchField(term:$query,prompt:"Search the inbox")
            if !query.isEmpty || status != "all" || priority != "all" {
                Button("Clear filters", systemImage: "xmark.circle") { query = ""; status = "all"; priority = "all" }
                    .font(.subheadline).frame(minHeight: 44)
            }
            ViewThatFits(in:.horizontal) {
                HStack { picker("Statuses",states,$status); picker("Priorities",priorities,$priority) }.fixedSize()
                VStack { picker("Statuses",states,$status); picker("Priorities",priorities,$priority) }
            }
            if let notice { Caption(notice) }
            if searching || working { WaitingLine("Updating inbox") }
            else if rows.isEmpty && notice == nil { Caption("No requests match the filters.") }
            if !selected.isEmpty { edit }
            if !rows.isEmpty {
                LazyVStack(alignment: .leading, spacing: 10) {
                    ForEach(rows.indices,id:\.self) { i in ticket(rows[i]) }
                }
            }
            if !cursor.isEmpty {
                Button("Load more requests") { Task { await load(more:true) } }
                    .frame(minHeight: 44).disabled(searching || working)
            }
            Button("Refresh inbox",systemImage:"arrow.clockwise") { Task { await load(more:false) } }
                .frame(minHeight: 44).disabled(searching || working)
        }.disabled(store.writing || retrying)
            .interactiveDismissDisabled(retrying)
            .task(id:filters) {
                searching = true
                rows = []; selected = []; cursor = ""; notice = nil
                if !query.isEmpty {
                    do { try await Task.sleep(for:.milliseconds(250)) } catch { return }
                }
                guard !Task.isCancelled else { return }
                searching = false
                await load(more:false)
            }
            .confirmationDialog("Apply changes to \(selected.count) requests?",isPresented:$confirm,titleVisibility:.visible) {
                Button("Apply changes") { Task { await submit() } }
                Button("Cancel",role:.cancel) {}
            }
    }
    private var canEdit: Bool {
        store.signedIn && store.snapshot?.access.owner == true && store.snapshot?.access.preview == nil
            && store.snapshot?.demo == false && !store.busy && !store.writing && !working && !searching && !retrying
    }
    private var canRetry: Bool {
        canEdit && selected.isEmpty && deliverySession == store.generation
            && delivery["ready"].raw as? Bool == true && delivery["issue"].missing
    }
    private var deliveryPanel: some View {
        Surface(gap: 6) {
            DisclosureGroup {
                ValueLine("Inbox", delivery["recipient"].text)
                let sender = delivery["sender"].string ?? ""
                ValueLine("Sender", sender.isEmpty ? "Not configured" : sender)
                if let issue = delivery["issue"].string { Caption(issue) }
                else { Caption("Provider acceptance doesn’t confirm inbox delivery.") }
                if let url = URL(string: "https://resend.com/emails") {
                    SourceButton(destination: url) {
                        Label("Open delivery events", systemImage: "arrow.up.right")
                            .font(.subheadline.weight(.medium)).foregroundStyle(Paint.violet)
                    }
                }
            } label: {
                Label("Email delivery", systemImage: "envelope.badge")
                    .font(.subheadline.weight(.medium)).frame(minHeight: 44)
            }
            if store.snapshot?.access.preview != nil {
                Caption("Switch to Owner to manage requests and retry emails.")
            } else if !delivery["issue"].missing {
                Caption("Email needs attention. Check the delivery settings above.")
            } else if delivery["ready"].raw as? Bool == true {
                Button {
                    if canRetry { retrySession = store.generation }
                } label: {
                    Label(retrying ? "Retrying…" : "Retry pending emails", systemImage: "arrow.clockwise")
                        .font(.subheadline.weight(.medium)).frame(minHeight: 44)
                }.disabled(!canRetry).accessibilityIdentifier("support.retry")
                if !selected.isEmpty { Caption("Clear your selection to retry emails across the inbox.") }
            }
            if let retryFeedback { Text(verbatim: retryFeedback).font(.footnote).textSelection(.enabled) }
        }
        .alert("Retry pending support emails?", isPresented: Binding(
            get: { retrySession != nil }, set: { if !$0 { retrySession = nil } }
        ), presenting: retrySession) { session in
            Button("Retry emails") { Task { await retryEmails(session) } }
            Button("Cancel", role: .cancel) {}
        } message: { _ in
            Text("This sends any missing owner notifications and customer receipts for up to two of the oldest pending requests across the entire inbox. Filters don’t apply. Owner messages may include screenshots.")
        }
    }
    private struct RetryResponse: Decodable {
        struct Entry: Decodable {
            let notified: Bool
            let receipt: Bool
            let error: String?
        }
        let results: [Entry]
        var summary: String {
            guard !results.isEmpty else { return "No pending emails." }
            let finished = results.filter { $0.notified && $0.receipt && $0.error == nil }.count
            if finished == results.count {
                let count = finished == 1 ? "one request" : "\(finished) requests"
                return "The provider accepted the pending emails for \(count). Check delivery events for the final status."
            }
            let issue = results.compactMap(\.error).first ?? "Review delivery events before another retry."
            if results.count == 1 { return "The request still needs attention. " + issue }
            let pending = results.count - finished
            return (pending == 1 ? "One request still needs attention. " : "\(pending) requests still need attention. ") + issue
        }
    }
    private func retryEmails(_ session: UUID) async {
        guard canRetry, session == store.generation else { return }
        retrying = true
        deliverySession = nil
        retryFeedback = nil
        defer { retrying = false }
        do {
            // Authenticated support mutations use PATCH. Retry returns results instead of a saved flag.
            let body = try JSONEncoder().encode(["action":"retry"])
            let response: RetryResponse = try await store.request("support", body: body)
            guard session == store.generation, !Task.isCancelled else { return }
            retryFeedback = response.summary
            await load(more: false)
        } catch {
            guard session == store.generation, !Task.isCancelled else { return }
            retryFeedback = "Couldn’t confirm the retry. Check delivery events and refresh the inbox before trying again."
        }
    }
    private func replyURL(_ row: Datum) -> URL? {
        guard let email = row["email"].string, email.utf16.count <= 254,
              email.range(of: #"^[A-Za-z0-9._+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$"#, options: .regularExpression) != nil,
              let id = row["id"].string, UUID(uuidString: id) != nil else { return nil }
        var link = URLComponents()
        link.scheme = "mailto"
        link.path = email
        link.queryItems = [URLQueryItem(name: "subject", value: "AURYN support · " + String(id.prefix(8)))]
        return link.url
    }
    @ViewBuilder private func details(_ row: Datum) -> some View {
        let id = row["id"].text
        Caption(id + " · " + (row["page"].string ?? "Page unknown"))
        if let url = replyURL(row) {
            Button("Draft email reply", systemImage: "arrowshape.turn.up.left") {
                guard canEdit else { return }
                openURL(url) { accepted in
                    if !accepted { notice = "No email app opened. Copy the sender address to draft a reply." }
                }
            }.frame(minHeight: 44).disabled(!canEdit).accessibilityIdentifier("support.reply." + id)
        }
        ValueLine("Owner notification", row["owner_notified_at"].string.map { stampText($0) } ?? "Pending")
        ValueLine("Customer receipt", row["receipt_sent_at"].string.map { stampText($0) } ?? "Pending")
        if let attempts = row["attempts"].numeric {
            ValueLine("Delivery attempts", number(attempts))
            if attempts >= 5 && row["receipt_sent_at"].missing {
                Caption("Automatic retries paused. Use Retry pending emails to process the oldest requests.")
            }
        }
        SupportImage(id: id)
    }
    private var edit:some View {
        Surface {
            HStack {
                Kicker(title:"\(selected.count) selected")
                Spacer()
                Button("Clear selection") { selected.removeAll() }.frame(minHeight: 44)
            }
            LabeledContent("Status") { picker("Status",states,$newStatus,change:true).labelsHidden() }
            LabeledContent("Priority") { picker("Priority",priorities,$newPriority,change:true).labelsHidden() }
            Toggle("Reassign",isOn:$assign)
            if assign { TextField("Leave blank to unassign",text:$owner).textFieldStyle(.roundedBorder) }
            Button("Update selected") { confirm = true }.buttonStyle(.borderedProminent).tint(Paint.button).foregroundStyle(Color.white)
                .disabled((newStatus.isEmpty && newPriority.isEmpty && !assign) || owner.utf16.count > 120 || !canEdit)
        }
    }
    private func ticket(_ row:Datum) -> some View {
        let id = row["id"].text
        return Surface {
            Button {
                if selected.contains(id) { selected.remove(id) }
                else if selected.count < 50 { selected.insert(id) }
            } label: {
                HStack(alignment: .firstTextBaseline) {
                    Image(systemName:selected.contains(id) ? "checkmark.circle.fill" : "circle").accessibilityHidden(true)
                    Text(row["category"].text).font(.subheadline.weight(.medium)).foregroundStyle(Color.primary)
                        .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                    Spacer()
                    Text(human(row["priority"].text)).font(.caption.weight(.medium)).foregroundStyle(row["priority"].text == "urgent" ? Paint.loss : Paint.green)
                }.frame(minHeight:44)
            }.accessibilityValue(selected.contains(id) ? "Selected" : "Not selected")
            Caption(row["email"].text + " · " + stampText(row["created_at"].string)).textSelection(.enabled)
            Text(row["message"].text).font(.subheadline).textSelection(.enabled)
            ValueLine(human(row["status"].text),row["assignee"].string ?? "Unassigned")
            DisclosureGroup("Request details") {
                details(row)
            }
        }.id(id)
    }
    private func load(more:Bool) async {
        guard store.snapshot?.access.owner == true, store.snapshot?.demo == false else { return }
        let token = UUID()
        deliverySession = nil
        sequence = token
        working = true
        defer { if sequence == token { working = false } }
        if !more { selected = []; rows = []; cursor = "" }
        guard query.utf16.count <= 160 else { notice = "Use up to 160 characters."; return }
        let search = filters
        var args = ["status":status,"priority":priority,"q":query]
        if more { args["cursor"] = cursor }
        do {
            let page:Datum = try await store.request("support",args)
            guard sequence == token,!Task.isCancelled,search == filters else { return }
            delivery = page["delivery"]
            deliverySession = store.generation
            rows += page["requests"].list
            cursor = page["nextCursor"].string ?? ""
            notice = nil
        } catch { if sequence == token && !Task.isCancelled { notice = failureText(error) } }
    }
    private func submit() async {
        guard canEdit, !selected.isEmpty, selected.count <= 50 else { return }
        var fields:[String:Any] = ["ids":Array(selected)]
        if !newPriority.isEmpty { fields["priority"] = newPriority }
        if !newStatus.isEmpty { fields["status"] = newStatus }
        if assign { fields["assignee"] = owner }
        do {
            try await store.save("support",values:fields)
            newStatus = ""; newPriority = ""; owner = ""; assign = false
            await load(more:false)
        } catch { notice = "Couldn’t confirm the update. Refresh the inbox before retrying." }
    }
}

private struct SupportImage: View {
    @EnvironmentObject private var store: Store
    let id:String
    @State private var image: UIImage?
    @State private var reading = false
    @State private var message = ""
    var body: some View {
        if let image { Image(uiImage:image).resizable().scaledToFit() }
        else {
            Button("Check for screenshot") {
                Task {
                    reading = true
                    defer { reading = false }
                    do {
                        let result:Datum = try await store.request("support",["attachment":id])
                        if let s = result["screenshot"].string, s.hasPrefix("data:image/jpeg;base64,"),
                           let data = Data(base64Encoded:String(s.dropFirst(23))),let photo = UIImage(data:data) { image = photo }
                        else { message = "No screenshot available." }
                    } catch { message = failureText(error) }
                }
            }.frame(minHeight: 44).disabled(reading)
            if reading { WaitingLine("Checking for a screenshot") }
            if !message.isEmpty { Caption(message) }
        }
    }
}
