"""Offline parity checks for the displayed plan, Pace chart and date boundaries."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True
from NewsChecks import APP, declaration


def test_program():
    return "\n\n".join([
        "import Foundation\nimport CoreFoundation",
        declaration("Engine", "struct Datum:"),
        declaration("Design", "func number("),
        declaration("Design", "func parseStamp("),
        declaration("Design", "func stampText("),
        declaration("Design", "func money("),
        declaration("Design", "struct Company:"),
        declaration("Design", "struct Quote:"),
        declaration("Design", "struct QuoteRow:"),
        declaration("Overview", "struct DayMove:"),
        declaration("Evidence", "enum ResearchCopy {"),
        declaration("Today", "struct PublisherLink:"),
        declaration("PaceStudio", "enum MonthlyZone {"),
        declaration("PaceStudio", "private struct PaceBoundaries {"),
        declaration("PaceStudio", "struct StudyDirection {"),
        declaration("PaceStudio", "private func visiblePaceDomain("),
        declaration("DecisionStudio", "enum StudyDate {"),
        declaration("Engine", "struct CompanyStudy:"),
        declaration("Evidence", "struct StudyPoint:"),
        declaration("Evidence", "struct Measure:").split("    var ink: Color", 1)[0] + "}",
        declaration("Atlas", "private func availableMeasures("),
        declaration("Atlas", "private enum AtlasTopic:"),
        declaration("Atlas", "private struct AtlasMeasureSource {"),
        r'''
func checkQuotes() {
    func reading(_ symbol: String?, stamp: String, previous: Double? = nil, stale: Bool = true) -> QuoteRow {
        let company = symbol.map { Company(symbol: $0, name: nil, exchange: nil, sector: nil, description: nil) }
        let price = Quote(price: 100, changePct: 0, currency: "USD", asOf: stamp, session: nil,
                          source: nil, stale: stale, previousClose: previous)
        return QuoteRow(company: company, quote: price)
    }
    let monday = parseStamp("2026-12-21T13:45:00Z")!
    let day = "2026-12-18"
    let expected = reading("IREN", stamp: day).caption(at: monday)
    precondition(expected.hasPrefix("As of "))
    for suffix in ["T00:00:00Z", "T00:00:00.000Z", "T00:00:00+00:00"] {
        let instant = day + suffix
        let stock = reading("IREN", stamp: instant)
        precondition(stock.date == parseStamp(instant))
        precondition(stock.closeStamp == day && stock.sessionMarker() == day)
        precondition(stock.caption(at: monday) == expected)
        precondition(reading(nil, stamp: instant).caption(at: monday, symbol: "APP") == expected)
        precondition(reading("BTC/USD", stamp: instant).sessionMarker() == nil)
    }
    let close = reading("ASTS", stamp: day + "T21:00:00Z")
    precondition(close.sessionMarker() == nil && close.caption(at: monday).hasPrefix("At close"))
    precondition(reading("NBIS", stamp: day + "T00:00:00.001Z").sessionMarker() == nil)
    let stamp = "2025-12-11T21:00:00Z"
    let moves = DayMove.ranked(["IREN", "APP", "ASTS", "HIMS"], quotes: [
        "IREN": reading("IREN", stamp: stamp),
        "APP": reading("APP", stamp: stamp, previous: 100),
        "ASTS": reading("ASTS", stamp: stamp, previous: 80),
        "HIMS": reading("HIMS", stamp: stamp, stale: false)])
    precondition(moves.map(\.symbol) == ["ASTS", "APP", "HIMS"])
    precondition(moves.map(\.change) == [25, 0, 0])
}

func run() throws {
    checkQuotes()
    let path = URL(fileURLWithPath: CommandLine.arguments[1])
    let rows = try JSONDecoder().decode([Datum].self, from: Data(contentsOf: path))
    precondition(rows.count >= 12)
    var contexts = Set<String>()
    for row in rows {
        let decision = row["decision"]
        let study = CompanyStudy(source: Datum(["quote": ["currency": "USD"]]), model: row)
        let source = AtlasMeasureSource(study: study)
        let metrics = availableMeasures(row["metrics"].list)
        precondition(!metrics.isEmpty)
        let measures = metrics.map(source.measure)
        precondition(Set(measures.map(\.label)).count == metrics.count)
        for (item, measure) in zip(metrics, measures) {
            precondition(measure.latest == item["value"].numeric)
            if let last = measure.series.last {
                precondition(last.value == measure.latest && last.currency == measure.currency)
                precondition(last.basis == item["basis"].string && last.date == item["period"].string)
            }
        }
        let label = StudyDirection(decision)
        let owned = row["owns"].raw as? Bool == true
        let expected = decision["actionLabels"][owned ? "holding" : "entry"].text
        let opposite = decision["actionLabels"][owned ? "entry" : "holding"].text
        precondition(label.context == decision["contextLabel"].string)
        precondition(label.action == ResearchCopy.guidance(expected))
        if expected == opposite { precondition(label.alternate == nil) }
        else { precondition(label.alternate?.action == ResearchCopy.guidance(opposite)) }
        precondition(!expected.isEmpty && !opposite.isEmpty)
        contexts.insert(row["symbol"].text + (owned ? ":held" : ":entry"))
    }
    for ticker in ["IREN", "ASTS"] {
        precondition(contexts.contains(ticker + ":held") && contexts.contains(ticker + ":entry"))
    }
    // Exercise qualified labels even if all examples happen to be in Watch.
    for stage in ["small", "gradually", "in stages"] {
        let labels = ["entry":"Buy " + stage, "holding":"Add " + stage]
        for held in [true, false] {
            let key = held ? "holding" : "entry"
            let other = held ? "entry" : "holding"
            let sample: [String:Any] = ["contextLabel":held ? "Existing holding" : "New purchase",
                "action":held ? "Add" : "Buy", "actionLabel":labels[key]!, "actionLabels":labels]
            let result = StudyDirection(Datum(sample))
            precondition(result.action == ResearchCopy.guidance(labels[key]!))
            precondition(result.alternate?.action == ResearchCopy.guidance(labels[other]!))
        }
    }
    let noise = [
        Datum(["label": "Revenue", "key": "revenue", "value": 0] as [String: Any]),
        Datum(["label": "Revenue ", "key": "other", "value": 3] as [String: Any]),
        Datum(["label": "Revenue total", "key": "REVENUE", "value": 14] as [String: Any]),
        Datum(["label": "—", "key": "placeholder", "value": 3] as [String: Any]),
        Datum(["label": "Trading volume", "key": "volume"])
    ]
    precondition(availableMeasures(noise).count == 1)
    precondition(availableMeasures(noise).first?["value"].numeric == 0)
    for label in ["", "  ", "—", "-", "null", "Undefined"] {
        let result = StudyDirection(Datum(["action": "Buy", "actionLabel": label]))
        precondition(result.action == "Decision pending" && result.alternate == nil)
    }
    let growth = StudyDirection(Datum(["action": "Review", "actionLabel": "Review business",
        "contextLabel": "For your holding", "actionLabels": ["holding":"Review business", "entry":"Review business"]] as [String: Any]))
    precondition(growth.action == "Review business" && growth.alternate == nil)
    for invalid in [-1.0, 2.2, 5.0, .infinity, .nan] {
        precondition(MonthlyZone.level(Datum(["level": invalid])) == nil)
    }
    for i in 0...4 { precondition(MonthlyZone.level(Datum(["level": i])) == i) }
    precondition(MonthlyZone.history(Datum(["confirmed": 0, "forming": 4]))?.level == 0)
    precondition(MonthlyZone.history(Datum(["confirmed": 2.5, "forming": 3]))?.forming == true)
    precondition(MonthlyZone.history(Datum(["confirmed": 2.5, "forming": -1])) == nil)
    var bounds = PaceBoundaries()
    for (n, low, high) in [(4, 10.0, 40.0), (3, 40, 50), (3, 60, 90), (1, 130, 150),
                           (1, 110, 125), (2, 95, 99), (0, 101, 97), (-1, 103, 107),
                           (5, 96, 99), (4, -5, 95), (3, 108, Double.infinity)] {
        bounds.include(level:n, low: low, high: high, reference: 100, current: 2)
    }
    precondition(bounds.higher?.level == 1 && bounds.higher?.price == 110)
    precondition(bounds.lower?.level == 3 && bounds.lower?.price == 90)
    for length in [12, 36, 72, 240] {
        for span in [12, 36, length] where span <= length {
            let domain = visiblePaceDomain(first: length - span, last: length - 1)
            precondition(domain.count == span && domain.lowerBound == length - span)
        }
    }
    precondition(visiblePaceDomain(first: 95, last: 95) == 94...96)
    let day = "2026-12-18"
    for suffix in ["", "T00:00:00Z", "T00:00:00.000Z", "T00:00:00+00:00"] {
        precondition(StudyDate.observation(day + suffix) == stampText(day))
        precondition(StudyDate.matches(day + suffix, day, settled: true))
    }
    let quote = day + "T21:00:00Z"
    precondition(StudyDate.observation(quote) == stampText(quote))
    precondition(StudyDate.observation(quote, settled: true) == stampText(day))
    precondition(!StudyDate.matches(day, quote, settled: false))
    precondition(!StudyDate.matches(day, "2026-12-17", settled: true))
    precondition(!StudyDate.matches(nil, nil, settled: true))
    print("\(rows.count) position decisions, quote changes, Atlas measures, boundaries, chart domains and session dates passed in \(TimeZone.current.identifier).")
}
try run()
'''])


if __name__ == "__main__":
    swift, node = shutil.which("swiftc"), shutil.which("node")
    if not swift or not node:
        raise SystemExit("This check needs Swift and Node.js.")
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        program, binary, sample = root / "main.swift", root / "run", root / "fixture.json"
        program.write_text(test_program())
        subprocess.run([swift, str(program), "-o", str(binary)], check=True)
        cases = subprocess.check_output([node, "-e", r'''
const vm = require("node:vm"), fs = require("node:fs")
const env = vm.createContext({})
vm.runInContext(fs.readFileSync("Calculations.js", "utf8"), env)
const cases = []
for (const [symbol, r] of Object.entries(require("./Examples.json"))) {
  for (const owns of [true, false]) {
    const report = JSON.parse(env.calculateAuryn(JSON.stringify({r, owns})))
    cases.push({symbol, owns, decision: report.atlas.decision, metrics: report.atlas.metrics,
                annual: report.annual, ttm: report.ttm})
  }
}
console.log(JSON.stringify(cases))
'''], cwd=APP)
        sample.write_bytes(cases)
        for zone in ("America/Chicago", "UTC", "Pacific/Kiritimati"):
            subprocess.run([str(binary), str(sample)], check=True, env={**os.environ, "TZ": zone})
