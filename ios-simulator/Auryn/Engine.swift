import Foundation
import JavaScriptCore
import CoreFoundation

// A read-only tree. Nested values are opened only as a user explores the evidence.
struct Datum: Decodable, @unchecked Sendable {
    let raw: Any
    init(_ raw: Any?) { self.raw = raw ?? NSNull() }
    init(from decoder: Decoder) throws {
        let value = try decoder.singleValueContainer()
        if value.decodeNil() { raw = NSNull() }
        else if let b = try? value.decode(Bool.self) { raw = b }
        else if let n = try? value.decode(Double.self) { raw = n }
        else if let s = try? value.decode(String.self) { raw = s }
        else if let a = try? value.decode([Datum].self) { raw = a.map(\.raw) }
        else { raw = try value.decode([String: Datum].self).mapValues(\.raw) }
    }
    static let empty = Datum(nil)
    subscript(_ key: String) -> Datum { Datum((raw as? [String: Any])?[key]) }
    var list: [Datum] { (raw as? [Any] ?? []).map { Datum($0) } }
    var keys: [String] { (raw as? [String: Any] ?? [:]).keys.sorted() }
    var isGroup: Bool { raw is [Any] || raw is [String: Any] }
    var missing: Bool { raw is NSNull }
    var string: String? { raw as? String }
    var numeric: Double? {
        guard let n = raw as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID(), n.doubleValue.isFinite else { return nil }
        return n.doubleValue
    }
    var text: String {
        if let s = string { return s }
        if let n = numeric { return number(n, digits: 4) }
        if let b = raw as? Bool { return b ? "Yes" : "No" }
        return "—"
    }
    func decode<T: Decodable>(_ type: T.Type) -> T? {
        guard isGroup, let bytes = try? JSONSerialization.data(withJSONObject: raw) else { return nil }
        return try? JSONDecoder().decode(type, from: bytes)
    }
    static func resource(_ name: String) -> Datum {
        guard let url = Bundle.main.url(forResource: name, withExtension: "json"),
              let bytes = try? Data(contentsOf: url), let value = try? JSONSerialization.jsonObject(with: bytes) else { return .empty }
        return Datum(value)
    }
    static let examples = resource("Examples")
    static let guide = resource("Guide")
}

actor Calculations {
    static let shared = Calculations()
    private lazy var context: JSContext? = {
        guard let file = Bundle.main.url(forResource: "Calculations", withExtension: "js"),
              let source = try? String(contentsOf: file, encoding: .utf8), let c = JSContext() else { return nil }
        c.evaluateScript(source)
        return c.exception == nil ? c : nil
    }()
    // Only the signed bundle is evaluated. Network values enter as JSON arguments.
    func call(_ payload: Datum) throws -> Datum {
        try Task.checkCancellation()
        guard let c = context else { throw RequestFailure(code: 422) }
        c.exception = nil
        let bytes = try JSONSerialization.data(withJSONObject: payload.raw)
        try Task.checkCancellation()
        guard let function = c.objectForKeyedSubscript("calculateAuryn"),
              let answer = function.call(withArguments: [String(decoding: bytes, as: UTF8.self)]),
              c.exception == nil, let text = answer.toString() else { throw RequestFailure(code: 422) }
        try Task.checkCancellation()
        return Datum(try JSONSerialization.jsonObject(with: Data(text.utf8), options: .fragmentsAllowed))
    }
}

struct CompanyStudy: Sendable {
    let source: Datum
    let model: Datum
    var atlas: Datum { model["atlas"] }
    var symbol: String { source["company"]["symbol"].text }
    var currency: String { source["quote"]["currency"].string ?? source["company"]["currency"].string ?? "USD" }
    let created = Date()

    // Only calculations whose clock comes from this report are reusable.
    // Each refresh creates a new owner. There is no global ticker cache.
    enum Request: Hashable, Sendable {
        case score(String), bands(String), horizons
    }
    fileprivate actor Results {
        var values: [Request: Datum] = [:]
        var pending: [Request: Task<Datum, Error>] = [:]
    }
    fileprivate let results = Results()

    init(source: Datum, model: Datum) {
        self.source = source
        self.model = model
    }
}

extension CompanyStudy {
    func result(_ request: Request) async throws -> Datum {
        try await results.value(request, source: source, model: model)
    }
}

fileprivate extension CompanyStudy.Results {
    func value(_ request: CompanyStudy.Request, source: Datum, model: Datum) async throws -> Datum {
        try Task.checkCancellation()
        if let prior = values[request] { return prior }
        if let existing = pending[request] {
            let result = try await existing.value
            try Task.checkCancellation()
            return result
        }

        let payload: Datum
        switch request {
        case .score(let style):
            payload = Datum(["mode": "score", "r": source.raw, "style": style])
        case .bands(let period):
            payload = Datum(["mode": "bands", "r": source.raw, "period": period])
        case .horizons:
            let reference = model["atlas"]["decision"]["reference"]
            payload = Datum(["mode": "horizons", "r": source.raw, "reference": reference.raw])
        }
        // The same report may be visible in more than one panel. One caller
        // leaving the screen should not discard another caller's calculation.
        let work = Task { try await Calculations.shared.call(payload) }
        pending[request] = work
        defer { pending[request] = nil }
        let result = try await work.value
        // Five styles, two periods and one forecast calendar at most.
        if !result.missing, values.count < 8 { values[request] = result }
        try Task.checkCancellation()
        return result
    }
}

// Web Research takes its complete range from referenceAtlas. Never fill a gap
// with prices from the separate decision, analyst or historical risk models.
struct StudyCases {
    enum Source { case model, history, analyst, unavailable }
    struct Row: Identifiable {
        let id: Int
        let label: String
        let target: Double?
        let change: Double?
        let annual: Double?
    }
    let source: Source
    let rows: [Row]
    let title: String
    let currency: String
    let reference: Double?
    let referenceDate: String?
    let settled: Bool
    let asOf: String?
    let end: String?
    let horizon: Double?
    let explanation: String

    init(_ study: CompanyStudy) {
        let atlas = study.model["reference"]
        let model = atlas["cases"].list
        let outcome = atlas["outcome"]
        let range = atlas["referenceRange"]
        let ref = atlas["reference"]
        let names = ["Bear", "Base", "Bull"]
        let labels = model.isEmpty ? range["labels"].list.compactMap(\.string) : model.compactMap { $0["label"].string }
        let values = model.isEmpty ? range["values"].list : model.map { $0["value"] }
        let targets = values.compactMap(\.numeric)
        let ccy = (model.isEmpty ? range : outcome)["currency"].string
        let matched = ccy != nil && ccy == study.source["company"]["currency"].string &&
            ccy == study.source["quote"]["currency"].string
        let ordered = values.count == 3 && targets.count == 3 && targets[0] <= targets[1] && targets[1] <= targets[2]
        let kind: Source
        if !matched || !ordered { kind = .unavailable }
        // A revenue sensitivity can legitimately report zero equity per share.
        else if !model.isEmpty && labels == names && targets[0] >= 0 { kind = .model }
        else if model.isEmpty && targets[0] > 0 && labels == names && range["source"].string == "history" { kind = .history }
        else if model.isEmpty && targets[0] > 0 && labels.count == 3 && range["source"].string == "analyst" { kind = .analyst }
        else { kind = .unavailable }

        let date = ref["asOf"].string
        let comparable = kind != .unavailable && ref["currency"].string == ccy && parseStamp(date) != nil
        let price: Double? = ref["price"].numeric.flatMap { comparable && $0 > 0 ? $0 : nil }
        source = kind
        currency = ccy ?? study.currency
        reference = price
        referenceDate = price != nil ? date : nil
        settled = ref["basis"].string == "settled-close"
        asOf = kind == .model ? outcome["asOf"].string : range["asOf"].string
        end = kind == .model ? outcome["end"].string : nil
        horizon = kind == .model ? atlas["horizon"].numeric : nil
        switch kind {
        case .model: title = outcome["method"].string ?? "Modeled range"
        case .history: title = range["title"].string ?? "Historical price range"
        case .analyst: title = range["title"].string ?? "Published analyst targets"
        case .unavailable: title = "Scenario range"
        }
        if kind == .unavailable && !values.isEmpty {
            explanation = matched
                ? "The report needs three complete, ordered scenario prices."
                : "The scenario, listing and quote currencies must match."
        } else {
            explanation = outcome["caveat"].string ?? "The report could not establish a scenario range."
        }
        rows = names.indices.map { i in
            let target: Double? = kind == .unavailable ? nil : targets[i]
            let gap = target.flatMap { value in price.map { (value / $0 - 1) * 100 } }
            return Row(id: i, label: kind == .analyst ? labels[i] : names[i], target: target,
                       change: gap?.isFinite == true ? gap : nil,
                       annual: kind == .model ? model[i]["annual"].numeric : nil)
        }
    }
}

extension Store {
    func post(_ path: String, _ payload: [String: Any]) async throws -> Datum {
        let body = try JSONSerialization.data(withJSONObject: payload)
        return try await request(path, body: body)
    }
    // A scan has no financial inputs. Only use a newer full assessment when
    // the symbol, price zone and session match. Never replace an acute warning.
    func scanGuidance(_ symbol: String, signal: Datum) -> String {
        let action = signal["action"].string ?? ""
        let fallback = ResearchCopy.guidance(action)
        guard ["Reduce", "Avoid", "Review"].contains(action),
              let scan = paceRows[symbol],
              let level = signal["view"]["rawLevel"].numeric else { return fallback }
        let studies = [researchCache[symbol + ":held"], researchCache[symbol + ":new"]]
        guard let study = studies.compactMap({ $0 }).max(by: { $0.created < $1.created }),
              study.created >= scan.0, (0..<180).contains(Date().timeIntervalSince(study.created)),
              study.symbol == symbol else { return fallback }
        let decision = study.atlas["decision"]
        guard decision["explanation"]["code"].string == "growthReview",
              decision["pace"]["level"].numeric == level,
              let date = decision["pace"]["date"].string,
              signal["periods"].list.contains(where: { $0["date"].string == date && $0["level"].numeric == level })
        else { return fallback }
        return "Growth and funding review"
    }

    func study(_ symbol: String, refresh: Bool = false) async throws -> CompanyStudy {
        guard researchTicker(symbol), let user = snapshot, user.demo || user.marketEnabled else { throw RequestFailure(code: 403) }
        let owns = user.workspace.positions.contains { $0.symbol == symbol && $0.assetType != "cash" }
        let key = symbol + (owns ? ":held" : ":new")
        if !refresh, let saved = researchCache[key], (0..<180).contains(Date().timeIntervalSince(saved.created)) { return saved }
        let epoch = generation
        if let task = researchTasks[key] {
            let shared = try await task.value
            try Task.checkCancellation()
            guard epoch == generation else { throw CancellationError() }
            return shared
        }
        let job = Task { () throws -> CompanyStudy in
            let report: Datum
            if user.demo { report = Datum.examples[symbol] }
            else { report = try await self.request("research/" + symbolPath(symbol), ["desk":"1"]) }
            guard report["company"]["symbol"].string == symbol, (report["demo"].raw as? Bool == true) == user.demo else {
                throw RequestFailure(code: 503)
            }
            let model = try await Calculations.shared.call(Datum(["r": report.raw, "owns": owns]))
            guard epoch == self.generation else { throw CancellationError() }
            return CompanyStudy(source: report, model: model)
        }
        researchTasks[key] = job
        defer { if generation == epoch { researchTasks.removeValue(forKey: key) } }
        let result = try await job.value
        guard epoch == generation else { throw CancellationError() }
        if researchCache[key] == nil, researchCache.count >= 6, let first = researchCache.min(by: { $0.value.created < $1.value.created }) {
            researchCache.removeValue(forKey: first.key)
        }
        researchCache[key] = result
        try Task.checkCancellation()
        return result
    }
}
