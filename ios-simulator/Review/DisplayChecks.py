"""Exercise the exact app quote and compact formatters, with no account or network access."""
import shutil, subprocess, sys, tempfile
from pathlib import Path

sys.dont_write_bytecode = True
from NewsChecks import declaration

def test_program():
    items = ["import Foundation"]
    for name in ("func number(", "func money(", "func pct(", "func parseStamp(",
                 "struct Company:", "struct Quote:", "struct QuoteRow:"):
        items.append(declaration("Design", name))
    for name in ("private enum AlertInput {", "struct SmartPreferences:", "struct DeliverySettings:", "struct DeliveryStatus:"):
        items.append(declaration("Journal", name))
    items.append(declaration("Evidence", "func figure("))
    items.append(declaration("Workspace", "struct Workspace:"))
    for name in ("private extension Workspace.Position {", "struct PortfolioSummary {", "private func sharedPriorClose(",
                 "private struct HoldingGroup:", "private func weightText("):
        items.append(declaration("Portfolio", name))
    items.append(declaration("Overview", "struct DayMove:"))
    items.append(declaration("Performance", "private struct Curve:"))
    items.append(r'''
func checkAlerts() throws {
    let sample = #"{"settings":{"automatic":true,"email":false,"digest":false,"portfolioDrop":3.5,"quiet":true,"start":"22:00","end":"07:00","zone":"America/Chicago","preview":false},"capabilities":{"automatic":true,"email":true,"ios":false,"web":true,"vapid":""},"devices":[{"id":"abcd","platform":"ios"},{"id":"wxyz","platform":"web"}]}"#
    let state = try JSONDecoder().decode(DeliveryStatus.self, from: Data(sample.utf8))
    precondition(state.contains("abcd") && !state.contains("wxyz") && !state.contains("unknown"))
    precondition(state.settings.portfolioDrop == 3.5 && !state.settings.preview)
    precondition(state.portfolioPreset(hasAccess: true) == nil)
    let west = TimeZone(identifier: "America/Los_Angeles")!
    // Travel and old servers must never reschedule existing notifications.
    precondition(state.initialZone(west).settings.zone == "America/Chicago")
    var setup = state
    setup.zoneSaved = true
    precondition(setup.initialZone(west).settings.zone == "America/Chicago")
    setup.zoneSaved = false
    precondition(setup.initialZone(west).settings.zone == west.identifier)
    precondition(setup.initialZone(.gmt).settings.zone == "UTC")
    precondition(setup.initialZone(TimeZone(secondsFromGMT: 19800)!).settings.zone == "+05:30")
    let diagnostics = #""zoneSaved":true,"lastScan":"2026-12-21T15:25:00Z","recentTests":[{"channel":"ios","deviceId":"abcd","created":"2026-12-21T15:22:00Z","status":"accepted"},{"channel":"email","deviceId":null,"created":"2026-12-21T15:23:00Z","status":"queued"}],"devices":"#
    let loaded = try JSONDecoder().decode(DeliveryStatus.self, from: Data(sample.replacingOccurrences(of: #""devices":"#, with: diagnostics).utf8))
    precondition(loaded.lastScan != nil && loaded.zoneSaved == true)
    precondition(loaded.receipt("ios", installation:"ABCD")?.message == "Accepted by Apple")
    precondition(loaded.receipt("ios", installation:"wxyz") == nil)
    precondition(loaded.receipt("email", installation:"abcd")?.status == "queued")
    precondition(DeliveryStatus.safeTest(scope:"alerts", title:"Test notification", body:"AURYN notifications are working.", subtitle:""))
    precondition(!DeliveryStatus.safeTest(scope:"alerts", title:"Test notification", body:"AURYN notifications are working.", subtitle:"private"))
    precondition(!DeliveryStatus.safeTest(scope:"alerts", title:"Test notification", body:"private", subtitle:""))
    precondition(!DeliveryStatus.safeTest(scope:nil, title:"Test notification", body:"AURYN notifications are working.", subtitle:""))
    let eligible = DeliveryStatus.Capabilities(automatic: true, email: true, ios: true, portfolio: true, portfolioPreset: true)
    var clean = state.settings
    clean.automatic = false; clean.portfolioDrop = 0; clean.holdingMoves = false; clean.portfolioBrief = false
    let fresh = DeliveryStatus(capabilities: eligible, settings: clean, devices: [])
    precondition(fresh.portfolioPreset(hasAccess: false) == nil)
    var plan = fresh.portfolioPreset(hasAccess: true)!
    precondition(plan.automatic && plan.holdingMoves == true && plan.preview == false)
    precondition(plan.dailyMovePush == true)
    precondition(DeliveryStatus(capabilities: eligible, settings: plan, devices: []).confirms(plan))
    var altered = plan
    altered.email = false
    precondition(!DeliveryStatus(capabilities: eligible, settings: altered, devices: []).confirms(plan))
    var prior = clean
    prior.email = true; prior.digest = true; prior.portfolioDrop = 3
    let carried = DeliveryStatus(capabilities: eligible, settings: prior, devices: []).portfolioPreset(hasAccess: true)!
    precondition(carried.dailyEmailOnly == nil && carried.digest && carried.portfolioDrop == 3 && carried.email)
    precondition(plan.dailyEmailOnly == true && plan.portfolioBrief == true && plan.email && plan.zone == clean.zone)
    precondition(DeliveryStatus(capabilities: eligible, settings: plan, devices: []).portfolioPreset(hasAccess: true) == nil)
    var ended = plan
    ended.setAutomatic(false)
    precondition(!ended.email && ended.dailyEmailOnly == false && !ended.usesHoldingAlerts && ended.dailyMovePush == nil)
    ended = plan; ended.setBrief(false)
    precondition(!ended.email && ended.dailyEmailOnly == false && ended.holdingMoves == true)
    plan.setEmail(false)
    precondition(plan.portfolioBrief == false && plan.dailyEmailOnly == false)
    let inbox = DeliveryStatus.Capabilities(automatic: true, email: false, ios: false, portfolio: true, portfolioPreset: true)
    let limited = DeliveryStatus(capabilities: inbox, settings: clean, devices: []).portfolioPreset(hasAccess: true)!
    precondition(limited.holdingMoves == true && limited.portfolioBrief == false && !limited.email)
    let encoded = try JSONEncoder().encode(state.settings)
    let decoded = try JSONDecoder().decode(DeliverySettings.self, from: encoded)
    precondition(state.settings == decoded)
    for rule in ["company-news", "analyst-news", "insider-news", "pace-change", "new-filing"] {
        precondition(AlertInput.threshold(rule, "", "APP") == 0)
    }
    for bad in ["", "nan", "inf", "-1", "0.009", "100.01"] {
        precondition(AlertInput.threshold("day-down", bad, "APP") == nil)
    }
    precondition(AlertInput.threshold("day-down", "10", "IREN") == 10)
    precondition(AlertInput.threshold("day-up", "1000", "HIMS") == 1000)
    precondition(AlertInput.threshold("day-up", "1001", "HIMS") == nil)
    precondition(AlertInput.threshold("atlas-change", "0.1", "SAP") == 0.1)
    precondition(AlertInput.threshold("atlas-change", "10.01", "SAP") == nil)
    precondition(AlertInput.threshold("monthly-zone", "0", "APP") == 0)
    precondition(AlertInput.threshold("exposure-approach", "10", "BTC/USD") == nil)
}
try checkAlerts()
let monday = parseStamp("2026-12-21T13:50:00Z")!
func latePrice(_ symbol: String, _ stamp: String, previous: Double? = nil) -> QuoteRow {
    let quote = Quote(price: 491.71,changePct: 0,currency: "USD",asOf: stamp,session: "Last available quote",source: "Delayed",stale: true,previousClose: previous)
    return QuoteRow(company: Company(symbol: symbol,name: nil,exchange: nil,sector: nil,description: nil),quote: quote)
}
let closing = latePrice("APP","2026-12-18T21:00:00Z")
precondition(closing.caption(at: monday).hasPrefix("At close") && closing.closeStamp == "2026-12-18")
precondition(closing.dayMove(symbol: "APP") == nil)
precondition(latePrice("APP","2026-12-18T21:00:00Z",previous:490).dayMove(symbol: "APP")! > 0)
precondition(closing.caption(at: parseStamp("2026-12-21T14:30:00Z")!).hasPrefix("Prior close"))
precondition(latePrice("BTC/USD","2026-12-18T21:00:00Z").closeStamp == nil)
precondition(latePrice("NBIS","2026-07-10T20:00:00Z").caption(at: parseStamp("2026-07-13T12:30:00Z")!).hasPrefix("At close"))
precondition(latePrice("ASTS","2026-12-18T18:22:00Z").caption(at: monday).hasPrefix("Stale"))
print("Portfolio presets, revocation, daily-only mail and regular-session quote dates passed.")
func makeQuote(price: Double = 101, move: Double? = 0, previous: Double? = 100,
               currency: String = "USD", date: String? = "2025-12-01") -> QuoteRow {
    let quote = Quote(price: price, changePct: move, currency: currency,
        asOf: date, session: nil, source: nil, stale: false, previousClose: previous)
    return QuoteRow(company: nil, quote: quote)
}
precondition(makeQuote().dayMove(symbol: "APP") == 1)
precondition(makeQuote(price: 100).dayMove(symbol: "IREN") == 0)
precondition(makeQuote(move: 2.5).dayMove(symbol: "APP") == 1)
precondition(makeQuote(move: 2.5, previous: nil).dayMove(symbol: "APP") == 2.5)
precondition(makeQuote(price: 12.56, move: -96.9, previous: 405).dayMove(symbol: "IREN") == nil)
precondition(makeQuote(price: 99, move: nil).dayMove(symbol: "HIMS") == -1)
precondition(makeQuote(move: nil, previous: 0).dayMove(symbol: "SAP") == nil)
precondition(makeQuote(move: nil, previous: nil).dayMove(symbol: "ASTS") == nil)
precondition(makeQuote(move: nil).dayMove(symbol: "BTC/USD") == nil)
precondition(makeQuote().dayMove(symbol: "ETH/USD") == 0)
precondition(makeQuote(currency: "EUR").dayMove(symbol: "SAP") == nil)
precondition(makeQuote(price: .nan).dayMove(symbol: "APP") == nil)
precondition(makeQuote(date: nil).dayMove(symbol: "APP") == nil)
precondition(makeQuote(date: "2999-12-31").dayMove(symbol: "APP") == nil)
precondition(pct(nil) == "—" && pct(.nan) == "—")
precondition(pct(0) == "0%" && pct(0.00001) != pct(0))
precondition(pct(0.00001) != pct(-0.00001) && pct(0.001) != "+0%")
precondition(figure(2_827_248_000) == number(2.827248) + "B")
precondition(figure(2_653_469_000) == number(2.653469) + "B")
precondition(figure(1_912_340_000) == number(1.91234) + "B")
precondition(figure(1_500_000, "%").hasSuffix("M%"))
precondition(figure(1_500_000, "ratio").hasSuffix("M×"))
precondition(figure(nil) == "—" && figure(.infinity) == "—")
func verifyHoldings() {
    func lot(_ id: String, _ symbol: String, _ quantity: Double, _ cost: Double,
             _ currency: String? = "USD", _ asset: String = "stock") -> Workspace.Position {
        Workspace.Position(id: id, symbol: symbol, quantity: quantity,
                           cost: cost, currency: currency, assetType: asset)
    }
    let rows = [lot("1","APP",2,90), lot("2","APP",3,100),
                lot("3","IREN",4,0), lot("4","USD",25,0,"USD","cash")]
    let quotes = ["APP": makeQuote(price: 110), "IREN": makeQuote(price: 20)]
    let matches = ["APP": closing, "IREN": latePrice("IREN","2026-12-18T21:00:00Z")]
    precondition(PortfolioSummary(rows, matches).sharedCloseLabel == closing.quoteCaption)
    precondition(PortfolioSummary(rows, ["APP": closing]).sharedCloseLabel == nil)
    let summary = PortfolioSummary(rows, quotes)
    precondition(summary.priced == 2 && summary.count == 2)
    precondition(summary.lotCount == 3 && summary.pricedWithCost == 2)
    precondition(summary.value == 630 && summary.cash == 25 && !summary.partialCash)
    precondition(summary.basis == 480 && summary.change == 70)
    precondition(summary.weights.count == 2 && summary.weights[0].0 == "APP" && summary.weights[0].1 == 550)
    precondition(weightText(0.0001) == "<" + number(0.1) + "%")
    precondition(weightText(0.0001, detailed: true) == number(0.01) + "%")
    precondition(weightText(0) == number(0) + "%" && weightText(.infinity) == "—")
    let group = HoldingGroup.make(rows, editing: false)
    precondition(group.count == 3 && group[0].count == 2 && group[0].item.cost == 96)
    precondition(HoldingGroup.make(rows, editing: true).map(\.id) == rows.map(\.id))
    let partial = PortfolioSummary(rows + [lot("5","EUR",83,0,"EUR","cash")],
                                   ["APP": makeQuote(price: 110)])
    precondition(partial.count == 2 && partial.priced == 1 && partial.value == 550)
    precondition(partial.partialCash && partial.cash == 25)
    let mixed = HoldingGroup.make([rows[0], lot("6","APP",1,45,"EUR")], editing: false)
    precondition(mixed.count == 1 && mixed[0].item.currency == nil && mixed[0].item.cost == 0)

    // Price-only responses have no Company object. Use the supplied ticker,
    // and order ties deterministically without filling in missing data.
    let moves = DayMove.ranked(["IREN","APP","SAP","BTC/USD"], quotes: [
        "IREN": makeQuote(price: 99, move: nil), "APP": makeQuote(),
        "SAP": makeQuote(currency: "EUR"), "BTC/USD": makeQuote(move: nil)])
    precondition(moves.map(\.symbol) == ["APP","IREN"] && moves.map(\.change) == [1,-1])
    let curve = Curve(points: [.init(time: "2025-01-02", value: 100),
                               .init(time: "2025-01-03", value: 125)], symbol: nil, gap: nil)
    precondition(curve.change(0) == 0 && curve.change(1) == 25 && curve.change(2) == nil)
    precondition(curve.plotIndices == [0, 1])

    // Opposite extremes in a single interval must survive sampling. An
    // omitted intermediate close must still be selectable at its exact value.
    let history = (0..<502).map { i -> Curve.Point in
        let value: Double = i == 152 ? 7 : (i == 153 ? 201 : 100)
        return Curve.Point(time: String(i), value: value)
    }
    let long = Curve(points: history, symbol: nil, gap: nil)
    let ids = long.plotIndices
    precondition(ids.count <= 256 && ids.first == 0 && ids.last == 501)
    precondition(ids == Set(ids).sorted() && ids.contains(152) && ids.contains(153))
    precondition(!ids.contains(151) && long.change(151) == 0 && long.change(502) == nil)
}
verifyHoldings()
print("Quotes, multi-lot coverage, weighted costs, daily moves, curves and compact formatting passed.")
''')
    return "\n\n".join(items)

if __name__ == "__main__":
    tool = shutil.which("swift")
    if not tool:
        raise SystemExit("Install a Swift toolchain to run the display checks.")
    with tempfile.TemporaryDirectory() as folder:
        source = Path(folder) / "main.swift"
        source.write_text(test_program())
        subprocess.run([tool, str(source)], check=True)
