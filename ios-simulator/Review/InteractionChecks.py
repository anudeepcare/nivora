"""Offline Swift tests for the app's choice layout and per-report work sharing."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from NewsChecks import declaration

def test_program():
    return "\n\n".join((
        "import Foundation\nimport CoreFoundation\nimport Observation",
        declaration("Design", "func number("),
        declaration("Design", "func parseStamp("),
        declaration("Design", "func validTicker("),
        declaration("Workspace", "struct Workspace:"),
        declaration("Workspace", "struct Access:"),
        declaration("Workspace", "struct Snapshot {"),
        declaration("AurynApp", "enum Desk:"),
        declaration("Atlas", "enum Lens:"),
        declaration("Research", "extension Lens {"),
        declaration("Research", "struct PriceHistory:"),
        declaration("Research", "@MainActor @Observable final class ResearchChartState"),
        declaration("WelcomeArt", "struct SampleMonth:"),
        declaration("Workspace", "private actor ExamplePrices"),
        declaration("Screener", "enum MarketTool:"),
        declaration("Tools", "struct Module:"),
        declaration("Tools", "extension Module {"),
        declaration("Design", "private struct ChoiceWidths"),
        declaration("Engine", "struct Datum:"),
        declaration("Engine", "struct CompanyStudy:"),
        declaration("Engine", "extension CompanyStudy {"),
        declaration("Engine", "fileprivate extension CompanyStudy.Results"),
        r"""
// A counted calculator stands in for JavaScriptCore in this concurrency test.
// The actual calculation bundle has its own JavaScriptCore and parity checks.
actor Calculations {
    static let shared = Calculations()
    private(set) var calls = 0
    enum Failure: Error { case retry }
    func call(_ input: Datum) async throws -> Datum {
        calls += 1
        let index = calls
        try await Task.sleep(nanoseconds: 16_000_000)
        if input["style"].text == "error" { throw Failure.retry }
        if input["style"].text == "empty" { return .empty }
        return Datum(index)
    }
}

@main struct InteractionTests {
    static func main() async throws {
        precondition(Desk.allCases.map(\.rawValue) == ["Today", "Research", "Screener", "Watchlist", "Portfolio"])
        let reports = Module.reports("APP")
        let destinations = reports.map { module -> Lens in
            let path = module.path.components(separatedBy: "|")
            precondition(path.count == 3 && path[0] == "study" && path[1] == "APP")
            return Lens(route: path[2])
        }
        precondition(destinations == Lens.allCases && Set(reports.map(\.id)).count == 13)
        for lens in destinations {
            for automatic in [true, false] {
                for history in [true, false] {
                    let skip = [Lens.notes, .ask, .options, .news].contains(lens)
                        || (lens == .chart && !automatic && !history)
                    precondition(lens.needsStudy(automatic: automatic, wantsHistory: history) == !skip)
                }
            }
        }
        let chart = ResearchChartState()
        let stamp = Date()
        precondition(SampleMonth.catalog.count == 6)
        for sample in SampleMonth.catalog {
            let name = sample.id
            let bars = await ExamplePrices.shared.bars(name, range: "1M")!
            precondition(bars.map(\.time) == sample.points.map(\.day))
            // JSONSerialization and JSONDecoder can differ by a floating-point unit.
            precondition(zip(bars, sample.points).allSatisfy { abs($0.close - $1.price) < 1e-9 })
            let full = await ExamplePrices.shared.bars(name, range: "5Y")!
            let again = await ExamplePrices.shared.bars(name, range: "1Y")!
            // Both lookups must share the decoded source buffer before windowing.
            full.withUnsafeBufferPointer { lhs in
                again.withUnsafeBufferPointer { rhs in
                    precondition(lhs.baseAddress == rhs.baseAddress && lhs.count > bars.count)
                }
            }
            chart.select("ALL", for: name)
            chart.remember(PriceHistory(candles: full, range: "ALL", source: "Demo"), for: name, stamp: stamp)
            precondition(chart.period(for: name) == "ALL" && chart.period(for: "OTHER") == nil)
            precondition(chart.restore(name, range: "ALL", stamp: stamp)?.candles == full)
            precondition(chart.restore("OTHER", range: "ALL", stamp: stamp) == nil)
            precondition(chart.restore(name, range: "1Y", stamp: stamp) == nil)
            precondition(chart.restore(name, range: "ALL", stamp: nil) == nil)
            precondition(chart.restore(name, range: "ALL", stamp: stamp.addingTimeInterval(1)) == nil)
            chart.remember(PriceHistory(candles: bars, range: "1M", source: "Demo"), for: name, stamp: stamp)
            precondition(chart.restore(name, range: "1M", stamp: stamp)?.candles == bars)
            precondition(chart.restore(name, range: "ALL", stamp: stamp) == nil)
        }
        print("52 report routing cases and 6 sample histories passed. Stale and mismatched charts rejected.")
        let demo = Snapshot.example
        precondition(Module.availableMarkets(demo).isEmpty)
        precondition(!Lens.options.allowed(demo, "APP") && !Lens.notes.allowed(demo, "APP"))
        precondition(Lens.pace.allowed(demo, "APP") && Lens.news.allowed(demo, "APP"))
        let expected: [String: MarketTool] = ["stocks": .stock, "etfs": .fund, "earnings": .calendar,
            "insiders": .insider, "summary": .summary, "mood": .mood, "trackers": .tracker]
        precondition(expected.count == MarketTool.allCases.count)
        precondition(Set(expected.values).count == expected.count)
        precondition(Module.markets.count == 9)
        for mask in 0..<16 {
            let enabled = mask & 1 != 0
            let advanced = mask & 2 != 0
            let analysts = mask & 4 != 0
            let options = mask & 8 != 0
            let flags = Access.Features(portfolio: true, overview: enabled, analysts: analysts, advanced: advanced, options: options)
            let access = Access(owner: false, plan: "example", source: "test", limits: .init(research: 5, watchlist: 5),
                                features: flags, sampleOnly: false, grantUntil: nil, researchUsed: 0)
            let account = Snapshot(access: access, workspace: demo.workspace, demo: false)
            let visible = Set(Module.availableMarkets(account).map(\.action))
            for item in Module.markets {
                let action = item.action
                let allowed: Bool
                switch action {
                case "stocks", "summary": allowed = true
                case "options": allowed = options
                case "earnings": allowed = analysts
                case "etfs", "insiders", "trackers", "mood", "indexes": allowed = advanced
                default: fatalError("unmapped market action")
                }
                precondition(visible.contains(action) == (enabled && allowed))
                if let destination = expected[action] {
                    precondition(MarketTool.destination(action) == destination)
                    precondition(destination.available(flags) == allowed)
                }
            }
            precondition(!Lens.options.allowed(account,"BTC/USD") && !Lens.ownership.allowed(account,"BTC/USD"))
            precondition(Lens.options.allowed(account,"APP") == options)
        }
        print("5 primary tabs, 13 report routes and 9 market choices across 16 access combinations passed.")
        var cases = 0
        for count in 1...10 {
            for width in [180, 244, 275, 310, 335, 369, 410, 480, 651, 834, 1024, 1366] {
                for size in [1.0, 1.3, 1.6, 2.2, 3.5] {
                    let ideal: [CGFloat] = (0..<count).map { CGFloat(32 + 37 * ($0 % 4)) * CGFloat(size) }
                    let plan = ChoiceWidths(ideal: ideal, available: CGFloat(width), readingLarge: size > 1.5)
                    precondition(plan.cells.count == count && (1...count).contains(plan.columns))
                    for i in stride(from: 0, to: count, by: plan.columns) {
                        let group = plan.cells[i..<min(count, i + plan.columns)]
                        let used = group.reduce(0, +) + plan.gap * CGFloat(group.count - 1)
                        precondition(used <= CGFloat(width) + 0.001 && group.allSatisfy { $0 >= 44 })
                    }
                    cases += 1
                }
            }
        }
        print(cases, "choice width cases passed")
        let report = CompanyStudy(source: .empty, model: .empty)
        try await withThrowingTaskGroup(of: Datum.self) { group in
            for _ in 0..<32 { group.addTask { try await report.result(.score("balanced")) } }
            for try await item in group { precondition(item.numeric == 1) }
        }
        let cached = try await report.result(.score("balanced"))
        precondition(cached.numeric == 1)
        let count = await Calculations.shared.calls
        precondition(count == 1)
        let second = CompanyStudy(source: .empty, model: .empty)
        let fresh = try await second.result(.score("balanced"))
        precondition(fresh.numeric == 2)
        for _ in 0..<2 {
            do { _ = try await report.result(.score("error")); fatalError("error was cached") }
            catch Calculations.Failure.retry {}
            let empty = try await report.result(.score("empty"))
            precondition(empty.missing)
        }
        let attempts = await Calculations.shared.calls
        precondition(attempts == 6)
        let first = Task { try await report.result(.horizons) }
        while await Calculations.shared.calls == attempts { await Task.yield() }
        let other = Task { try await report.result(.horizons) }
        first.cancel()
        do { _ = try await first.value; fatalError("cancelled consumer accepted data") }
        catch is CancellationError {}
        let remaining = try await other.value
        precondition(remaining.numeric == 7)
        print("32 concurrent report requests used one calculation. Refresh isolation, retry and cancellation passed.")
    }
}
"""))

if __name__ == "__main__":
    compiler = shutil.which("swiftc")
    if not compiler:
        raise SystemExit("Swift is required.")
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        source, output = folder / "Interactions.swift", folder / "Interactions"
        shutil.copyfile(Path(__file__).resolve().parents[1] / "Auryn/Examples.json", folder / "Examples.json")
        source.write_text(test_program())
        flags = ["-use-ld=lld"] if sys.platform == "linux" and shutil.which("ld.lld") else []
        subprocess.run([compiler, *flags, "-parse-as-library", str(source), "-o", str(output)], check=True)
        subprocess.run([str(output)], timeout=30, check=True)
