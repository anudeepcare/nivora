import Foundation
import Supabase
import AuthenticationServices
import SwiftUI
import Observation
import Combine
import Security

// Supabase owns session serialization and refresh. A temporary sign-in routes
// session writes to memory, including future refreshes and storage migrations.
// The one-time PKCE verifier must survive a trip to Mail and a cold return.
final class DeviceSessionStorage: AuthLocalStorage, @unchecked Sendable {
    private let mutex = NSLock()
    private let persisted: any AuthLocalStorage
    private var keepSession: Bool
    private var temporary: [String: Data] = [:]
    static let preference = "auryn.rememberSession"

    init(persisted: any AuthLocalStorage, remember: Bool) {
        self.persisted = persisted
        self.keepSession = remember
    }

    func select(remember: Bool, clearSavedSession: () throws -> Void) throws {
        mutex.lock()
        defer { mutex.unlock() }
        // Never switch stores or start a new login on a failed cleanup.
        try clearSavedSession()
        temporary.removeAll()
        keepSession = remember
    }

    func store(key: String, value: Data) throws {
        mutex.lock()
        defer { mutex.unlock() }
        if keepSession || key.hasSuffix("-code-verifier") {
            try persisted.store(key: key, value: value)
        } else {
            temporary[key] = value
        }
    }

    func retrieve(key: String) throws -> Data? {
        mutex.lock()
        defer { mutex.unlock() }
        if keepSession || key.hasSuffix("-code-verifier") { return try persisted.retrieve(key: key) }
        return temporary[key]
    }

    func remove(key: String) throws {
        mutex.lock()
        defer { mutex.unlock() }
        temporary.removeValue(forKey: key)
        if keepSession || key.hasSuffix("-code-verifier") { try persisted.remove(key: key) }
    }
}


// A build identity is independent of its signing environment. A debug build
// of Production and a TestFlight build of Staging must not swap databases.
struct DeploymentIdentity: Decodable, Equatable, Sendable {
    let environment: String
    let projectRef: String
    let bundleId: String
    let contract: Int

    var isLiveStaging: Bool { environment == "staging-live" }
    var isStaging: Bool { environment == "staging" || isLiveStaging }
    var needsStagingProbe: Bool { isStaging }
    var host: String { needsStagingProbe ? "staging.auryninvest.com" : "www.auryninvest.com" }
    var valid: Bool {
        guard contract == 1,
              projectRef.utf8.count == 20,
              projectRef.utf8.allSatisfy({ (97...122).contains($0) || (48...57).contains($0) })
        else { return false }
        switch environment {
        case "production":
            return bundleId == "com.auryninvest.companion" && projectRef == "simulatorplaceholder"
        case "staging-live":
            return bundleId == "com.auryninvest.companion.staging" && projectRef == "simulatorplaceholder"
        case "staging":
            return bundleId == "com.auryninvest.companion.staging" && projectRef != "simulatorplaceholder"
        default: return false
        }
    }
    func matches(_ data: Data) -> Bool {
        valid && (try? JSONDecoder().decode(Self.self, from: data)) == self
    }
    func allows(host: String, key: String) -> Bool {
        valid && host == self.host && key.hasPrefix("sb_publishable_") && key.utf8.count > 20
    }
}

enum Configuration {
    private static func value(_ key: String) -> String {
        Bundle.main.object(forInfoDictionaryKey: "Auryn" + key) as? String ?? ""
    }
    static let identity = DeploymentIdentity(environment: value("Environment"), projectRef: value("ProjectRef"),
                                              bundleId: Bundle.main.bundleIdentifier ?? "", contract: 1)
    static let publishableKey = "https://example.invalid"
    static let ready = identity.allows(host: value("APIHost"), key: publishableKey)
    static let supabaseURL = "https://example.invalid"
    static let site = "https://example.invalid"
    static let redirect = URL(string: (identity.valid ? identity.bundleId : "invalid.auryn") + "://auth/callback")!
    // Keep Native 10's Keychain namespace for established accounts. A missing
    // preference allows restoration of those sessions only. A fresh login opts in.
    static let sessionStorage = DeviceSessionStorage(
        persisted: KeychainLocalStorage(),
        remember: UserDefaults.standard.object(forKey: DeviceSessionStorage.preference) as? Bool ?? true
    )

    static func chooseSession(remember: Bool) throws {
        guard let host = URL(string: supabaseURL)?.host,
              let project = host.split(separator: ".").first else { throw RequestFailure(code: 422) }
        try sessionStorage.select(remember: remember) {
            // The two Supabase Swift 2.55.9 session keys, scoped to this app.
            // A missing token on a clean install is a successful cleanup.
            for account in ["sb-\(project)-auth-token", "supabase.session"] {
                let query: [String: Any] = [
                    kSecClass as String: kSecClassGenericPassword,
                    kSecAttrService as String: "supabase.gotrue.swift",
                    kSecAttrAccount as String: account
                ]
                let status = SecItemDelete(query as CFDictionary)
                guard status == errSecSuccess || status == errSecItemNotFound else {
                    throw RequestFailure(code: 503)
                }
            }
        }
        UserDefaults.standard.set(remember, forKey: DeviceSessionStorage.preference)
    }

    static var client: SupabaseClient? {
        guard let address = URL(string: supabaseURL), address.scheme == "https",
              address.host != nil, publishableKey.hasPrefix("sb_publishable_"),
              let base = URL(string: site), base.scheme == "https", base.host != nil else { return nil }
        // A cached session is a restoration hint. refresh() awaits auth.session
        // and checks the account before exposing any private workspace data.
        return SupabaseClient(
            supabaseURL: address,
            supabaseKey: publishableKey,
            options: .init(auth: .init(
                storage: sessionStorage,
                flowType: .pkce,
                emitLocalSessionAsInitialSession: true
            ))
        )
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
    let symbols: [String]
    let received = Date()

    init(access: Access, workspace: Workspace, demo: Bool) {
        self.access = access
        self.workspace = workspace
        self.demo = demo
        // Keep held symbols first. Both lists are immutable until the next snapshot.
        var seen = Set<String>()
        let owned = workspace.positions.filter { $0.assetType != "cash" }.map(\.symbol)
        symbols = (owned + workspace.watchlist.map(\.symbol)).filter { seen.insert($0).inserted && validTicker($0) }
    }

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

// SwiftUI observes the values it actually reads. A stream heartbeat, a refreshed
// watchlist and a trade on an unrelated symbol must not redraw the entire app.
@MainActor @Observable final class LiveQuoteBook {
    @MainActor @Observable final class Reading {
        var row: QuoteRow?
        init(_ row: QuoteRow?) { self.row = row }
    }

    private(set) var rows: [String: QuoteRow] = [:]
    @ObservationIgnored private var readings: [String: Reading] = [:]
    var updating = false
    var message: String?
    enum StreamState: Equatable {
        case waiting, receiving, reconnecting, unavailable
    }
    // These are local receipt times only. A retry, heartbeat or an unchanged
    // snapshot must never advance the trade's own timestamp.
    var status: StreamState = .waiting
    var receivedAt: Date?
    var checkedAt: Date?

    // Scope a searched instrument to its visible research detail. It never
    // enters the saved price map or changes any portfolio total.
    @ObservationIgnored private var detailID: UUID?
    private(set) var focus: String?
    private var focusedPrice: QuoteRow?

    func select(_ symbol: String, id: UUID, seed: QuoteRow?) {
        let prior = focus == symbol ? focusedPrice : nil
        detailID = id
        if focus != symbol { focus = symbol }
        focusedPrice = QuoteSelection.preferred(prior, seed, for: symbol)
    }
    func deselect(_ id: UUID? = nil) {
        guard id == nil || detailID == id else { return }
        detailID = nil
        focus = nil
        focusedPrice = nil
    }
    func updateFocus(_ row: QuoteRow, symbol: String) {
        guard focus == symbol else { return }
        if let best = QuoteSelection.preferred(focusedPrice, row, for: symbol), best != focusedPrice {
            focusedPrice = best
        }
    }
    func research(_ symbol: String) -> QuoteRow? {
        let saved = quote(for: symbol)
        guard focus == symbol else { return saved }
        return QuoteSelection.preferred(saved, focusedPrice, for: symbol)
    }
    func streamList(_ saved: [String]) -> [String] {
        var list = Array(saved.prefix(30))
        if let focus, !list.contains(focus) {
            if list.count == 30 { list.removeLast() }
            list.append(focus)
        }
        return list
    }

    func quote(for symbol: String) -> QuoteRow? {
        // A waiting row should wake only when its own price arrives.
        if let reading = readings[symbol] { return reading.row }
        let slot = Reading(nil)
        readings[symbol] = slot
        return slot.row
    }

    @discardableResult func install(_ next: [String: QuoteRow], changed: Set<String>? = nil) -> Bool {
        let symbols = changed ?? Set(rows.keys).union(next.keys)
        var updated = false
        for symbol in symbols where next[symbol] != rows[symbol] {
            updated = true
            let value = next[symbol]
            if let reading = readings[symbol] {
                reading.row = value
                if value == nil { readings.removeValue(forKey: symbol) }
            } else if let value {
                readings[symbol] = Reading(value)
            }
        }
        if updated { rows = next }
        return updated
    }
}

// Observation follows the accessed symbol, including the initial empty slot.
// Keep the dictionary itself unobserved. Replacing a batch of quotes, Pace
// results or logos must not refresh the application shell.
@MainActor @Observable final class SymbolReading<Value> {
    var value: Value?
}

@MainActor final class SymbolReadings<Value> {
    private var slots: [String: SymbolReading<Value>] = [:]

    subscript(symbol: String) -> Value? {
        get {
            if let slot = slots[symbol] { return slot.value }
            let slot = SymbolReading<Value>()
            slots[symbol] = slot
            return slot.value
        }
        set {
            if let slot = slots[symbol] {
                if newValue != nil || slot.value != nil { slot.value = newValue }
            } else if let newValue {
                let slot = SymbolReading<Value>()
                slot.value = newValue
                slots[symbol] = slot
            }
        }
    }

    func removeAll() {
        let old = slots
        slots.removeAll(keepingCapacity: false)
        for slot in old.values { slot.value = nil }
    }
}

// A request in flight only changes controls which depend on that operation.
// Broadcasting both flags through Store would redraw every mounted report.
@MainActor @Observable final class WorkspaceActivity {
    var busy = false
    var writing = false
}

// The same symbol can arrive from a report, a saved-company batch, or a
// direct quote. Compare observation times, never response arrival order.
enum QuoteSelection {
    static func accepts(_ row: QuoteRow?, for symbol: String) -> Bool {
        guard let row, row.company?.symbol == symbol, row.date != nil else { return false }
        return row.price != nil
    }

    static func preferred(_ current: QuoteRow?, _ incoming: QuoteRow?, for symbol: String) -> QuoteRow? {
        let valid = accepts(current, for: symbol) ? current : nil
        guard let incoming, accepts(incoming, for: symbol), let stamp = incoming.date else { return valid }
        guard let valid, let prior = valid.date else { return incoming }
        if valid.supersedesSnapshot(incoming) { return valid }
        if incoming.supersedesSnapshot(valid) { return incoming }
        if stamp != prior { return stamp > prior ? incoming : valid }
        if valid.price == incoming.price, valid.quote?.source == incoming.quote?.source,
           let older = valid.quote, var next = incoming.quote, older.session == next.session,
           !(older.stale != true && next.stale == true) {
            next.previousClose = next.previousClose ?? older.previousClose
            next.sessionClose = next.sessionClose ?? older.sessionClose
            if next.changePct != nil || older.changePct == nil || next.previousClose != nil {
                return QuoteRow(company: incoming.company, quote: next)
            }
        }
        // Preserve the direct price and its day comparison when a report
        // repeats the same observation with less detail.
        if valid.quote?.stale != true && incoming.quote?.stale == true { return valid }
        if valid.quote?.stale == true && incoming.quote?.stale != true { return incoming }
        if valid.dayMove(symbol: symbol) == nil && incoming.dayMove(symbol: symbol) != nil { return incoming }
        return valid
    }

    // Share the exchange calendar with session labels. Changing the display
    // zone must never change the polling schedule.
    static func interval(for symbols: [String], at now: Date = Date()) -> TimeInterval {
        if symbols.contains(where: { $0.hasSuffix("/USD") }) { return 120 }
        return QuoteRow.scheduledTrading(at: now) ? 120 : 900
    }

    // Wake on the actual deadline after a resume or a manual check. Recheck
    // the market window at least once a minute while in the foreground.
    static func nextCheck(for symbols: [String], since attempt: Date?, at now: Date) -> TimeInterval {
        guard let attempt, now >= attempt else { return 0 }
        let remaining = interval(for: symbols, at: now) - now.timeIntervalSince(attempt)
        return max(0, min(60, remaining))
    }
}

// Stream frames can arrive during a drag. Decode and validate the batch on
// a serial actor, then merge it against the newest quotes on the main actor.
private actor PriceStreamDecoder {
    struct Tick: Sendable {
        let symbol: String
        let price: Double
        let change: Double?
        let stamp: String
        let date: Date
        let session: String?

        func isRecent(at now: Date) -> Bool {
            price.isFinite && price > 0 && (-10.0...120.0).contains(now.timeIntervalSince(date))
        }

        func applying(to current: QuoteRow?, now: Date, calendar: Calendar) -> QuoteRow? {
            guard let current, current.company?.symbol == symbol, current.quote?.currency == "USD",
                  isRecent(at: now) else { return nil }
            let same = (current.sessionMarker() == nil || current.quote?.asOf?.count == 10) && (current.date.map { calendar.isDate($0, inSameDayAs: date) } ?? false)
            let previous = same ? current.quote?.previousClose : current.priorClose(for: date)
            var movement: Double?
            if symbol.contains("/") { movement = change }
            else if let previous, previous > 0, price > previous / 2, price < previous * 2 { movement = (price / previous - 1) * 100 }
            let after = session?.lowercased().contains("after-hours") == true
            let close = same && after ? current.confirmedClose : nil
            let quote = Quote(price: price, changePct: movement, currency: "USD", asOf: stamp,
                              session: session, source: "Streaming · Venue trades", stale: false, previousClose: previous, sessionClose: close)
            let result = QuoteRow(company: current.company, quote: quote)
            return date > (current.date ?? .distantPast) || result.supersedesSnapshot(current) ? result : nil
        }
    }

    struct Frame: Sendable {
        var ticks: [Tick] = []
        var reconnecting = false
    }

    func frame(_ line: String, allowed: Set<String>) throws -> Frame {
        try Task.checkCancellation()
        guard line.hasPrefix("data: "), line.utf8.count < 65536,
              let object = try? JSONSerialization.jsonObject(with: Data(line.dropFirst(6).utf8)) else { return Frame() }
        let payload = Datum(object)
        if payload["status"].string == "unavailable" { throw URLError(.resourceUnavailable) }
        if payload["type"].string == "status", payload["status"].string == "reconnecting" {
            return Frame(reconnecting: true)
        }
        guard payload["type"].string == "prices" else { return Frame() }
        let ticks = payload["ticks"].list.compactMap { tick -> Tick? in
            guard let symbol = tick["symbol"].string, allowed.contains(symbol),
                  let price = tick["price"].numeric, price > 0, let stamp = tick["asOf"].string,
                  let date = parseStamp(stamp) else { return nil }
            return Tick(symbol: symbol, price: price, change: tick["changePct"].numeric,
                        stamp: stamp, date: date, session: tick["session"].string)
        }
        return Frame(ticks: ticks)
    }
}

// A sample contains up to five years of immutable prices. Decode each symbol
// once, off the main actor, even when a chart and a saved row open together.
private actor ExamplePrices {
    static let shared = ExamplePrices()
    private var prices: [String: [PriceHistory.Point]] = [:]
    private var months: [String: [PriceHistory.Point]] = [:]

    func bars(_ symbol: String, range: String) -> [PriceHistory.Point]? {
        if range == "1M", let ready = months[symbol] { return ready }
        guard let history = prices[symbol] ?? Datum.examples[symbol]["history"].decode([PriceHistory.Point].self)
        else { return nil }
        prices[symbol] = history
        guard range == "1M" else { return history }
        // Use the exact trading dates on the welcome screen. A fixed number
        // of sessions can reverse the direction of the monthly return.
        let month = SampleMonth.catalog.first { $0.id == symbol }
        let dates = Set(month?.points.map { $0.day } ?? [])
        let result = history.filter { dates.contains($0.time) }
        months[symbol] = result
        return result
    }
}

@MainActor final class Store: ObservableObject {
    @Published private(set) var preferences = WorkspacePreferences()
    private var preferenceTask: Task<Void, Never>?
    private var preferenceLoadID = UUID()
    @Published private(set) var snapshot: Snapshot?
    @Published private(set) var exampleSymbol: String?
    @Published private(set) var exampleLens: Lens = .pace
    private let activity = WorkspaceActivity()
    private(set) var busy: Bool {
        get { activity.busy }
        set { if activity.busy != newValue { activity.busy = newValue } }
    }
    @Published private(set) var issue: String?
    @Published private(set) var signedIn = false
    @Published private(set) var entry = EntryMode.login
    @Published private(set) var showGoogle = true
    @Published private(set) var showX = true
    @Published private(set) var notice: String?
    private var awaitingEmail = ""
    private let pendingKey = "auryn.email.intent"
    private var auth = Configuration.client
    private var pendingEnvironmentCallback: URL?
    @Published var rememberMe = UserDefaults.standard.bool(forKey: DeviceSessionStorage.preference)
    var hasPrivateSession: Bool { signedIn || auth?.auth.currentSession != nil }

    // Change storage only before an unsigned user's first request, never in
    // the middle of verification, an OAuth redirect, or a token refresh.
    private func prepareLogin() -> Bool {
        guard configured, !hasPrivateSession else {
            issue = "A session is already open. Reopen AURYN to continue."
            return false
        }
        do {
            try Configuration.chooseSession(remember: rememberMe)
            return true
        } catch {
            issue = "AURYN couldn’t prepare secure storage. Unlock this device and try again."
            return false
        }
    }
    private let network = URLSession(configuration: .ephemeral, delegate: NoRedirect(), delegateQueue: nil)
    var configured: Bool { auth != nil && (environmentVerified || Configuration.identity.isLiveStaging) }
    @Published private(set) var environmentVerified = !Configuration.identity.needsStagingProbe

    // The live preview authenticates directly against the fixed Supabase project.
    // Verify the API separately before sending any workspace token.
    // Production's fixed identity remains compatible with an earlier production API.
    @Published private(set) var verificationIssue = "AURYN couldn’t start sign-in. Please try again."
    private func checkStaging() async -> Bool {
        guard Configuration.ready, Configuration.identity.needsStagingProbe else { return false }
        let endpoint = siteURL("/api/environment")
        for attempt in 0..<2 {
            if Task.isCancelled { return false }
            var request = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalCacheData,
                                     timeoutInterval: attempt == 0 ? 10 : 18)
            request.setValue("application/json", forHTTPHeaderField: "Accept")
            do {
                let (data, response) = try await network.data(for: request)
                guard let http = response as? HTTPURLResponse, http.url == endpoint else {
                    verificationIssue = "AURYN received an unexpected server address."
                    return false
                }
                if http.statusCode == 200 {
                    guard data.count < 2048, Configuration.identity.matches(data) else {
                        verificationIssue = "The server identity doesn’t match this app. Sign-in was paused to protect your account."
                        return false
                    }
                    return !Task.isCancelled
                }
                verificationIssue = "AURYN couldn’t verify access (HTTP \(http.statusCode))."
                guard [408, 500, 502, 503, 504].contains(http.statusCode) else { return false }
            } catch let error as URLError {
                switch error.code {
                case .notConnectedToInternet:
                    verificationIssue = "Your device is offline. Reconnect and try again."
                    return false
                case .timedOut, .networkConnectionLost, .cannotConnectToHost, .cannotFindHost, .dnsLookupFailed:
                    verificationIssue = "The server didn’t respond (network error \(error.errorCode)). Try again."
                default:
                    verificationIssue = "Server connection failed (network error \(error.errorCode))."
                    return false
                }
            } catch {
                verificationIssue = "The connection was interrupted. Please try again."
                return false
            }
            if attempt == 0 { try? await Task.sleep(nanoseconds: 400_000_000) }
        }
        return false
    }
    var notificationOwner: String? { simulationOwner }
    var simulationOwner: String? {
        guard signedIn, let snapshot, !snapshot.demo, snapshot.access.preview == nil else { return nil }
        return auth?.auth.currentSession?.user.id.uuidString
    }


    private let market = LiveQuoteBook()
    private var waitingTicks = [String: PriceStreamDecoder.Tick]()
    private var streamAttempts = [Date]()
    private static let tradingCalendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "America/New_York") ?? .gmt
        return c
    }()

    func streamList(_ saved: [String]) -> [String] { market.streamList(saved) }
    func researchPrice(_ symbol: String) -> QuoteRow? { market.research(symbol) }
    func selectQuote(_ symbol: String, id: UUID, seed: QuoteRow?) {
        guard snapshot?.marketEnabled == true, validTicker(symbol) else { return }
        market.select(symbol, id: id, seed: seed)
    }
    func deselectQuote(_ id: UUID) { market.deselect(id) }
    private func applyingWaitingTick(_ row: QuoteRow, symbol: String) -> QuoteRow {
        guard let tick = waitingTicks.removeValue(forKey: symbol) else { return row }
        return tick.applying(to: row, now: Date(), calendar: Self.tradingCalendar) ?? row
    }
    let quoteUpdates = PassthroughSubject<Void, Never>()
    var quotes: [String: QuoteRow] { market.rows }
    func quote(for symbol: String) -> QuoteRow? { market.quote(for: symbol) }

    private func publishPrices(_ next: [String: QuoteRow], changed: Set<String>? = nil) {
        if market.install(next, changed: changed) { quoteUpdates.send() }
    }

    private(set) var updatingPrices: Bool {
        get { market.updating }
        set { if newValue != market.updating { market.updating = newValue } }
    }
    private(set) var priceMessage: String? {
        get { market.message }
        set { if newValue != market.message { market.message = newValue } }
    }
    private(set) var writing: Bool {
        get { activity.writing }
        set { if activity.writing != newValue { activity.writing = newValue } }
    }
    @Published private(set) var starting = true
    private var interruptedOpen = false
    private var quoteTask: Task<Void, Never>?
    @Published var askPermissionSession: UUID?
    private(set) var generation = UUID()
    let logos = CompanyLogoCache()
    var lastStreamReceipt: Date? { market.receivedAt }
    var lastSavedCheck: Date? { market.checkedAt }
    private(set) var streamStatus: LiveQuoteBook.StreamState {
        get { market.status }
        set { if newValue != market.status { market.status = newValue } }
    }
    private var requestedMarks = Set<String>()
    private var pendingMarks: [String] = []
    private var markRetry: [String:Date] = [:]
    private var markRequests: [Date] = []
    private var markTask: Task<Void, Never>?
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
                if ResearchCopy.unavailable(answer) == nil,
                   ReportIdentity.accepts(answer, path: path, query: query) {
                    if self.recentReports[key] == nil, self.recentReports.count >= 16, let first = self.recentReports.min(by: { $0.value.0 < $1.value.0 }) {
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
    let paceRows = SymbolReadings<(Date, Datum)>()
    var researchCache: [String: CompanyStudy] = [:]
    var researchTasks: [String: Task<CompanyStudy, Error>] = [:]
    private var quoteRun = UUID()
    private var lastQuotes: Date?
    private var lastQuoteAttempt: Date?
    private var quoteSymbols: [String] = []
    private var histories: [String: (Date, PriceHistory)] = [:]

    // Derived windows can be reused only while the original series is valid.
    // A read must never restart the 120 second freshness interval.
    func historyStamp(symbol: String, range: String) -> Date? {
        if snapshot?.demo == true { return snapshot?.received }
        guard let active = snapshot, active.marketEnabled,
              range != "5Y" || active.access.features.longHistory == true,
              let stamp = histories[symbol + "|" + range]?.0,
              (0..<120).contains(Date().timeIntervalSince(stamp)) else { return nil }
        return stamp
    }

    func history(symbol: String, range: String, force: Bool) async throws -> PriceHistory {
        try Task.checkCancellation()
        if snapshot?.demo == true, let bars = await ExamplePrices.shared.bars(symbol, range: range) {
            try Task.checkCancellation()
            if range == "YTD", let year = bars.last?.time.prefix(4) {
                return PriceHistory(candles: bars.filter { $0.time.prefix(4) == year },range: range,source:"Illustrative daily closes")
            }
            let counts = ["1D": 2, "1W": 5, "3M": 63, "6M": 126, "1Y": 252, "5Y": 1260]
            return PriceHistory(candles: Array(bars.suffix(counts[range] ?? bars.count)), range: range, source: "Illustrative daily closes")
        }
        guard let active = snapshot, active.marketEnabled,
              range != "5Y" || active.access.features.longHistory == true else {
            throw RequestFailure(code: 403)
        }
        let key = symbol + "|" + range
        if !force, historyStamp(symbol: symbol, range: range) != nil, let (_, result) = histories[key] {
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

    private func send<T: Decodable & Sendable>(_ path: String, token: String,
                                    query: [String: String] = [:], body: Data? = nil, plan: String? = nil) async throws -> T {
        guard environmentVerified, var url = URLComponents(string: Configuration.site), url.scheme == "https",
              url.host != nil, !path.contains(".."), !path.contains("?") else { throw URLError(.badURL) }
        // Both live apps share one authenticated delivery service and scheduler.
        if path == "notifications" && Configuration.identity.isLiveStaging {
            guard Configuration.ready else { throw URLError(.badURL) }
            url.host = "www.auryninvest.com"
        }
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
        if path == "notifications" { req.timeoutInterval = 8 }
        if body == nil && (path == "access" || path == "workspace") { req.timeoutInterval = 12 }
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
        if http.statusCode == 404, path.hasPrefix("valuation/"),
           let payload = try? JSONDecoder().decode([String:String].self, from: data),
           payload["error"] == "No stored valuation is available for this symbol yet." {
            throw MissingValuation()
        }
        guard http.statusCode == 200 else { throw RequestFailure(code: http.statusCode) }
        return try await decodePayload(data)
    }

    func request<T: Decodable & Sendable>(_ path: String, _ query: [String: String] = [:], body: Data? = nil) async throws -> T {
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

    func sample() { startSample(at: nil) }

    func exploreExample(_ symbol: String, lens: Lens = .pace) {
        startSample(at: symbol, lens: lens)
    }

    private func startSample(at symbol: String?, lens: Lens = .pace) {
        guard !busy, !hasPrivateSession, snapshot == nil,
              entry == .login || entry == .signup else { return }
        let demo = Snapshot.example
        if let symbol {
            // Restrict the public route to the six names in the bundled workspace.
            guard demo.symbols.contains(symbol) else { return }
            let example = Datum.examples[symbol]
            guard example["demo"].raw as? Bool == true,
                  example["company"]["symbol"].string == symbol else { return }
        }
        issue = nil
        let examples: [String: QuoteRow] = Dictionary(uniqueKeysWithValues: demo.symbols.compactMap { symbol -> (String, QuoteRow)? in
            let data = Datum.examples[symbol]
            let row = QuoteRow(company: data["company"].decode(Company.self), quote: data["quote"].decode(Quote.self))
            guard row.company != nil || row.quote != nil else { return nil }
            return (symbol, row)
        })
        publishPrices(examples)
        exampleLens = lens == .atlas ? .atlas : .pace
        exampleSymbol = symbol
        snapshot = demo
    }

    func showDemoWorkspace() {
        guard snapshot?.demo == true else { return }
        exampleSymbol = nil
        exampleLens = .pace
    }

    func closeDemo() {
        guard snapshot?.demo == true, !hasPrivateSession else { return }
        reset()
        clearIntent()
        issue = nil
    }

    func retryStaging() async {
        guard Configuration.identity.needsStagingProbe, Configuration.ready,
              !starting, !environmentVerified, !signedIn else { return }
        starting = true
        auth = Configuration.client
        await restore()
    }

    func restore() async {
        guard starting else {
            if interruptedOpen { await resume() }
            return
        }
        defer { starting = false }
        if !Configuration.identity.isLiveStaging, !environmentVerified, auth != nil {
            environmentVerified = await checkStaging()
            guard environmentVerified else {
                pendingEnvironmentCallback = nil
                auth = nil
                return
            }
        }
        guard let auth, snapshot == nil, !busy else { return }
        let callback = pendingEnvironmentCallback
        pendingEnvironmentCallback = nil
        if let callback, auth.auth.currentSession == nil {
            await receive(callback)
            return
        }
        if let pending = UserDefaults.standard.string(forKey: pendingKey),
           let mode = EntryMode(rawValue: pending), mode.isVerification {
            if auth.auth.currentSession == nil { entry = mode; return }
            if mode == .verifyReset { entry = .newPassword; return }
            clearIntent()
        }
        guard auth.auth.currentSession != nil else { return }
        rememberMe = true
        signedIn = true
        await refresh()
    }

    func signIn(email: String? = nil, password: String = "", useX: Bool = false) async {
        guard let auth, !busy, !signedIn, entry == .login || entry == .signup else { return }
        guard prepareLogin() else { return }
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
            guard auth.auth.currentSession != nil else { throw URLError(.userAuthenticationRequired) }
            clearIntent()
            signedIn = true
        } catch {
            issue = email == nil ? "Sign-in didn’t finish. Try again or use email." : "Check your email and password. If you just registered, confirm your email first."

        }
        busy = false
        if signedIn { await refresh() }
    }

    func resume() async {
        guard !starting, signedIn, snapshot != nil || interruptedOpen else { return }
        if let loaded = snapshot?.received, Date().timeIntervalSince(loaded) < 60 { return }
        await refresh(forcePrices: false)
    }

    // Retry only the interrupted, idempotent read. Never replay writes, denials or rate limits.
    private func openingRead<T: Decodable & Sendable>(_ path: String, token: String, epoch: UUID) async throws -> T {
        do {
            return try await send(path, token: token)
        } catch {
            guard snapshot == nil, WorkspaceRecovery.retryable(error) else { throw error }
            try await Task.sleep(nanoseconds: 350_000_000)
            guard generation == epoch, signedIn else { throw CancellationError() }
            return try await send(path, token: token)
        }
    }

    func refresh(forcePrices: Bool = true) async {
        guard let auth, signedIn, !busy, !writing, snapshot?.demo != true else { return }
        let epoch = generation
        interruptedOpen = false
        busy = true
        if issue != nil { issue = nil }
        defer { busy = false }
        do {
            let session = try await auth.auth.session
            try Task.checkCancellation()
            guard signedIn, epoch == generation else { return }
            if !environmentVerified {
                let verified = await checkStaging()
                try Task.checkCancellation()
                guard signedIn, epoch == generation, auth.auth.currentSession?.user.id == session.user.id else { return }
                guard verified else {
                    issue = "You’re signed in. " + verificationIssue
                    return
                }
                environmentVerified = true
            }
            async let access: Access = openingRead("access", token: session.accessToken, epoch: epoch)
            async let workspace: Workspace = openingRead("workspace", token: session.accessToken, epoch: epoch)
            let (rights, saved) = try await (access, workspace)
            try Task.checkCancellation()
            guard signedIn, epoch == generation else { return }
            guard auth.auth.currentSession?.user.id == session.user.id else { throw RequestFailure(code: 401) }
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
            publishPrices(quotes.filter { wanted.contains($0.key) })
            let recent = lastQuotes.map { Date().timeIntervalSince($0) < 180 } ?? false
            if (!updatingPrices || symbols != quoteSymbols) && (forcePrices || !recent || symbols != quoteSymbols) {
                queuePrices(symbols)
            }
        } catch {
            guard signedIn, epoch == generation else { return }
            if error is CancellationError || (error as? URLError)?.code == .cancelled {
                if snapshot == nil {
                    interruptedOpen = true
                    issue = "Loading was interrupted. Try again to reopen your workspace."
                }
                return
            }
            if snapshot != nil, let networkError = error as? URLError,
               [.timedOut, .notConnectedToInternet, .cannotConnectToHost, .networkConnectionLost,
                .cannotFindHost, .dnsLookupFailed].contains(networkError.code) {
                issue = "Offline · Showing the last saved view. Tap Retry to refresh."
            } else {
                reset()
                issue = WorkspaceRecovery.message(error)
            }
        }
    }

    private func reset() {
        interruptedOpen = false
        preferenceTask?.cancel()
        preferenceTask = nil
        preferenceLoadID = UUID()
        preferences = WorkspacePreferences()
        generation = UUID()
        clearPrices()
        snapshot = nil
        exampleSymbol = nil
        exampleLens = .pace
    }

    private func clearPrices() {
        feedCache.removeAll()
        recentReports.removeAll()
        inFlightReports.values.forEach { $0.cancel() }
        inFlightReports.removeAll()
        markTask?.cancel()
        markTask = nil
        logos.clearRemote()
        requestedMarks.removeAll()
        pendingMarks.removeAll()
        markRetry.removeAll()
        markRequests.removeAll()
        streamStatus = .waiting
        market.receivedAt = nil
        market.checkedAt = nil
        market.deselect()
        waitingTicks.removeAll()
        streamAttempts.removeAll()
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
        publishPrices([:])
        priceMessage = nil
        updatingPrices = false
        lastQuotes = nil
        lastQuoteAttempt = nil
    }

    func reloadPrices() {
        guard let active = snapshot, active.marketEnabled, !updatingPrices else { return }
        queuePrices(active.symbols)
    }

    // This task is scoped to the foreground workspace. Check the elapsed
    // interval after a resume and on each minute, without rebuilding the
    // account, preferences, or report cache to refresh just the prices.
    func keepPricesCurrent(_ symbols: [String]) async {
        let session = generation
        while !Task.isCancelled && session == generation && signedIn,
              let active = snapshot, active.marketEnabled, active.symbols == symbols, !symbols.isEmpty {
            var delay = QuoteSelection.nextCheck(for: symbols, since: lastQuoteAttempt, at: Date())
            if delay == 0 {
                if !updatingPrices, !busy, !writing {
                    queuePrices(symbols)
                    delay = 60
                } else {
                    // Revisit a blocked deadline soon without overlapping requests.
                    delay = 10
                }
            }
            do { try await Task.sleep(for: .seconds(max(1, delay))) } catch { return }
        }
    }

    // Propagate a newer research observation to the same saved holding.
    // Searching for a stock must never add it to the workspace.
    func adoptQuote(_ incoming: QuoteRow, for symbol: String) {
        guard let active = snapshot, active.marketEnabled,
              let valid = QuoteSelection.preferred(quotes[symbol], incoming, for: symbol) else { return }
        let chosen = applyingWaitingTick(valid, symbol: symbol)
        guard active.symbols.contains(symbol) else {
            market.updateFocus(chosen, symbol: symbol)
            return
        }
        guard chosen != quotes[symbol] else { return }
        var next = quotes
        next[symbol] = chosen
        publishPrices(next, changed: [symbol])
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
            batch.rows = try await request("quotes", ["symbols": symbols.joined(separator: ","), "sessions": "1"])
        } catch let failure as RequestFailure {
            batch.stop = [401, 403, 429].contains(failure.code)
        } catch { batch.stop = true }
        return batch
    }

    private func queuePrices(_ symbols: [String]) {
        let run = UUID()
        quoteTask?.cancel()
        quoteRun = run
        if quoteSymbols != symbols { market.checkedAt = nil }
        quoteSymbols = symbols
        lastQuoteAttempt = Date()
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
                    var changes = Set<String>()
                    for symbol in batch.symbols {
                        guard let incoming = batch.rows[symbol], QuoteSelection.accepts(incoming, for: symbol),
                              let best = QuoteSelection.preferred(result[symbol], incoming, for: symbol) else { continue }
                        let chosen = self.applyingWaitingTick(best, symbol: symbol)
                        if chosen != result[symbol] {
                            changes.insert(symbol)
                            result[symbol] = chosen
                        }
                        missed -= 1
                    }
                    if !changes.isEmpty { self.publishPrices(result, changed: changes) }
                    halted = halted || batch.stop
                    if !halted && next < batches.count {
                        let names = batches[next]
                        workers.addTask { await self.fetchQuotes(names, run: run) }
                        next += 1
                    }
                }
            }
            guard self.quoteRun == run else { return }
            let completed = Date()
            self.lastQuotes = missed == 0 ? completed : nil
            if missed == 0 { self.market.checkedAt = completed }
            self.priceMessage = missed == 0 ? nil : "\(missed) quotes couldn’t refresh. Prior prices may still appear."
            self.updatingPrices = false
        }
    }

    func leave() async {
        guard !busy, !writing else { return }
        let prior = auth?.auth.currentSession
        let device = DeviceAlerts.shared.disconnect(account: prior?.user.id.uuidString)
        reset()
        issue = nil
        guard hasPrivateSession, let auth else { clearIntent(); return }
        busy = true
        defer { busy = false }
        // Local delivery is disabled before the network request, even offline.
        if let device, let prior,
           let body = try? JSONSerialization.data(withJSONObject: ["op":"remove","id":device]) {
            let _: DeliveryStatus? = try? await send("notifications", token: prior.accessToken, body: body)
        }
        // A local logout may finish before an offline server call fails.
        try? await auth.auth.signOut(scope: .local)
        do {
            try Configuration.chooseSession(remember: false)
            guard auth.auth.currentSession == nil else { throw RequestFailure(code: 409) }
            clearIntent()
            signedIn = false
            UserDefaults.standard.set(rememberMe, forKey: DeviceSessionStorage.preference)
        } catch {
            issue = "Couldn’t clear the saved session. Retry sign out."
        }
    }
}

private func decodePayload<T: Decodable & Sendable>(_ data: Data) async throws -> T {
    if T.self == Datum.self, let result = Datum(try JSONSerialization.jsonObject(with: data)) as? T { return result }
    return try JSONDecoder().decode(T.self, from: data)
}

struct MissingValuation: Error {}

struct RequestFailure: Error {
    let code: Int
}

enum WorkspaceRecovery {
    static func retryable(_ error: Error) -> Bool {
        if let failure = error as? RequestFailure { return [502, 503, 504].contains(failure.code) }
        guard let url = error as? URLError else { return false }
        return [.networkConnectionLost, .cannotConnectToHost].contains(url.code)
    }

    static func message(_ error: Error) -> String {
        if let failure = error as? RequestFailure {
            switch failure.code {
            case 401: return "Your session expired. Sign out, then sign in again."
            case 403: return "This account doesn’t have workspace access. Check your account or sign out to switch."
            case 429: return "Too many requests. Wait a few minutes before trying again."
            case 500...599: return "AURYN is temporarily unavailable. Try again in a moment."
            default: break
            }
        }
        if let url = error as? URLError {
            if url.code == .timedOut { return "The connection timed out. Check your network and try again." }
            if url.code == .notConnectedToInternet { return "You’re offline. Reconnect to load your saved research." }
            return "Couldn’t reach AURYN. Check your connection and try again."
        }
        return "AURYN couldn’t verify your workspace. Try again or sign in with another account."
    }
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
        if !entry.isVerification && !prepareLogin() { return }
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
                if case .session = result {
                    guard auth.auth.currentSession != nil else { throw URLError(.userAuthenticationRequired) }
                    signedIn = true
                }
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
        guard !hasPrivateSession, entry != .newPassword, snapshot == nil, !busy,
              url.scheme == Configuration.redirect.scheme,
              url.host == "auth", url.path == "/callback", url.port == nil, url.user == nil, url.password == nil,
              url.fragment == nil, let pending = UserDefaults.standard.string(forKey: pendingKey),
              let mode = EntryMode(rawValue: pending), mode.isVerification else { return }
        entry = mode
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              let code = parts.queryItems?.first(where: { $0.name == "code" })?.value, !code.isEmpty, code.count <= 4096 else {
            issue = "This link can’t be used. Request a fresh email below."
            return
        }
        // Cold-launch links can arrive while the independent test server is being checked.
        if starting && !configured && auth != nil {
            pendingEnvironmentCallback = url
            return
        }
        await verify(email: awaitingEmail, input: "", callback: url)
    }

    func verify(email: String, input: String, callback: URL? = nil) async {
        guard configured, let auth, !busy, entry.isVerification, !signedIn, snapshot == nil else { return }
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
                let custom = (host == siteURL("/").host || (!Configuration.identity.needsStagingProbe && host == "auryninvest.com")) && link.path == "/auth/confirm"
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
            guard auth.auth.currentSession != nil else { throw URLError(.userAuthenticationRequired) }
            clearIntent()
            signedIn = true
        } catch {
            issue = "Choose a different password or start a new reset if your link expired."
        }
        busy = false
        if signedIn { await refresh() }
    }

}

// Only logo views observe arrivals. A batch of twenty images must not
// invalidate the rest of the workspace or rebuild the selected chart.
@MainActor @Observable final class CompanyLogoCache {
    struct Mark {
        let image: UIImage
        let backing: Color

        // Sample once, never while scrolling an already cached row. Premultiplied
        // RGB lets us ignore the invisible pixels around a transparent wordmark.
        init?(_ image: UIImage) {
            guard let source = image.cgImage,
                  let space = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
            let format = CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue
            guard let ctx = CGContext(data: nil, width: 24, height: 24, bitsPerComponent: 8,
                                      bytesPerRow: 96, space: space, bitmapInfo: format),
                  let bytes = ctx.data?.assumingMemoryBound(to: UInt8.self) else { return nil }
            defer { withExtendedLifetime(ctx) {} }
            ctx.setBlendMode(.copy)
            ctx.interpolationQuality = .medium
            ctx.draw(source, in: CGRect(x: 0, y: 0, width: 24, height: 24))
            var alpha = 0
            var luma = 0
            for p in stride(from: 0, to: 24 * 96, by: 4) {
                alpha += Int(bytes[p + 3])
                luma += 21 * Int(bytes[p])
                luma += 72 * Int(bytes[p + 1])
                luma += 7 * Int(bytes[p + 2])
            }
            guard alpha > 0 else { return nil }
            let corners = [0, 23 * 4, 23 * 96, 23 * 96 + 23 * 4]
            let sameEdge = corners.allSatisfy { p in
                bytes[p + 3] == 255 && (0..<3).allSatisfy { c in
                    abs(Int(bytes[p + c]) - Int(bytes[c])) <= 2
                }
            }
            if sameEdge {
                // Extend a flat solid edge (for example SAP blue) to the tile.
                backing = Color(.sRGB, red: Double(bytes[0]) / 255, green: Double(bytes[1]) / 255,
                                blue: Double(bytes[2]) / 255)
            } else if luma > alpha * 62 && alpha < 24 * 24 * 230 {
                // Light marks on transparency, including HIMS and Amazon.
                backing = Color(red: 0.08, green: 0.12, blue: 0.19)
            } else {
                backing = .white
            }
            self.image = image
        }
    }

    @ObservationIgnored private var local: [String:Mark] = [:]
    @ObservationIgnored private var missing = Set<String>()
    private let remote = SymbolReadings<Mark>()
    @ObservationIgnored private var resident = Set<String>()

    func image(for symbol: String) -> Mark? {
        if let mark = local[symbol] { return mark }
        if !missing.contains(symbol), validTicker(symbol) {
            // SOL is an equity. Only the corresponding USD pair uses the coin mark.
            let crypto = ["SOL/USD": "SOL", "DOGE/USD": "DOGE", "XRP/USD": "XRP"]
            let asset = crypto[symbol] ?? (symbol == "GOOG" ? "GOOGL" : symbol)
            let reserved = crypto.values.contains(symbol)
            if !reserved, !asset.contains("/"), let image = UIImage(named: "Company" + asset), let mark = Mark(image) {
                local[symbol] = mark
                return mark
            }
            missing.insert(symbol)
        }
        return remote[symbol]
    }

    func save(_ batch: [String:Mark]) {
        guard !batch.isEmpty else { return }
        for (key, value) in batch {
            if !resident.contains(key), resident.count >= 384, let victim = resident.first {
                resident.remove(victim)
                remote[victim] = nil
            }
            resident.insert(key)
            remote[key] = value
        }
    }

    func clearRemote() {
        remote.removeAll()
        resident.removeAll()
        missing.removeAll()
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

    // Coalesce the initial list and any symbols newly visible in search,
    // research or a screener. A transient logo failure expires on its own.
    func loadVisibleMark(_ name: String) async {
        guard signedIn, snapshot?.marketEnabled == true else { return }
        let sessionID = generation
        await fetchMarks([name])
        // This work belongs to a visible placeholder. Scroll-off cancels the
        // wait, the shared batch continues, and only one retry is scheduled.
        guard !Task.isCancelled, generation == sessionID else { return }
        do {
            try await Task.sleep(for: .seconds(65))
            guard sessionID == generation, logos.image(for: name) == nil,
                  let retry = markRetry[name] else { return }
            let remaining = retry.timeIntervalSinceNow
            if remaining > 0 { try await Task.sleep(for: .seconds(min(61, remaining))) }
            guard sessionID == generation, !Task.isCancelled else { return }
            await fetchMarks([name])
        } catch { return }
    }

    func fetchMarks(_ symbols: [String]) async {
        guard signedIn, snapshot?.marketEnabled == true, !Task.isCancelled else { return }
        let now = Date()
        let epoch = generation
        for (index, value) in symbols.prefix(80).enumerated() {
            if index > 0 && index.isMultiple(of: 4) { await Task.yield() }
            guard generation == epoch else { return }
            if Task.isCancelled { break }
            let name = value.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
            guard name != "BTC/USD", name != "ETH/USD", !requestedMarks.contains(name),
                  validTicker(name), logos.image(for: name) == nil,
                  (markRetry[name] ?? .distantPast) <= now, requestedMarks.insert(name).inserted else { continue }
            pendingMarks.append(name)
        }
        guard !pendingMarks.isEmpty, markTask == nil else { return }
        let sessionID = generation
        markTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(80))
            guard let self, !Task.isCancelled, sessionID == self.generation else { return }
            await self.drainMarks(sessionID)
            if sessionID == self.generation && !Task.isCancelled { self.markTask = nil }
        }
    }

    private func drainMarks(_ sessionID: UUID) async {
        while !pendingMarks.isEmpty && generation == sessionID && !Task.isCancelled {
            let now = Date()
            markRetry = markRetry.filter { $0.value > now }
            markRequests.removeAll { now.timeIntervalSince($0) >= 60 }
            // The logo endpoint accepts 20 symbols at a time and 12 batches/minute.
            if markRequests.count >= 12, let first = markRequests.first {
                let seconds = min(61, max(1, 61 - now.timeIntervalSince(first)))
                try? await Task.sleep(for: .seconds(seconds))
                continue
            }
            let batch = Array(pendingMarks.prefix(20))
            pendingMarks.removeFirst(batch.count)
            markRequests.append(now)
            let result: Datum? = try? await request("logos", ["symbols":batch.joined(separator:",")])
            guard sessionID == generation, !Task.isCancelled else { return }
            if let urls = result {
                for start in stride(from: 0, to: batch.count, by: 4) {
                    let names = batch.dropFirst(start).prefix(4)
                    let loaded = await downloadMarks(names, urls: urls)
                    guard sessionID == generation, !Task.isCancelled else { return }
                    logos.save(loaded)
                }
            }
            requestedMarks.subtract(batch)
            for name in batch where logos.image(for: name) == nil {
                markRetry[name] = Date().addingTimeInterval(60)
            }
        }
    }

    private func downloadMarks(_ names: ArraySlice<String>, urls: Datum) async -> [String:CompanyLogoCache.Mark] {
        let session = network
        var cache: [String:CompanyLogoCache.Mark] = [:]
        await withTaskGroup(of: (String, Data?).self) { group in
            for name in names {
                guard let link = urls[name].string, let url = markURL(link) else { continue }
                group.addTask {
                    let data = try? await Self.downloadMark(url, session: session)
                    return (name, data)
                }
            }
            for await (name, data) in group {
                guard !Task.isCancelled, let data, let image = UIImage(data: data),
                      max(image.size.height, image.size.width) <= 2048,
                      let thumb = await image.byPreparingThumbnail(ofSize: CGSize(width:120, height:120)) else { continue }
                cache[name] = CompanyLogoCache.Mark(thumb)
            }
        }
        return cache
    }

    nonisolated private static func downloadMark(_ url: URL, session: URLSession) async throws -> Data {
        try Task.checkCancellation()
        var req = URLRequest(url: url, timeoutInterval: 6)
        req.httpShouldHandleCookies = false
        req.setValue("image/png,image/jpeg,image/webp", forHTTPHeaderField: "Accept")
        let (bytes, response) = try await session.bytes(for: req)
        guard (response as? HTTPURLResponse)?.statusCode == 200,
              ["image/jpeg","image/png","image/webp"].contains(response.mimeType ?? ""),
              response.expectedContentLength <= 400_000 else { throw URLError(.badServerResponse) }
        return try await readMark(bytes)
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
        guard environmentVerified, let auth, signedIn, snapshot?.marketEnabled == true, !wanted.isEmpty,
              var address = URLComponents(string:Configuration.site), address.scheme == "https" else { return }
        address.path = "/api/price-stream"
        address.queryItems = [URLQueryItem(name:"symbols",value:wanted.joined(separator:","))]
        guard let endpoint = address.url else { return }
        let sessionID = generation
        let allowed = Set(wanted)
        let decoder = PriceStreamDecoder()
        guard !Task.isCancelled else { return }
        streamStatus = .waiting
        market.receivedAt = nil
        // Rapid navigation should not open a socket for each transient screen.
        do { try await Task.sleep(for: .milliseconds(350)) } catch { return }
        waitingTicks = waitingTicks.filter { allowed.contains($0.key) }
        while !Task.isCancelled && sessionID == generation && signedIn {
            let started = Date()
            streamAttempts.removeAll { started.timeIntervalSince($0) >= 60 || $0 > started }
            if streamAttempts.count >= 5, let oldest = streamAttempts.first {
                streamStatus = .reconnecting
                do { try await Task.sleep(for: .seconds(max(1, 61 - started.timeIntervalSince(oldest)))) }
                catch { return }
                continue
            }
            streamAttempts.append(started)
            var wait = 60
            do {
                streamStatus = .waiting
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
                    guard !line.isEmpty else { continue }
                    let frame = try await decoder.frame(line, allowed: allowed)
                    guard !Task.isCancelled, sessionID == generation, signedIn else { return }
                    if frame.reconnecting { streamStatus = .reconnecting }
                    if !frame.ticks.isEmpty { merge(frame.ticks) }
                }
                guard !Task.isCancelled, sessionID == generation else { return }
                // A normal server renewal (~55 s) is not an outage. Keep its
                // last receipt on screen while reopening the connection.
                let earlyEnd = Date().timeIntervalSince(started) < 20
                if earlyEnd { streamStatus = .reconnecting }
                wait = earlyEnd ? 30 : 2
            } catch {
                guard !Task.isCancelled, sessionID == generation else { return }
                streamStatus = .unavailable
            }
            do { try await Task.sleep(for:.seconds(wait)) } catch { return }
        }
    }

    private func merge(_ ticks: [PriceStreamDecoder.Tick]) {
        var latest = quotes
        var changed = Set<String>()
        let now = Date()
        var received = false
        for tick in ticks {
            let symbol = tick.symbol
            let base = latest[symbol] ?? market.research(symbol)
            guard let base else {
                // The stream can beat the first snapshot. Retain just the
                // newest eligible tick until symbol and currency are known.
                if tick.isRecent(at: now), tick.date > (waitingTicks[symbol]?.date ?? .distantPast) {
                    waitingTicks[symbol] = tick
                    received = true
                }
                continue
            }
            guard let next = tick.applying(to: base, now: now, calendar: Self.tradingCalendar) else { continue }
            if latest[symbol] != nil {
                latest[symbol] = next
                changed.insert(symbol)
            } else if market.focus == symbol {
                market.updateFocus(next, symbol: symbol)
            } else { continue }
            received = true
        }
        if !changed.isEmpty { publishPrices(latest, changed: changed) }
        if received {
            streamStatus = .receiving
            market.receivedAt = now
        }
    }
}

extension Store {
    // Public form has a separate, unauthenticated request. Never forward the account token or any session cookies.
    func contact(_ payload:[String:String]) async throws -> String {
        guard configured, snapshot?.demo != true, snapshot?.access.preview == nil,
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
