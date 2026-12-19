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
}

extension Store {
    func post(_ path: String, _ payload: [String: Any]) async throws -> Datum {
        let body = try JSONSerialization.data(withJSONObject: payload)
        return try await request(path, body: body)
    }
    func study(_ symbol: String, refresh: Bool = false) async throws -> CompanyStudy {
        guard validTicker(symbol), let user = snapshot, user.demo || user.marketEnabled else { throw RequestFailure(code: 403) }
        let owns = user.workspace.positions.contains { $0.symbol == symbol && $0.assetType != "cash" }
        let key = symbol + (owns ? ":held" : ":new")
        if !refresh, let saved = researchCache[key], (0..<180).contains(Date().timeIntervalSince(saved.created)) { return saved }
        let epoch = generation
        if let task = researchTasks[key] { return try await task.value }
        let job = Task { () throws -> CompanyStudy in
            let report: Datum
            if user.demo { report = Datum.examples[symbol] }
            else { report = try await self.request("research/" + symbolPath(symbol)) }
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
        if researchCache.count >= 6, let first = researchCache.min(by: { $0.value.created < $1.value.created }) {
            researchCache.removeValue(forKey: first.key)
        }
        researchCache[key] = result
        return result
    }
}
