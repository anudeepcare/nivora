import Foundation
import Supabase
import AuthenticationServices
import SwiftUI

enum Configuration {
    // Use only the public app URL and the matching Supabase publishable key.
    // Empty values enable sample mode without making any network requests.
    static let supabaseURL = "https://example.invalid"
    static let publishableKey = "https://example.invalid"
    static let site = "https://example.invalid"
    static let redirect = URL(string: "com.auryninvest.companion://auth/callback")!
    static var client: SupabaseClient? {
        guard let address = URL(string: supabaseURL), address.scheme == "https",
              address.host != nil, publishableKey.hasPrefix("sb_publishable_"),
              let base = URL(string: site), base.scheme == "https", base.host != nil else { return nil }
        return SupabaseClient(supabaseURL: address, supabaseKey: publishableKey, options: .init(auth: .init(flowType: .pkce)))
    }
}

struct Access: Decodable {
    struct Limits: Decodable { let research: Int; let watchlist: Int }
    struct Features: Decodable, Equatable {
        let portfolio: Bool
        var home, overview, business, news, analysts, technicals, advanced, financials, longHistory, value, options, ai: Bool?
    }
    struct Capabilities: Decodable { let paperTrading: Bool? }
    var capabilities: Capabilities?
    let owner: Bool
    let plan: String
    let source: String
    let limits: Limits
    let features: Features
    let sampleOnly: Bool
    let grantUntil: String?
    var preview: String? = nil
    let researchUsed: Int
}

struct Workspace: Decodable {
    struct Position: Decodable, Identifiable {
        let id: String
        let symbol: String
        let quantity: Double
        let cost: Double
        let currency: String?
        let assetType: String
    }
    struct Watch: Decodable { let symbol: String }
    let email: String?
    let positions: [Position]
    let watchlist: [Watch]
}

struct SignupCounts {
    struct Directory: Decodable {
        struct Member: Decodable {
            struct Membership: Decodable { let source: String; let until: String? }
            let owner: Bool
            let created: String
            let email: String
            let confirmed: Bool
            let last: String?
            let membership: Membership?
            let methods: [String]?
        }
        let asOf: String
        let partial: Bool
        let accounts: [Member]
    }

    let today: Int
    let yesterday: Int
    let month: Int
    let partial: Bool

    init?(_ source: Directory) {
        var calendar = Calendar(identifier: .gregorian)
        guard let zone = TimeZone(identifier: "America/Chicago") else { return nil }
        calendar.timeZone = zone
        let full = ISO8601DateFormatter()
        full.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let plain = ISO8601DateFormatter()
        func parse(_ value: String) -> Date? { full.date(from: value) ?? plain.date(from: value) }
        let members = source.accounts.filter { !$0.owner }
        let dates = members.compactMap { parse($0.created) }
        guard dates.count == members.count, let now = parse(source.asOf),
              let prior = calendar.date(byAdding: .day, value: -1, to: now) else { return nil }
        today = dates.filter { calendar.isDate($0, inSameDayAs: now) }.count
        yesterday = dates.filter { calendar.isDate($0, inSameDayAs: prior) }.count
        month = dates.filter { calendar.isDate($0, equalTo: now, toGranularity: .month) }.count
        partial = source.partial
    }
}

struct Snapshot {
    let access: Access
    let workspace: Workspace
    let demo: Bool
    var automaticReports: Bool { demo || (marketEnabled && (access.limits.research < 0 || (access.owner && access.preview == nil))) }
    var marketEnabled: Bool { !demo && !access.sampleOnly }
    var symbols: [String] {
        var seen = Set<String>()
        let owned = workspace.positions.filter { $0.assetType != "cash" }.map(\.symbol)
        return (owned + workspace.watchlist.map(\.symbol)).filter { validTicker($0) && seen.insert($0).inserted }
    }
    let received = Date()

    static var example: Snapshot {
        Snapshot(access: Access(owner: false, plan: "pro", source: "complimentary",
                limits: .init(research: -1, watchlist: 50), features: .init(portfolio: true, home: true, overview: true, business: true, analysts: true, technicals: true, advanced: true, financials: true, longHistory: true, value: true),
                sampleOnly: true, grantUntil: nil, researchUsed: 6),
            workspace: Workspace(email: "Sample member",
                positions: [
                    .init(id: "1", symbol: "MSFT", quantity: 5, cost: 301.5, currency: "USD", assetType: "stock"),
                    .init(id: "2", symbol: "APP", quantity: 6, cost: 185, currency: "USD", assetType: "stock"),
                    .init(id: "3", symbol: "NVDA", quantity: 12, cost: 129, currency: "USD", assetType: "stock")
                ],
                watchlist: ["MSFT", "APP", "NVDA", "AAPL", "IREN", "ASTS"].map { .init(symbol: $0) }),
            demo: true)
    }
}

private final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

@MainActor final class Store: ObservableObject {
    @Published private(set) var preferences = WorkspacePreferences()
    private var preferenceTask: Task<Void, Never>?
    private var preferenceLoadID = UUID()
    @Published private(set) var snapshot: Snapshot?
    @Published private(set) var busy = false
    @Published private(set) var issue: String?
    @Published private(set) var signedIn = false
    @Published private(set) var entry = EntryMode.login
    @Published private(set) var showGoogle = true
    @Published private(set) var showX = true
    @Published private(set) var notice: String?
    private var awaitingEmail = ""
    private let pendingKey = "auryn.email.intent"
    private let auth = Configuration.client
    private let network = URLSession(configuration: .ephemeral, delegate: NoRedirect(), delegateQueue: nil)
    var configured: Bool { auth != nil }


    @Published private(set) var quotes: [String: QuoteRow] = [:]
    @Published private(set) var updatingPrices = false
    @Published private(set) var priceMessage: String?
    @Published private(set) var writing = false
    @Published private(set) var starting = true
    private var quoteTask: Task<Void, Never>?
    private(set) var generation = UUID()
    @Published private(set) var marks: [String:UIImage] = [:]
    @Published private(set) var streamStatus = "Waiting for prices"
    private var triedMarks = Set<String>()
    private var recentReports: [String:(Date,Datum)] = [:]
    private var inFlightReports: [String:Task<Datum,Error>] = [:]

    // Only cache reads of research data, in memory for this session.
    func readReport(_ path:String, _ query:[String:String] = [:], refresh:Bool = false) async throws -> Datum {
        let privatePaths = ["owner/", "support", "billing", "documents", "valuation/", "options-snapshots", "transactions"]
        if privatePaths.contains(where: { path.hasPrefix($0) }) || path.contains("snapshot") { return try await request(path,query) }
        let key = path + "?" + query.keys.sorted().map { key in
            let text = query[key] ?? ""
            return "\(key.count):\(key)\(text.count):\(text)"
        }.joined()
        if !refresh, let hit = recentReports[key], (0..<120).contains(Date().timeIntervalSince(hit.0)) { return hit.1 }
        let epoch = generation
        let work: Task<Datum,Error>
        if let job = inFlightReports[key] { work = job }
        else {
            work = Task { () throws -> Datum in
                defer { if self.generation == epoch { self.inFlightReports[key] = nil } }
                let answer:Datum = try await self.request(path,query)
                guard self.generation == epoch else { throw CancellationError() }
                if ResearchCopy.unavailable(answer) == nil {
                    if self.recentReports.count >= 16, let first = self.recentReports.min(by: { $0.value.0 < $1.value.0 }) {
                        self.recentReports[first.key] = nil
                    }
                    self.recentReports[key] = (Date(),answer)
                }
                return answer
            }
            inFlightReports[key] = work
        }
        let answer = try await work.value
        try Task.checkCancellation()
        guard generation == epoch else { throw CancellationError() }
        return answer
    }
    var feedCache: [String: FeedSnapshot] = [:]
    private var chartTasks: [String: Task<PriceHistory, Error>] = [:]
    @Published var paceRows: [String:(Date,Datum)] = [:]
    var researchCache: [String: CompanyStudy] = [:]
    var researchTasks: [String: Task<CompanyStudy, Error>] = [:]
    private var quoteRun = UUID()
    private var lastQuotes: Date?
    private var quoteSymbols: [String] = []
    private var histories: [String: (Date, PriceHistory)] = [:]

    func history(symbol: String, range: String, force: Bool) async throws -> PriceHistory {
        if snapshot?.demo == true, let bars = await Task.detached(priority: .userInitiated, operation: {
            Datum.examples[symbol]["history"].decode([PriceHistory.Point].self)
        }).value {
            if range == "YTD", let year = bars.last?.time.prefix(4) {
                return PriceHistory(candles: bars.filter { $0.time.prefix(4) == year },range: range,source:"Illustrative daily closes")
            }
            let counts = ["1D": 2, "1W": 5, "1M": 22, "3M": 63, "6M": 126, "1Y": 252, "5Y": 1260]
            return PriceHistory(candles: Array(bars.suffix(counts[range] ?? bars.count)), range: range, source: "Illustrative daily closes")
        }
        guard let active = snapshot, active.marketEnabled,
              range != "5Y" || active.access.features.longHistory == true else {
            throw RequestFailure(code: 403)
        }
        let key = symbol + "|" + range
        if !force, let (stamp, result) = histories[key], (0..<120).contains(Date().timeIntervalSince(stamp)) {
            return result
        }
        let run = generation
        if let pending = chartTasks[key] {
            let shared = try await pending.value
            try Task.checkCancellation()
            guard generation == run else { throw CancellationError() }
            return shared
        }
        let task = Task { () throws -> PriceHistory in
            let result: PriceHistory = try await self.request("chart/" + symbolPath(symbol), ["range": range])
            guard result.range == range, !result.candles.isEmpty else { throw RequestFailure(code: 503) }
            return result
        }
        chartTasks[key] = task
        defer { if run == generation { chartTasks.removeValue(forKey: key) } }
        let result = try await task.value
        guard run == generation, result.range == range, !result.candles.isEmpty else { throw RequestFailure(code: 503) }
        if histories.count >= 80, let first = histories.min(by: { $0.value.0 < $1.value.0 }) {
            histories.removeValue(forKey: first.key)
        }
        histories[key] = (Date(), result)
        try Task.checkCancellation()
        return result
    }

    private func send<T: Decodable>(_ path: String, token: String,
                                    query: [String: String] = [:], body: Data? = nil, plan: String? = nil) async throws -> T {
        guard var url = URLComponents(string: Configuration.site), url.scheme == "https",
              url.host != nil, !path.contains(".."), !path.contains("?") else { throw URLError(.badURL) }
        url.path = "/api/" + path
        if !query.isEmpty {
            url.queryItems = query.map { URLQueryItem(name: $0.key, value: $0.value) }
        }
        guard let endpoint = url.url else { throw URLError(.badURL) }
        var req = URLRequest(url: endpoint)
        if let tier = plan ?? snapshot?.access.preview, ["free","pro"].contains(tier) {
            req.setValue(tier, forHTTPHeaderField: "x-auryn-preview-plan")
        }
        req.timeoutInterval = path.hasPrefix("ask/") || path.hasPrefix("analyst/") || path == "quotes" || path.hasPrefix("account-history") || path == "pace-scan" || path == "sector-performance" || path == "daily-radar" || path.hasPrefix("research/") ? 60 : 30
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.httpShouldHandleCookies = false
        req.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        if let body {
            req.httpMethod = path == "support" ? "PATCH" : "POST"
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = body
        }
        let (data, response) = try await network.data(for: req)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        guard http.statusCode == 200 else { throw RequestFailure(code: http.statusCode) }
        return try await decodePayload(data)
    }

    func request<T: Decodable>(_ path: String, _ query: [String: String] = [:], body: Data? = nil) async throws -> T {
        guard let auth, signedIn, let active = snapshot, !active.demo else { throw CancellationError() }
        if body != nil && active.access.preview != nil { throw RequestFailure(code: 423) }
        let sessionID = generation
        let session = try await auth.auth.session
        guard generation == sessionID, signedIn else { throw CancellationError() }
        let result: T = try await send(path, token: session.accessToken, query: query, body: body)
        guard generation == sessionID, signedIn else { throw CancellationError() }
        return result
    }

    func save(_ path: String, values: [String: Any]) async throws {
        guard !writing, !busy, signedIn, let active = snapshot, !active.demo else { throw RequestFailure(code: 409) }
        guard (!path.hasPrefix("owner/") && path != "support") || active.access.owner else { throw RequestFailure(code: 403) }
        writing = true
        defer { writing = false }
        let body = try JSONSerialization.data(withJSONObject: values)
        let answer: SaveResult = try await request(path, body: body)
        guard answer.saved else { throw RequestFailure(code: 500) }
    }

    // A session-only, server-resolved preview. Drop navigation and all cached data on a change.
    func switchPlan(_ plan: String) async throws {
        guard let auth, signedIn, let current = snapshot, current.access.owner, !current.demo,
              !busy, !writing, ["owner","free","pro"].contains(plan) else { throw RequestFailure(code:403) }
        busy = true
        defer { busy = false }
        let sessionID = generation
        let token = try await auth.auth.session.accessToken
        let rights: Access = try await send("access",token:token,plan:plan)
        guard sessionID == generation, rights.owner, (rights.preview ?? "owner") == plan else { throw RequestFailure(code:409) }
        generation = UUID()
        clearPrices()
        let next = Snapshot(access:rights,workspace:current.workspace,demo:false)
        snapshot = next
        queuePreferences()
        if next.marketEnabled { queuePrices(next.symbols) }
    }

    func sample() {
        guard !busy, !signedIn, entry == .login || entry == .signup else { return }
        issue = nil
        let demo = Snapshot.example
        quotes = Dictionary(uniqueKeysWithValues: demo.symbols.compactMap { symbol -> (String, QuoteRow)? in
            let data = Datum.examples[symbol]
            let row = QuoteRow(company: data["company"].decode(Company.self), quote: data["quote"].decode(Quote.self))
            guard row.company != nil || row.quote != nil else { return nil }
            return (symbol, row)
        })
        snapshot = demo
    }

    func restore() async {
        guard starting else { return }
        defer { starting = false }
        guard let auth, snapshot == nil, !busy else { return }
        if let pending = UserDefaults.standard.string(forKey: pendingKey),
           let mode = EntryMode(rawValue: pending), mode.isVerification {
            if auth.auth.currentSession == nil { entry = mode; return }
            if mode == .verifyReset { entry = .newPassword; return }
            clearIntent()
        }
        guard auth.auth.currentSession != nil else { return }
        signedIn = true
        await refresh()
    }

    func signIn(email: String? = nil, password: String = "", useX: Bool = false) async {
        guard let auth, !busy, !signedIn, entry == .login || entry == .signup else { return }
        busy = true
        issue = nil
        do {
            if let email {
                _ = try await auth.auth.signIn(email: email.trimmingCharacters(in: .whitespacesAndNewlines),
                                                password: password)
            } else {
                _ = try await auth.auth.signInWithOAuth(provider: useX ? .x : .google, redirectTo: Configuration.redirect) {
                    (session: ASWebAuthenticationSession) in
                    session.prefersEphemeralWebBrowserSession = true
                }
            }
            clearIntent()
            signedIn = true
        } catch {
            issue = email == nil ? "Sign-in didn’t finish. Try again or use email." : "Check your email and password. If you just registered, confirm your email first."

        }
        busy = false
        if signedIn { await refresh() }
    }

    func resume() async {
        guard !starting, signedIn, snapshot != nil else { return }
        if let loaded = snapshot?.received, Date().timeIntervalSince(loaded) < 60 { return }
        await refresh(forcePrices: false)
    }

    func refresh(forcePrices: Bool = true) async {
        guard let auth, signedIn, !busy, !writing, snapshot?.demo != true else { return }
        busy = true
        issue = nil
        defer { busy = false }
        do {
            let token = try await auth.auth.session.accessToken
            async let access: Access = send("access", token: token)
            async let workspace: Workspace = send("workspace", token: token)
            let (rights, saved) = try await (access, workspace)
            let previousSession: UUID? = snapshot == nil ? nil : generation
            let next = Snapshot(access: rights, workspace: saved, demo: false)
            if let previous = snapshot, previous.workspace.email != saved.email {
                reset()
            }
            if let previous = snapshot, previous.access.plan != rights.plan ||
                previous.access.preview != rights.preview || previous.access.features != rights.features || previous.access.owner != rights.owner || previous.marketEnabled != next.marketEnabled {
                generation = UUID()
                histories.removeAll()
                clearPrices()
            }
            if forcePrices { histories.removeAll() }
            snapshot = next
            if forcePrices || previousSession != generation { queuePreferences() }
            guard next.marketEnabled else { clearPrices(); return }
            let symbols = next.symbols
            let wanted = Set(symbols)
            quotes = quotes.filter { wanted.contains($0.key) }
            let recent = lastQuotes.map { Date().timeIntervalSince($0) < 180 } ?? false
            if (!updatingPrices || symbols != quoteSymbols) && (forcePrices || !recent || symbols != quoteSymbols) {
                queuePrices(symbols)
            }
        } catch {
            if error is CancellationError || (error as? URLError)?.code == .cancelled { return }
            if snapshot != nil, let networkError = error as? URLError,
               [.timedOut, .notConnectedToInternet, .cannotConnectToHost, .networkConnectionLost,
                .cannotFindHost, .dnsLookupFailed].contains(networkError.code) {
                issue = "Offline · Showing the last saved view. Tap Retry to refresh."
            } else {
                reset()
                issue = "Couldn’t verify your workspace. Try again or sign out."
            }
        }
    }

    private func reset() {
        preferenceTask?.cancel()
        preferenceTask = nil
        preferenceLoadID = UUID()
        preferences = WorkspacePreferences()
        generation = UUID()
        clearPrices()
        snapshot = nil
    }

    private func clearPrices() {
        feedCache.removeAll()
        recentReports.removeAll()
        inFlightReports.values.forEach { $0.cancel() }
        inFlightReports.removeAll()
        marks.removeAll()
        triedMarks.removeAll()
        streamStatus = "Waiting for prices"
        chartTasks.values.forEach { $0.cancel() }
        chartTasks.removeAll()
        researchTasks.values.forEach { $0.cancel() }
        researchTasks.removeAll()
        paceRows.removeAll()
        researchCache.removeAll()
        quoteRun = UUID()
        quoteSymbols = []
        histories.removeAll()
        quoteTask?.cancel()
        quoteTask = nil
        quotes = [:]
        priceMessage = nil
        updatingPrices = false
        lastQuotes = nil
    }

    func reloadPrices() {
        guard let active = snapshot, active.marketEnabled, !updatingPrices else { return }
        queuePrices(active.symbols)
    }

    private struct QuoteBatch {
        let symbols: [String]
        var rows: [String: QuoteRow] = [:]
        var stop = false
    }

    private func fetchQuotes(_ symbols: [String], run: UUID) async -> QuoteBatch {
        var batch = QuoteBatch(symbols: symbols)
        guard quoteRun == run, !Task.isCancelled else { batch.stop = true; return batch }
        do {
            batch.rows = try await request("quotes", ["symbols": symbols.joined(separator: ",")])
        } catch let failure as RequestFailure {
            batch.stop = [401, 403, 429].contains(failure.code)
        } catch { batch.stop = true }
        return batch
    }

    private func queuePrices(_ symbols: [String]) {
        let run = UUID()
        quoteTask?.cancel()
        quoteRun = run
        quoteSymbols = symbols
        priceMessage = nil
        updatingPrices = !symbols.isEmpty
        guard !symbols.isEmpty else { return }
        quoteTask = Task { [weak self] in
            guard let self else { return }
            var missed = symbols.count
            // Request the first screen and one following batch concurrently. Never
            // enqueue more than two, even with a large portfolio or on retries.
            var batches = [Array(symbols.prefix(8))]
            for i in stride(from: 8, to: symbols.count, by: 30) {
                batches.append(Array(symbols.dropFirst(i).prefix(30)))
            }
            await withTaskGroup(of: QuoteBatch.self) { workers in
                var next = 0
                var halted = false
                while next < min(2, batches.count) {
                    let names = batches[next]
                    workers.addTask { await self.fetchQuotes(names, run: run) }
                    next += 1
                }
                for await batch in workers {
                    guard !Task.isCancelled, self.quoteRun == run else { workers.cancelAll(); return }
                    var result = self.quotes
                    for symbol in batch.symbols {
                        if let row = batch.rows[symbol], row.price != nil {
                            if (row.date ?? .distantPast) >= (result[symbol]?.date ?? .distantPast) {
                                result[symbol] = row
                            }
                            missed -= 1
                        }
                    }
                    if !batch.rows.isEmpty { self.quotes = result }
                    halted = halted || batch.stop
                    if !halted && next < batches.count {
                        let names = batches[next]
                        workers.addTask { await self.fetchQuotes(names, run: run) }
                        next += 1
                    }
                }
            }
            guard self.quoteRun == run else { return }
            self.lastQuotes = missed == 0 ? Date() : nil
            self.priceMessage = missed == 0 ? nil : "\(missed) quotes couldn’t refresh. Prior prices may still appear."
            self.updatingPrices = false
        }
    }

    func leave() async {
        guard !busy, !writing else { return }
        reset()
        clearIntent()
        issue = nil
        guard signedIn, let auth else { return }
        busy = true
        defer { busy = false }
        do {
            try await auth.auth.signOut(scope: .local)
            signedIn = false
        } catch {
            signedIn = auth.auth.currentSession != nil
            if signedIn { issue = "Couldn’t finish signing out. Please retry." }
        }
    }
}

private func decodePayload<T: Decodable>(_ data: Data) async throws -> T {
    if T.self == Datum.self, let result = Datum(try JSONSerialization.jsonObject(with: data)) as? T { return result }
    return try JSONDecoder().decode(T.self, from: data)
}

struct RequestFailure: Error {
    let code: Int
}

func failureText(_ error: Error) -> String {
    switch (error as? RequestFailure)?.code {
    case 401: return "Session expired. Sign in again."
    case 403: return "This report isn’t available for this account."
    case 409: return "Data changed or is being updated. Refresh before trying again."
    case 423: return "Return to Owner in Account to make changes or submit requests."
    case 429: return "Request or plan limit reached. Try again later."
    case 400, 422: return "The server couldn’t accept these details. Check your entries."
    default: return "Data unavailable. Check your connection and retry."
    }
}

struct SaveResult: Decodable { let saved: Bool }


enum EntryMode: String {
    case login, signup, reset, verifySignup, verifyReset, newPassword
    var isVerification: Bool { self == .verifySignup || self == .verifyReset }
    var primary: String {
        switch self {
        case .login: return "Sign in"
        case .signup: return "Create account"
        case .reset: return "Send reset email"
        case .verifySignup, .verifyReset: return "Verify email"
        case .newPassword: return "Save new password"
        }
    }
}

extension Store {
    func providers() async {
        struct Flags: Decodable { let google, x: Bool? }
        guard configured, !signedIn else { return }
        let req = URLRequest(url: siteURL("/api/auth/providers"), timeoutInterval: 7)
        guard let (data, response) = try? await network.data(for: req),
              (response as? HTTPURLResponse)?.statusCode == 200,
              let flags = try? JSONDecoder().decode(Flags.self, from: data) else { return }
        showGoogle = flags.google != false
        showX = flags.x != false
    }

    private func clearIntent() {
        UserDefaults.standard.removeObject(forKey: pendingKey)
        awaitingEmail = ""
        entry = .login
        notice = nil
    }

    func navigateEntry(_ destination: EntryMode) {
        guard !signedIn, !busy, entry != .newPassword,
              destination == .login || destination == .signup || destination == .reset else { return }
        clearIntent()
        issue = nil
        entry = destination
    }

    func cancelEntry() async {
        guard !busy, !signedIn else { return }
        if let auth, auth.auth.currentSession != nil {
            busy = true
            try? await auth.auth.signOut(scope: .local)
            busy = false
            if auth.auth.currentSession != nil {
                issue = "Unable to close the session. Please try again."
                return
            }
        }
        navigateAfterCancel()
    }

    private func navigateAfterCancel() {
        clearIntent()
        issue = nil
    }

    func deliverEmail(_ email: String, password: String = "", resend: Bool = false) async {
        guard let auth, !busy, !signedIn, snapshot == nil, entry != .newPassword else { return }
        busy = true
        issue = nil
        notice = nil
        let recovery = entry == .reset || entry == .verifyReset
        let destination: EntryMode = recovery ? .verifyReset : .verifySignup
        do {
            if recovery {
                try await auth.auth.resetPasswordForEmail(email, redirectTo: Configuration.redirect)
            } else if resend {
                try await auth.auth.resend(email: email, type: .signup, emailRedirectTo: Configuration.redirect)
            } else {
                let result = try await auth.auth.signUp(email: email, password: password, redirectTo: Configuration.redirect)
                if case .session = result { signedIn = true }
            }
            if signedIn {
                clearIntent()
            } else {
                awaitingEmail = email
                UserDefaults.standard.set(destination.rawValue, forKey: pendingKey)
                entry = destination
                notice = resend ? "If eligible, a new message is on its way. Use the latest one." : nil
            }
        } catch {
            issue = "We couldn’t complete that request. Check the address, wait a minute and try again. If you already have an account, sign in."
        }
        busy = false
        if signedIn { await refresh() }
    }

    func receive(_ url: URL) async {
        guard !signedIn, snapshot == nil, !busy, url.scheme == Configuration.redirect.scheme,
              url.host == "auth", url.path == "/callback", url.port == nil, url.user == nil, url.password == nil,
              url.fragment == nil, let pending = UserDefaults.standard.string(forKey: pendingKey),
              let mode = EntryMode(rawValue: pending), mode.isVerification else { return }
        entry = mode
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              let code = parts.queryItems?.first(where: { $0.name == "code" })?.value, !code.isEmpty, code.count <= 4096 else {
            issue = "This link can’t be used. Request a fresh email below."
            return
        }
        await verify(email: awaitingEmail, input: "", callback: url)
    }

    func verify(email: String, input: String, callback: URL? = nil) async {
        guard let auth, !busy, entry.isVerification, !signedIn, snapshot == nil else { return }
        let recovery = entry == .verifyReset
        busy = true
        issue = nil
        notice = nil
        do {
            if let callback {
                _ = try await auth.auth.session(from: callback)
            } else if !email.isEmpty && (6...10).contains(input.count) && input.allSatisfy(\.isNumber) {
                _ = try await auth.auth.verifyOTP(email: email, token: input, type: recovery ? .recovery : .signup)
            } else {
                guard !email.isEmpty, input.count < 8192, let link = URLComponents(string: input),
                      link.scheme == "https", link.user == nil, link.password == nil, link.port == nil,
                      link.fragment == nil, let host = link.host?.lowercased() else { throw URLError(.badURL) }
                let direct = host == URL(string: Configuration.supabaseURL)?.host && link.path == "/auth/v1/verify"
                let custom = (host == siteURL("/").host || host == "auryninvest.com") && link.path == "/auth/confirm"
                func field(_ key: String) -> String? { link.queryItems?.first { $0.name == key }?.value }
                guard direct || custom, let kind = field("type"),
                      recovery ? kind == "recovery" : ["signup", "email"].contains(kind),
                      let hash = field(direct ? "token" : "token_hash"), !hash.isEmpty, hash.count <= 4096 else {
                    throw URLError(.badURL)
                }
                _ = try await auth.auth.verifyOTP(tokenHash: hash, type: recovery ? .recovery : (kind == "signup" ? .signup : .email))
            }
            guard let session = auth.auth.currentSession, let address = session.user.email,
                  email.isEmpty || address.caseInsensitiveCompare(email) == .orderedSame,
                  awaitingEmail.isEmpty || address.caseInsensitiveCompare(awaitingEmail) == .orderedSame else {
                throw URLError(.userAuthenticationRequired)
            }
            if recovery {
                entry = .newPassword
            } else {
                clearIntent()
                signedIn = true
            }
        } catch {
            if auth.auth.currentSession != nil { try? await auth.auth.signOut(scope: .local) }
            issue = "Check your email address and the latest code or link. Request a new message if it expired."
        }
        busy = false
        if signedIn { await refresh() }
    }

    func finishRecovery(_ password: String) async {
        guard let auth, !busy, !signedIn, entry == .newPassword, password.count >= 8 else { return }
        busy = true
        issue = nil
        do {
            _ = try await auth.auth.update(user: UserAttributes(password: password))
            clearIntent()
            signedIn = true
        } catch {
            issue = "Choose a different password or start a new reset if your link expired."
        }
        busy = false
        if signedIn { await refresh() }
    }

}

extension Store {
    // Only the first-party API receives a session. The image request is separate and rejects redirects.
    private func markURL(_ text: String) -> URL? {
        guard let url = URL(string:text), let host = url.host?.lowercased(),
              url.scheme == "https", url.user == nil, url.password == nil, url.port == nil,
              url.query == nil, url.fragment == nil, !url.path.contains("..") else { return nil }
        if ["static2.finnhub.io","static.finnhub.io","logo.twelvedata.com"].contains(host) ||
            (host == "eodhd.com" && url.path.hasPrefix("/img/logos/")) ||
            (host == "api.twelvedata.com" && url.path.hasPrefix("/logo/")) { return url }
        return nil
    }

    func fetchMarks(_ symbols: [String]) async {
        guard signedIn, snapshot?.marketEnabled == true else { return }
        let sessionID = generation
        let needs = symbols.filter { symbol in
            let name = String(symbol.split(separator:"/").first ?? "")
            return !triedMarks.contains(symbol) && UIImage(named:"Company"+name) == nil
        }
        for start in stride(from:0,to:min(80,needs.count),by:20) {
            guard !Task.isCancelled, sessionID == generation else { return }
            let batch = Array(needs.dropFirst(start).prefix(20))
            guard let urls: Datum = try? await request("logos",["symbols":batch.joined(separator:",")]) else { return }
            for name in batch {
                guard !Task.isCancelled, sessionID == generation else { return }
                guard let link = urls[name].string, let url = markURL(link) else { triedMarks.insert(name); continue }
                var req = URLRequest(url:url,timeoutInterval:6)
                req.httpShouldHandleCookies = false
                req.setValue("image/png,image/jpeg,image/webp",forHTTPHeaderField:"Accept")
                do {
                    let (bytes,response) = try await network.bytes(for:req)
                    guard (response as? HTTPURLResponse)?.statusCode == 200,
                          ["image/jpeg","image/png","image/webp"].contains(response.mimeType ?? ""),
                          response.expectedContentLength <= 400_000 else { continue }
                    let data = try await Self.readMark(bytes)
                    guard !Task.isCancelled, sessionID == generation else { return }
                    triedMarks.insert(name)
                    if let image = UIImage(data:data), max(image.size.height,image.size.width) <= 2048,
                       let thumb = await image.byPreparingThumbnail(ofSize:CGSize(width:120,height:120)),
                       !Task.isCancelled, sessionID == generation { marks[name] = thumb }
                } catch { if Task.isCancelled { return } }
            }
        }
    }
    nonisolated private static func readMark(_ bytes: URLSession.AsyncBytes) async throws -> Data {
        var buffer = Data()
        for try await byte in bytes {
            guard buffer.count < 400_000 else { throw URLError(.dataLengthExceedsMaximum) }
            buffer.append(byte)
        }
        return buffer
    }

    func followPrices(_ symbols:[String]) async {
        let wanted = Array(symbols.filter { $0.range(of: #"^([A-Z][A-Z0-9.-]{0,14}|[A-Z0-9]{2,12}/USD)$"#,options:.regularExpression) != nil }.prefix(30))
        guard let auth, signedIn, snapshot?.marketEnabled == true, !wanted.isEmpty,
              var address = URLComponents(string:Configuration.site), address.scheme == "https" else { return }
        address.path = "/api/price-stream"
        address.queryItems = [URLQueryItem(name:"symbols",value:wanted.joined(separator:","))]
        guard let endpoint = address.url else { return }
        let sessionID = generation
        while !Task.isCancelled && sessionID == generation && signedIn {
            let started = Date()
            var wait = 60
            do {
                streamStatus = "Waiting for trades"
                let token = try await auth.auth.session.accessToken
                guard !Task.isCancelled, sessionID == generation else { return }
                var req = URLRequest(url:endpoint,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:70)
                req.httpShouldHandleCookies = false
                req.setValue("Bearer " + token,forHTTPHeaderField:"Authorization")
                if let plan = snapshot?.access.preview { req.setValue(plan, forHTTPHeaderField:"x-auryn-preview-plan") }
                req.setValue("text/event-stream",forHTTPHeaderField:"Accept")
                let (bytes,response) = try await network.bytes(for:req)
                guard (response as? HTTPURLResponse)?.statusCode == 200, response.mimeType == "text/event-stream" else {
                    throw URLError(.badServerResponse)
                }
                for try await line in bytes.lines {
                    guard !Task.isCancelled, sessionID == generation, signedIn else { return }
                    guard line.hasPrefix("data: "), line.utf8.count < 65536,
                          let payload = try? JSONDecoder().decode(Datum.self,from:Data(line.dropFirst(6).utf8)) else { continue }
                    if payload["status"].string == "unavailable" { throw URLError(.resourceUnavailable) }
                    if payload["type"].string == "prices" { merge(payload["ticks"].list,allowed:Set(wanted)) }
                }
                wait = Date().timeIntervalSince(started) < 20 ? 30 : 2
            } catch {
                guard !Task.isCancelled, sessionID == generation else { return }
                streamStatus = "Stream unavailable · Using dated quotes"
            }
            do { try await Task.sleep(for:.seconds(wait)) } catch { return }
        }
    }

    private func merge(_ ticks:[Datum], allowed:Set<String>) {
        var latest = quotes
        var changed = false
        var day = Calendar(identifier:.gregorian)
        day.timeZone = TimeZone(identifier:"America/New_York") ?? day.timeZone
        let now = Date()
        for tick in ticks {
            guard let symbol = tick["symbol"].string, allowed.contains(symbol),
                  let row = latest[symbol], row.quote?.currency == "USD",
                  let price = tick["price"].numeric, price > 0, let date = parseStamp(tick["asOf"].string),
                  (-10.0...120.0).contains(now.timeIntervalSince(date)),
                  date > (row.date ?? .distantPast) else { continue }
            let same = row.date.map { day.isDate($0,inSameDayAs:date) } ?? false
            let previous = same ? row.quote?.previousClose : nil
            var change: Double?
            if symbol.contains("/") { change = tick["changePct"].numeric }
            else if let previous, previous > 0 { change = (price / previous - 1) * 100 }
            let quote = Quote(price:price,changePct:change,currency:"USD",asOf:tick["asOf"].string,
                              session:tick["session"].string,source:"Streaming · Venue trades",stale:false,previousClose:previous)
            latest[symbol] = QuoteRow(company:row.company,quote:quote)
            changed = true
        }
        if changed {
            quotes = latest
            streamStatus = "Last trade received at " + now.formatted(date:.omitted,time:.standard)
        }
    }
}

extension Store {
    // Public form has a separate, unauthenticated request. Never forward the account token or any session cookies.
    func contact(_ payload:[String:String]) async throws -> String {
        guard snapshot?.demo != true, snapshot?.access.preview == nil,
              let endpoint = URL(string:Configuration.site + "/api/support"),endpoint.scheme == "https",
              let host = endpoint.host else { throw RequestFailure(code:403) }
        var req = URLRequest(url:endpoint,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:65)
        req.httpMethod = "POST"
        req.httpShouldHandleCookies = false
        req.setValue("application/json",forHTTPHeaderField:"Content-Type")
        req.setValue("https://" + host,forHTTPHeaderField:"Origin")
        req.httpBody = try JSONEncoder().encode(payload)
        let (bytes,res) = try await network.data(for:req)
        guard (res as? HTTPURLResponse)?.statusCode == 200,
              let receipt = try? JSONDecoder().decode(Datum.self,from:bytes),
              receipt["saved"].raw as? Bool == true, let id = receipt["reference"].string,
              id == payload["id"] else { throw RequestFailure(code:503) }
        return id
    }
}

// Matches the view document used by web/lib/workspace-preferences.ts.
// Limits are percentage points. An absent limit is different from a zero reserve.
struct WorkspacePreferences: Equatable {
    static let styles = ["Balanced", "Value", "Growth", "Income", "Quality"]
    static let ranges = ["1D", "1W", "1M", "3M", "6M", "1Y", "5Y"]
    static let sorts = ["name", "change", "review", "event"]
    static let signals = ["congressional", "insiders", "institutions", "options", "technicals"]
    static let metrics = ["business", "valuation", "price", "ownership"]

    var style, detail, horizon, chartRange, watchSort: String
    var hiddenSignals, visibleMetrics: [String]
    var concentrationLimit, cashReservePercent, maxLossPercent: Double?

    init(_ source: Datum = .empty) {
        func choice(_ key: String, _ choices: [String], _ fallback: String) -> String {
            guard let value = source[key].string, choices.contains(value) else { return fallback }
            return value
        }
        func selected(_ key: String, _ choices: [String], _ fallback: [String]) -> [String] {
            guard source[key].raw is [Any] else { return fallback }
            let values = Set(source[key].list.compactMap(\.string))
            return choices.filter { values.contains($0) }
        }
        func limit(_ key: String) -> Double? {
            guard let value = source[key].numeric, value <= 100,
                  value > 0 || (key == "cashReservePercent" && value == 0) else { return nil }
            return value
        }
        style = choice("style", Self.styles, "Balanced")
        detail = choice("detail", ["essential", "advanced"], "essential")
        horizon = choice("horizon", ["long", "swing"], "long")
        chartRange = choice("chartRange", Self.ranges, "1Y")
        watchSort = choice("watchSort", Self.sorts, "name")
        hiddenSignals = selected("hiddenSignals", Self.signals, [])
        visibleMetrics = selected("visibleMetrics", Self.metrics, Self.metrics)
        concentrationLimit = limit("concentrationLimit")
        cashReservePercent = limit("cashReservePercent")
        maxLossPercent = limit("maxLossPercent")
    }

    fileprivate var document: [String:Any] {
        func limit(_ value: Double?) -> Any {
            if let value { return value }
            return NSNull()
        }
        return ["style":style, "detail":detail, "horizon":horizon,
                "chartRange":chartRange, "watchSort":watchSort,
                "hiddenSignals":hiddenSignals, "visibleMetrics":visibleMetrics,
                "concentrationLimit":limit(concentrationLimit),
                "cashReservePercent":limit(cashReservePercent), "maxLossPercent":limit(maxLossPercent)]
    }
}

enum PreferenceIssue: LocalizedError {
    case incomplete, conflict
    var errorDescription: String? {
        switch self {
        case .incomplete: return "Couldn’t verify your saved settings. Reload before editing."
        case .conflict: return "Your settings changed on another device. Reload to see the latest choices."
        }
    }
}

extension Store {
    private func fetchPreferences() async throws -> WorkspacePreferences {
        let result: Datum = try await request("documents", ["kind":"view"])
        guard result["documents"].raw is [Any] else { throw PreferenceIssue.incomplete }
        let documents = result["documents"].list
        guard let row = documents.first(where: { $0["key"].string == "workspace-preferences" }) else {
            // A full page may omit an older settings document. Never overwrite it with defaults.
            guard documents.count < 200 else { throw PreferenceIssue.incomplete }
            return WorkspacePreferences()
        }
        let values = row["body"]["preferences"]
        guard values.raw is [String:Any] else { throw PreferenceIssue.incomplete }
        return WorkspacePreferences(values)
    }

    private func queuePreferences() {
        preferenceTask?.cancel()
        preferenceTask = Task { [weak self] in
            guard let self, !Task.isCancelled else { return }
            _ = try? await self.reloadPreferences()
        }
    }

    @discardableResult
    func reloadPreferences() async throws -> WorkspacePreferences {
        guard let active = snapshot else { throw CancellationError() }
        if active.demo { return preferences }
        guard !writing else { throw RequestFailure(code:409) }
        let session = generation
        let loadID = UUID()
        preferenceLoadID = loadID
        let result = try await fetchPreferences()
        try Task.checkCancellation()
        guard session == generation, loadID == preferenceLoadID else { throw CancellationError() }
        if preferences != result { preferences = result }
        return result
    }

    func savePreferences(_ edit: WorkspacePreferences, original: WorkspacePreferences) async throws {
        guard let active = snapshot else { throw CancellationError() }
        guard active.access.preview == nil else { throw RequestFailure(code:423) }
        if active.demo { preferences = edit; return }
        guard signedIn, !busy, !writing else { throw RequestFailure(code:409) }
        let session = generation
        preferenceTask?.cancel()
        preferenceLoadID = UUID()
        writing = true
        defer { writing = false }
        let latest = try await fetchPreferences()
        guard session == generation else { throw CancellationError() }
        if latest != original {
            preferences = latest
            throw PreferenceIssue.conflict
        }
        let body: [String:Any] = ["name":"Workspace preferences", "preferences":edit.document]
        let payload: [String:Any] = ["kind":"view", "key":"workspace-preferences", "body":body]
        let result: SaveResult = try await request("documents", body: JSONSerialization.data(withJSONObject: payload))
        guard session == generation, result.saved else { throw RequestFailure(code:500) }
        preferences = edit
    }
}
