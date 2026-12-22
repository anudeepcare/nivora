"""Run offline Swift model checks for portfolio navigation, loading and screener dates."""
from pathlib import Path
import shutil
import subprocess
import tempfile

from NewsChecks import declaration


def test_program():
    return "\n\n".join((
        "import Foundation\nimport CoreFoundation",
        declaration("Design", "func number("),
        declaration("Design", "func pct("),
        declaration("Design", "func money("),
        declaration("Design", "func parseStamp("),
        declaration("Design", "struct Quote:"),
        declaration("Design", "struct Company:"),
        declaration("Design", "struct QuoteRow:"),
        declaration("Portfolio", "private func sharedPriorClose("),
        declaration("Engine", "struct Datum:"),
        declaration("Portfolio", "private final class HoldingOrderCache"),
        declaration("Performance", "private struct Curve:"),
        declaration("Performance", "private struct BasketRequest:"),
        declaration("Performance", "private struct BasketReport:"),
        declaration("Performance", "private func collectHistory<"),
        declaration("Performance", "@MainActor final class PortfolioHistoryCache"),
        declaration("Screener", "private enum Metric:"),
        declaration("Screener", "private func boardAmount("),
        declaration("Screener", "private struct Matches:"),
        r'''
private actor Requests {
    var peak = 0
    var running = 0
    var seen = Set<String>()
    var firstFinished = false
    var advanced = false
    func fetch(_ symbol: String) async throws -> String? {
        precondition(seen.insert(symbol).inserted)
        running += 1
        peak = max(peak, running)
        defer { running -= 1 }
        // Delay 0 until 2 starts. A batch barrier would force a timeout.
        if symbol == "0" {
            for _ in 0..<500 {
                if seen.contains("2") { break }
                try await Task.sleep(for: .milliseconds(2))
            }
            firstFinished = true
        } else if symbol == "1" {
            try await Task.sleep(for: .milliseconds(10))
        } else if symbol == "2" {
            advanced = !firstFinished
        }
        return symbol == "8" ? nil : "quote-" + symbol
    }
    func verify() {
        precondition(seen.count == 25 && running == 0 && peak == 2 && advanced)
    }
}

private enum SampleFailure: Error { case denied }

@main private enum Checks {
    @MainActor static func main() async throws {
        func close(_ ticker: String, stamp: String = "2025-12-11T21:00:00Z", stale: Bool = true,
                   change: Double = 0) -> QuoteRow {
            let quote = Quote(price: 100, changePct: change, currency: "USD", asOf: stamp,
                              session: nil, source: nil, stale: stale, previousClose: nil)
            return QuoteRow(company: Company(symbol: ticker, name: nil, exchange: nil, sector: nil, description: nil),
                            quote: quote)
        }
        let app = close("APP")
        precondition(sharedPriorClose([app, close("HIMS")]) == app.quoteCaption)
        precondition(sharedPriorClose([app, close("HIMS", stale: false)]) == nil)
        precondition(sharedPriorClose([app, close("SAP", stamp: "2025-12-12T21:00:00Z")]) == nil)
        precondition(sharedPriorClose([app, close("BTC/USD")]) == nil)
        precondition(sharedPriorClose([app, nil]) == nil && sharedPriorClose([app]) == nil)
        precondition(app.dayMove(symbol: "APP") == nil)
        precondition(close("SAP", stale: false).dayMove(symbol: "SAP") == 0)
        precondition(close("HIMS", change: -2).dayMove(symbol: "HIMS") == -2)
        let order = HoldingOrderCache()
        let values = (0..<500).map { Double(($0 * 191) % 139) }
        let first = order.indices(values)
        precondition(first == values.indices.sorted { values[$0] > values[$1] })
        for _ in 0..<100 {
            let again = order.indices(values)
            first.withUnsafeBufferPointer { old in
                again.withUnsafeBufferPointer { new in
                    precondition(old.baseAddress == new.baseAddress)
                }
            }
        }
        precondition(order.indices([2,1,2,-1]) == [0,2,1,3])
        precondition(order.indices([-1,2,1,0]) == [1,2,3,0])
        precondition(order.indices([]).isEmpty)
        let fetches = Requests()
        let results = try await collectHistory((0..<25).map(String.init)) { symbol in
            try await fetches.fetch(symbol)
        }
        await fetches.verify()
        precondition(results.count == 24 && results["8"] == nil && results["15"] == "quote-15")
        let empty: [String: String] = try await collectHistory([]) { _ in preconditionFailure() }
        precondition(empty.isEmpty)
        do {
            let _: [String: String] = try await collectHistory(["blocked"]) { _ in throw SampleFailure.denied }
            preconditionFailure()
        } catch SampleFailure.denied { }
        let cancelled = Task {
            try await collectHistory(["A","B","C"]) { symbol -> String? in
                try await Task.sleep(for: .seconds(1))
                return symbol
            }
        }
        cancelled.cancel()
        do { _ = try await cancelled.value; preconditionFailure() } catch is CancellationError { }

        let cache = PortfolioHistoryCache()
        func key(_ account: String, _ quote: Double) -> BasketRequest {
            BasketRequest(period: "6M", window: account, prices: ["APP": quote])
        }
        let points = [["time":"2025-01-01", "value":20] as [String: Any],
                      ["time":"2025-01-02", "value":19] as [String: Any]]
        let report = BasketReport(key: key("first", 21), result: Datum(["points": points]))
        cache.remember(report)
        precondition(cache.match(report.key)?.curves.first?.points.count == 2)
        precondition(cache.match(key("other",21)) == nil)
        precondition(cache.match(key("first",22)) == nil)
        precondition(cache.match(report.key, now: report.created.addingTimeInterval(-1)) == nil)
        precondition(cache.match(report.key, now: report.created.addingTimeInterval(120)) == nil)
        cache.remember(BasketReport(key: report.key, result: Datum.empty))
        precondition(cache.match(report.key) == nil)

        func matches(_ body: String) throws -> Matches {
            let json = #"{"source":"example","retrievedAt":"2025-01-01","matched":2,"results":[\#(body)]}"#
            return try JSONDecoder().decode(Matches.self, from: Data(json.utf8))
        }
        let same = try matches(#"{"ticker":"A","priceAsOf":1700000000000},{"ticker":"B","lastUpdated":1700000000}"#)
        let mixed = try matches(#"{"ticker":"A","priceAsOf":1700000000000},{"ticker":"B","lastUpdated":1700200000}"#)
        let missing = try matches(#"{"ticker":"A","priceAsOf":1700000000000},{"ticker":"B"}"#)
        let future = try matches(#"{"ticker":"A","priceAsOf":4200000000000}"#)
        precondition(same.sharedDate != nil && same.sharedDate == same.results.last?.date)
        precondition(mixed.sharedDate == nil && missing.sharedDate == nil && future.sharedDate == nil)
        precondition(boardAmount(999_999) == number(1) + "M")
        precondition(boardAmount(624_999_971) == number(625) + "M")
        print("500 holdings, ordering reuse, rolling fetch limit, cancellation, session isolation, expiry and screener dates passed.")
    }
}
'''))


if __name__ == "__main__":
    swiftc = shutil.which("swiftc")
    if not swiftc:
        raise SystemExit("A Swift compiler is required.")
    with tempfile.TemporaryDirectory() as folder:
        source = Path(folder) / "Check.swift"
        binary = Path(folder) / "check"
        source.write_text(test_program())
        subprocess.run([swiftc, "-parse-as-library", "-swift-version", "5", str(source), "-o", str(binary)], check=True)
        subprocess.run([str(binary)], check=True)
