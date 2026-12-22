"""Exercise the exact chart traces and contract indexes with offline, synthetic inputs."""
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
from NewsChecks import declaration


def test_program():
    return "\n\n".join((
        "import Foundation\nimport CoreFoundation",
        declaration("Design", "func number("),
        declaration("Design", "func money("),
        declaration("Design", "func parseStamp("),
        declaration("Design", "func stampText("),
        declaration("Engine", "struct Datum:"),
        declaration("Research", "struct PriceHistory:"),
        declaration("Visuals", "func observationDomain("),
        declaration("Visuals", "private struct HistoryTrace "),
        declaration("Levels", "private struct PriceReferences {"),
        declaration("ResearchTools", "private struct OptionIndex:"),
        declaration("ResearchTools", "private struct ContractReadout {"),
        r'''
// Keep inferred private types inside the test functions.
private func checkTrace(_ size: Int, flat: Bool) {
    var bars: [PriceHistory.Point] = []
    for i in 0..<size {
        let value = flat ? 10.0 : Double((i * 521) % 953 + 1) / 16.0
        let volume: Double? = i % 5 == 0 ? nil : Double((i * 87) % 593)
        let candle = PriceHistory.Point(time: String(i), close: value, open: value,
                                        high: value + 1, low: value / 2, volume: volume)
        bars.append(candle)
    }
    let trace = HistoryTrace(points: bars, overlays: true)
    let domain = observationDomain(size)
    if size > 1 { precondition(domain.lowerBound == 0 && domain.upperBound == size - 1) }
    else { precondition(domain == (-1...1)) }
    precondition(trace.prices.count <= 512)
    precondition(trace.prices == Array(Set(trace.prices)).sorted())
    precondition(trace.volumes == Array(Set(trace.volumes)).sorted())
    precondition(trace.reduced == (size > 512))
    precondition(trace.prices.first == bars.indices.first)
    precondition(trace.prices.last == bars.indices.last)
    precondition(trace.supportsBars == (size <= 150))
    precondition(trace.floorPrice == (bars.map(\.close).min() ?? 0))
    precondition(trace.prices.map { bars[$0].close }.max() == bars.map(\.close).max())
    precondition(trace.volumes.compactMap { bars[$0].volume }.max() == bars.compactMap(\.volume).max())
    if size <= 512 {
        precondition(trace.prices == Array(bars.indices))
        precondition(trace.volumes == bars.indices.filter { bars[$0].volume != nil })
    } else {
        let step = (size + 254) / 255
        let selected = Set(trace.prices)
        let volumeMarks = Set(trace.volumes)
        for start in stride(from: 0, to: size, by: step) {
            let range = start..<min(size, start + step)
            let values = bars[range].map(\.close)
            let plotted = range.filter { selected.contains($0) }.map { bars[$0].close }
            precondition(values.min() == plotted.min() && values.max() == plotted.max())
            let peaks = range.filter { volumeMarks.contains($0) }.compactMap { bars[$0].volume }
            precondition(peaks.count <= 1 && peaks.first == bars[range].compactMap(\.volume).max())
        }
    }
    for period in [20,50,100,200] {
        let overlay = trace.meanIndices(period: period)
        if size < period { precondition(overlay.isEmpty); continue }
        precondition(overlay.first == period - 1 && overlay.last == size - 1)
        precondition(trace.mean(at: period - 2, period: period) == nil)
        for i in stride(from: period - 1, to: size, by: 13) {
            let actual = trace.mean(at: i, period: period)
            let total = bars[(i - period + 1)...i].reduce(0.0) { $0 + $1.close }
            precondition(actual == total / Double(period))
        }
    }
    let plain = HistoryTrace(points: bars, overlays: false)
    precondition(plain.prices == trace.prices && plain.volumes.isEmpty && plain.sums.isEmpty)
    precondition(plain.meanIndices(period: 20).isEmpty)
}

private func checkReferences() {
    let model: [String:Any] = [
        "price":["ema20":NSNull()],
        "advanced":["fib":["levels":[["ratio":0.618,"price":62],["ratio":0.382,"price":38]]]],
        "professional":["pivots":["p":54, "s1":0, "r1":72]]
    ]
    let sets = PriceReferences(Datum(model), advanced:true)
    precondition(sets.choices == [1,2] && sets.selected(0) == 1)
    precondition(sets.items(0).map(\.value) == [62,38])
    precondition(sets.items(2).map(\.id) == ["R1","Pivot"])
    let basic = PriceReferences(Datum(model), advanced:false)
    precondition(basic.choices.isEmpty && basic.items(2).isEmpty)
    let short = PriceReferences(Datum(["price":["ema20":110]]), advanced:true)
    precondition(short.selected(2) == 0 && short.items(2).map(\.value) == [110])
}

private func checkOptions() async {
    let expiry = "2028-04-21", later = "2028-05-19"
    func row(_ id: String, _ strike: Double, _ side: String, _ day: String, _ units: Int = 100) -> Datum {
        let value: [String:Any] = ["id": id, "expiry": day, "type": side,
                                  "strike": strike, "standard": true, "multiplier": units]
        return Datum(value)
    }
    let book = OptionIndex([
        row("late", 80, "call", later), row("put", 97, "put", expiry),
        row("a", 105, "call", expiry), row("b", 100, "call", expiry),
        row("c", 100, "call", expiry, 10), row("d", 0, "call", expiry),
        row("bad", .nan, "call", expiry), row("x", -1, "put", expiry), .empty,
        row("empty", 0, "call", "2028-06-01"), row("invalid", 100, "swap", "2028-06-02")
    ])
    precondition(book.dates == [expiry, later])
    precondition(book.preferredSide("put", on: later) == "call")
    precondition(book.preferredSide("put", on: expiry) == "put")
    let reference = row("APP280421C00105000", 105, "call", expiry)
    precondition(OptionIndex.accepts(reference, symbol: "APP"))
    precondition(!OptionIndex.accepts(reference, symbol: "AAPL"))
    precondition(!OptionIndex.accepts(row("APP280421C00105000", 115, "call", expiry), symbol: "APP"))
    precondition(!OptionIndex.accepts(row("APP280421C00105000", 105, "put", expiry), symbol: "APP"))
    precondition(!OptionIndex.accepts(row("APP280421C00105000", 105, "call", later), symbol: "APP"))
    precondition(!OptionIndex.accepts(row("unknown", 105, "call", expiry), symbol: "APP"))
    precondition(OptionIndex.accepts(row("BRK.B280421P00097300", 97.3, "put", expiry), symbol: "BRK-B"))
    let verified = await OptionIndex.verified(Datum([reference.raw]), symbol: "APP")
    let withheld = await OptionIndex.verified(Datum([reference.raw]), symbol: "AAPL")
    precondition(verified?.dates == [expiry] && withheld == nil)
    let fields: [String:Any] = ["strike":105, "type":"call", "expiry":expiry, "ask":1.15,
                                "volume":0, "iv":0.39, "gamma":0.00000032, "standard":false]
    let readout = ContractReadout(Datum(fields))
    precondition(readout.quote.map { $0[0] } == ["Ask","Volume","Implied volatility"])
    precondition(readout.quote[1][1] == "0" && readout.quote[2][1] == "39%")
    precondition(readout.sensitivities == [["Gamma", number(0.00000032, digits: 8)]])
    precondition(readout.details == [["Standard","No"]])
    let pageSize = OptionIndex.Series.pageSize
    for size in [0,1,8,9,13,16,17,220,1025] {
        let many = (0..<size).map { row(String($0), Double($0+1), "put", expiry) }
        let series = OptionIndex(many).series(expiry, "put")
        for near in [0,3,7,10,51,size/2,size-1] {
            let page = series.page(start: nil, nearest: near)
            if series.items.indices.contains(near) { precondition(page.indices.contains(near)) }
            precondition(page.count == min(size, pageSize))
            var full = page.map(\.id)
            var first = page.startIndex, last = page.endIndex
            while first > 0 {
                let before = series.page(start: first - pageSize, nearest: near)
                precondition(before.endIndex == first && first > before.startIndex)
                full = before.map(\.id) + full
                first = before.startIndex
            }
            while last < size {
                let after = series.page(start: last, nearest: near)
                precondition(after.startIndex == last && last < after.endIndex)
                full += after.map(\.id)
                last = after.endIndex
            }
            precondition(full == Array(0..<size))
        }
    }
    let calls = book.series(expiry, "call")
    precondition(calls.items.map(\.strike) == [100, 100, 105])
    precondition(calls.ids["b"] == 0 && calls.ids["c"] == 1)
    precondition(calls.standard.map { $0["id"].text } == ["b", "a"])
    precondition(book.series(expiry, "put").items.map(\.strike) == [97])
    precondition(book.series(later, "put").nearest(to: 90) == nil)
    precondition(calls.nearest(to: nil) == nil && calls.nearest(to: .nan) == nil)
    precondition(calls.nearest(to: 102.5) == 0)
    for step in 0...300 {
        let target = 90 + Double(step) / 10
        let expected = calls.items.indices.min {
            abs(calls.items[$0].strike - target) < abs(calls.items[$1].strike - target)
        }
        precondition(calls.nearest(to: target) == expected)
    }
}

for size in [0,1,12,19,20,149,150,151,200,512,513,1000,1260,12000] {
    checkTrace(size, flat: true)
    checkTrace(size, flat: false)
}
checkReferences()
await checkOptions()
print("Technical levels, 28 price histories, interval extremes, exact moving averages and contract identity, selection and pagination passed.")
'''))


if __name__ == "__main__":
    swift = shutil.which("swift")
    if not swift:
        raise SystemExit("Install a Swift toolchain to run the chart and contract checks.")
    with tempfile.TemporaryDirectory() as folder:
        source = Path(folder) / "main.swift"
        source.write_text(test_program())
        subprocess.run([swift, str(source)], check=True)
