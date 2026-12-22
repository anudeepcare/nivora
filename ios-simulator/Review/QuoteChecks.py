"""Run the app's actual observable quote book in an isolated, offline Swift executable."""
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from NewsChecks import declaration

def test_program():
    fragments = ["import Foundation\nimport Observation\nimport CoreFoundation"]
    for name in ("func number(", "func money(", "func parseStamp(",
                 "struct Company:", "struct Quote:", "struct QuoteRow:"):
        fragments.append(declaration("Design", name))
    fragments.append(declaration("Workspace", "@MainActor @Observable final class LiveQuoteBook"))
    fragments.append(declaration("Workspace", "@MainActor @Observable final class WorkspaceActivity"))
    fragments.append(declaration("Engine", "struct Datum:"))
    fragments.append(declaration("Workspace", "enum QuoteSelection"))
    fragments.append(declaration("Workspace", "private actor PriceStreamDecoder"))
    fragments.append(declaration("Workspace", "@MainActor @Observable final class SymbolReading<"))
    fragments.append(declaration("Workspace", "@MainActor final class SymbolReadings<"))
    fragments.append(r"""
final class Flag: @unchecked Sendable {
    private let lock = NSLock()
    private var fired = false
    func mark() { lock.lock(); fired = true; lock.unlock() }
    var changed: Bool { lock.lock(); defer { lock.unlock() }; return fired }
}

@main struct QuoteTests {
    static func row(_ symbol: String, _ price: Double, stale: Bool = false) -> QuoteRow {
        let q = Quote(price: price, changePct: nil, currency: "USD", asOf: "2025-12-11",
                      session: "closed", source: "Example", stale: stale, previousClose: 10)
        return QuoteRow(company: Company(symbol: symbol, name: nil, exchange: nil,
                                         sector: nil, description: nil), quote: q)
    }
    @MainActor static func sessions() throws {
        let symbol = "APP"
        let company = row(symbol,100).company
        var eastern = Calendar(identifier: .gregorian)
        eastern.timeZone = TimeZone(identifier: "America/New_York")!
        func date(_ s: String) -> Date { parseStamp(s)! }
        func sample(_ s: String, _ session: String = "Regular close",
                    price: Double = 100, base: Double? = 80, stale: Bool = true) -> QuoteRow {
            QuoteRow(company: company, quote: Quote(price: price, changePct: 0, currency: "USD",
                     asOf: s, session: session, source: "EODHD · delayed / indicative",
                     stale: stale, previousClose: base))
        }
        func apply(_ base: QuoteRow, _ stamp: String, _ price: Double, _ label: String) -> QuoteRow {
            let now = date(stamp)
            let tick = PriceStreamDecoder.Tick(symbol: symbol, price: price, change: 8888,
                   stamp: stamp, date: now, session: "Live · " + label)
            return tick.applying(to: base, now: now, calendar: eastern)!
        }
        let friday = sample("2026-12-18T21:00:00Z")
        let monday = date("2026-12-21T13:50:00Z")
        precondition(friday.caption(at: monday).hasPrefix("At close"))
        precondition(friday.missingExtended(at: monday) == "No premarket price")
        precondition(friday.missingExtended(at: date("2026-12-21T14:30:00Z")) == nil)
        precondition(friday.missingExtended(at: date("2026-12-18T22:30:00Z")) == "No after-hours price")
        precondition(friday.missingExtended(at: date("2026-12-25T13:30:00Z")) == nil)
        precondition(friday.missingExtended(at: date("2026-12-24T18:30:00Z")) == "No after-hours price")
        precondition(friday.missingExtended(at: date("2026-12-24T22:00:00Z")) == nil)
        precondition(friday.missingExtended(at: date("2026-07-01T08:01:00Z")) == "No premarket price")
        precondition(friday.missingExtended(at: date("2026-07-03T11:00:00Z")) == nil)
        precondition(sample("2026-12-18T20:59:00Z","Delayed quote").caption(at: monday).hasPrefix("Last price"))
        precondition(sample("2026-12-18T18:00:00Z","Delayed quote").caption(at: monday).hasPrefix("Stale"))
        let post = apply(friday,"2026-12-18T23:35:10Z",102,"after-hours")
        precondition(post.extendedSession == "After-hours")
        precondition(abs(post.afterHoursMove! - 2) < 1e-8 && abs(post.change! - 27.5) < 1e-8)
        precondition(post.caption(at: post.date!).hasPrefix("After-hours"))
        precondition(post.missingExtended(at: post.date!) == nil)
        let midnight = apply(post,"2026-12-19T00:00:00Z",103,"after-hours")
        precondition(midnight.sessionMarker() == nil && midnight.confirmedClose == 100)
        let pre = apply(midnight,"2026-12-21T13:50:00Z",105,"premarket")
        precondition(pre.extendedSession == "Premarket" && pre.quote?.sessionClose == nil)
        precondition(pre.quote?.previousClose == 100 && abs(pre.change! - 5) < 1e-8)
        precondition(pre.missingExtended(at: monday) == nil)
        precondition(pre.caption(at: monday).hasPrefix("Premarket"))
        precondition(pre.caption(at: monday.addingTimeInterval(125)).contains("Stale"))
        let untimed = sample("2026-12-18")
        precondition(apply(untimed,"2026-12-21T13:50:00Z",105,"premarket").change == nil)
        let unknown = sample("2026-12-21T13:45:00Z", "Premarket · delayed", base: nil, stale: false)
        precondition(unknown.change == nil && unknown.caption(at:monday).hasPrefix("Premarket · Delayed · "))
        // Local display can cross dates, years or DST without moving a session boundary.
        let us = Locale(identifier: "en_US")
        let uk = Locale(identifier: "en_GB")
        let central = TimeZone(identifier: "America/Chicago")!
        let west = TimeZone(identifier: "America/Los_Angeles")!
        let india = TimeZone(identifier: "Asia/Kolkata")!
        let tokyo = TimeZone(identifier: "Asia/Tokyo")!
        func local(_ value: QuoteRow, _ zone: TimeZone, _ locale: Locale = Locale(identifier:"en_US"), _ now: Date? = nil) -> String {
            let text = value.caption(at: now ?? value.date!, timeZone: zone, locale: locale)
            precondition(!text.contains(" ET") && !text.contains(" EST") && !text.contains(" EDT"))
            return text.filter { !$0.isWhitespace }
        }
        let live = apply(pre,"2026-12-21T15:17:00Z",109,"regular")
        precondition(local(live, central) == "Lasttrade·9:17AM")
        precondition(local(live, west) == "Lasttrade·7:17AM")
        precondition(local(live, eastern.timeZone) == "Lasttrade·10:17AM")
        precondition(local(live, india, uk) == "Lasttrade·20:47")
        precondition(local(live, tokyo) == "Lasttrade·12:17AM")
        precondition(local(live, central, us, live.date!.addingTimeInterval(121)) == "Stale·9:17AM")
        precondition(local(pre, west) == "Premarket·5:50AM")
        precondition(local(unknown, central) == "Premarket·Delayed·7:45AM")
        precondition(local(post, central) == "After-hours·5:35PM")
        precondition(local(midnight, central) == "After-hours·6:00PM")
        precondition(midnight.chartDay(for: symbol) == "2026-12-18")
        let summer = sample("2026-07-01T15:17:00Z", "Delayed quote", stale: false)
        precondition(local(summer, central) == "Delayed·10:17AM")
        precondition(local(untimed,tokyo) == "AsofDec18")
        precondition(local(friday,tokyo,us,monday) == "Atclose·Dec18")
        precondition(local(sample("2026-12-18T00:00:00Z"),west,us,monday) == "AsofDec18")
        precondition(!local(sample("2026-12-19"),india).contains(":"))
        let preview = QuoteRow(company: company, quote: Quote(price: 22, changePct: 0, currency: "USD",
            asOf: "2026-10-16T20:00:00Z", session: "Illustrative close", source: "Synthetic preview", stale: false))
        precondition(local(preview, tokyo, us, monday) == "Sample·Oct16")
        let rollover = sample("2026-12-18T23:58:00Z", "After-hours · delayed", stale: false)
        let midnightUK = date("2026-12-19T00:03:00Z")
        precondition(local(rollover, .gmt, uk, midnightUK) == "After-hours·Delayed·18Dec·23:58")
        precondition(rollover.compactStamp(at:midnightUK,timeZone:.gmt,locale:uk) == "18 Dec")
        precondition(live.compactStamp(at:live.date!,timeZone:india,locale:uk) == "20:47")
        precondition(friday.compactStamp(at:monday,timeZone:tokyo,locale:us) == "Dec 18")
        let yearEnd = sample("2025-12-31T23:57:00Z", "After-hours · delayed", stale: false)
        precondition(local(yearEnd, .gmt, uk, date("2026-01-01T00:03:00Z")).contains("31Dec2025"))
        print("Local clocks passed in Chicago, Los Angeles, New York, Kolkata, Tokyo and UTC, including DST, 24-hour time, day and year rollover.")
        let fallback = sample("2026-12-21T13:50:20Z","Last available quote")
        precondition(fallback.extendedSession == nil)
        precondition(QuoteSelection.preferred(fallback, pre, for: symbol) == pre)
        precondition(QuoteSelection.preferred(pre, fallback, for: symbol) == pre)
        precondition(apply(fallback,"2026-12-21T13:50:00Z",105,"premarket").price == 105)
        let replacement = sample("2026-12-21T14:32:00Z","Delayed quote")
        precondition(QuoteSelection.preferred(pre, replacement, for: symbol) == replacement)
        let data = #"{"company":{"symbol":"APP"},"quote":{"price":99,"asOf":"2026-12-18T22:34:00Z","session":"After-hours · delayed","currency":"USD","sessionClose":100,"previousClose":90}}"#
        let delayed = try JSONDecoder().decode(QuoteRow.self, from: Data(data.utf8))
        precondition(abs(delayed.afterHoursMove! + 1) < 1e-8 && abs(delayed.change! - 10) < 1e-8)
        let book = LiveQuoteBook()
        let saved = (1...35).map { "SYM" + String($0) }
        let first = UUID(), second = UUID()
        book.select(symbol, id: first, seed: friday)
        precondition(book.streamList([]) == [symbol] && book.rows.isEmpty)
        precondition(book.streamList(saved).last == symbol && book.streamList(saved).count == 30)
        precondition(Set(book.streamList([symbol] + saved)).count == 30)
        book.updateFocus(pre, symbol: symbol)
        book.select(symbol, id: second, seed: friday)
        book.deselect(first)
        precondition(book.research(symbol) == pre && book.quote(for: symbol) == nil)
        book.deselect(second)
        precondition(book.research(symbol) == nil && book.streamList(saved) == Array(saved.prefix(30)))
        print("Pre/post, two close bases, midnight, DST, holiday, early close, missing feeds, snapshot order and unsaved research passed.")
    }
    @MainActor static func main() async throws {
        try sessions()
        let decoder = PriceStreamDecoder()
        let frame = #"data: {"type":"prices","ticks":[{"symbol":"APP","price":11,"asOf":"2025-12-11T19:00:00Z","changePct":999},{"symbol":"OTHER","price":13,"asOf":"2025-12-11"},{"symbol":"APP","price":0,"asOf":"2025-12-11"},{"symbol":"APP","price":true,"asOf":"2025-12-11"},{"symbol":"APP","price":1,"asOf":"invalid"},{"symbol":"BTC/USD","price":42,"changePct":-3,"asOf":"2025-12-12T14:00:00Z"}]}"#
        let trades = try await decoder.frame(frame, allowed: ["APP", "BTC/USD"]).ticks
        precondition(trades.map(\.symbol) == ["APP","BTC/USD"])
        var day = Calendar(identifier: .gregorian)
        day.timeZone = TimeZone(identifier: "America/New_York")!
        let base = row("APP", 10), trade = trades[0]
        let updated = trade.applying(to: base, now: trade.date, calendar: day)!
        let wrong = row("SAP", 999)
        precondition(trade.applying(to: wrong, now: trade.date, calendar: day) == nil)
        precondition(QuoteSelection.preferred(base, updated, for: "APP") == updated)
        precondition(QuoteSelection.preferred(updated, base, for: "APP") == updated)
        precondition(QuoteSelection.preferred(base, wrong, for: "APP") == base)
        precondition(QuoteSelection.preferred(wrong, nil, for: "APP") == nil)
        let stale = row("APP", 8, stale: true)
        precondition(QuoteSelection.preferred(base, stale, for: "APP") == base)
        precondition(QuoteSelection.preferred(stale, base, for: "APP") == base)
        let undated = QuoteRow(company: base.company, quote: Quote(price: 100, changePct: 999, currency: "USD",
                  asOf: nil, session: nil, source: nil, stale: false, previousClose: nil))
        precondition(QuoteSelection.preferred(base, undated, for: "APP") == base)
        precondition(QuoteSelection.preferred(nil, undated, for: "APP") == nil)
        let friday = parseStamp("2026-12-18T21:00:00Z")!
        let monday = parseStamp("2026-12-21T13:50:00Z")!
        precondition(QuoteSelection.interval(for: ["APP"], at: friday) == 120)
        precondition(QuoteSelection.interval(for: ["APP"], at: friday.addingTimeInterval(86400)) == 900)
        precondition(QuoteSelection.interval(for: ["APP","BTC/USD"], at: friday.addingTimeInterval(86400)) == 120)
        precondition(QuoteSelection.interval(for: ["APP"], at: monday) == 120)
        for (stamp, seconds) in [
            ("2026-12-21T08:59:59Z", 900), ("2026-12-21T09:00:00Z", 120),
            ("2026-12-22T00:59:59Z", 120), ("2026-12-22T01:00:00Z", 900),
            ("2026-12-24T21:59:59Z", 120), ("2026-12-24T22:00:00Z", 900),
            ("2026-12-25T16:00:00Z", 900), ("2026-07-01T08:00:00Z", 120)
        ] {
            let instant = parseStamp(stamp)!
            precondition(QuoteSelection.interval(for: ["APP"], at: instant) == Double(seconds))
            precondition(QuoteSelection.interval(for: ["APP", "BTC/USD"], at: instant) == 120)
        }
        let holdings = ["APP", "HIMS"]
        precondition(QuoteSelection.nextCheck(for: holdings, since: nil, at: monday) == 0)
        for (elapsed, delay) in [(-1,0), (0,60), (77,43), (119,1), (120,0), (121,0)] {
            let prior = monday.addingTimeInterval(-Double(elapsed))
            precondition(QuoteSelection.nextCheck(for: holdings, since: prior, at: monday) == Double(delay))
        }
        print("Receipt clock, wake-up deadlines, US holidays and short sessions checked.")
        print("Quote ordering, instrument identity, undated rejection and premarket/weekend scheduling passed.")
        precondition(updated.quote?.price == 11 && abs(updated.quote!.changePct! - 10) < 1e-9)
        precondition(trade.applying(to: updated, now: trade.date, calendar: day) == nil)
        precondition(trade.applying(to: base, now: trade.date.addingTimeInterval(121), calendar: day) == nil)
        precondition(trade.applying(to: base, now: trade.date.addingTimeInterval(-11), calendar: day) == nil)
        let crypto = trades[1].applying(to: row("BTC/USD", 44), now: trades[1].date, calendar: day)!
        precondition(crypto.quote?.changePct == -3 && crypto.quote?.previousClose == nil)
        for bad in ["", "data: malformed", frame + String(repeating: " ", count: 65536)] {
            let skipped = try await decoder.frame(bad, allowed: ["APP"])
            precondition(skipped.ticks.isEmpty && !skipped.reconnecting)
        }
        let heartbeat = try await decoder.frame(#"data: {"type":"heartbeat"}"#, allowed: ["APP"])
        precondition(heartbeat.ticks.isEmpty && !heartbeat.reconnecting)
        let retry = try await decoder.frame(#"data: {"type":"status","status":"reconnecting"}"#, allowed: ["APP"])
        precondition(retry.ticks.isEmpty && retry.reconnecting)
        do {
            _ = try await decoder.frame(#"data: {"type":"status","status":"unavailable"}"#, allowed: ["APP"])
            fatalError("Stream outage ignored")
        } catch let error as URLError { precondition(error.code == .resourceUnavailable) }
        print("Price stream filtering, freshness, daily base, crypto, malformed frames and outage handling passed.")
        let signals = SymbolReadings<Int>()
        let changed = Flag(), other = Flag(), reset = Flag()
        _ = withObservationTracking { signals["APP"] } onChange: { changed.mark() }
        _ = withObservationTracking { signals["SAP"] } onChange: { other.mark() }
        signals["APP"] = 3
        precondition(changed.changed && !other.changed)
        _ = withObservationTracking { signals["APP"] } onChange: { reset.mark() }
        signals.removeAll()
        precondition(reset.changed && signals["APP"] == nil)
        signals["SAP"] = 1
        precondition(signals["SAP"] == 1)
        let book = LiveQuoteBook()
        let activity = WorkspaceActivity()
        let busy = Flag(), writing = Flag()
        _ = withObservationTracking { activity.busy } onChange: { busy.mark() }
        _ = withObservationTracking { activity.writing } onChange: { writing.mark() }
        let readers = (0..<500).map { _ in Flag() }
        for (index, reader) in readers.enumerated() {
            _ = withObservationTracking { book.quote(for: "ROW" + String(index)) } onChange: { reader.mark() }
        }
        activity.busy = true
        precondition(busy.changed && !writing.changed)
        activity.writing = true
        precondition(writing.changed && readers.allSatisfy { !$0.changed })
        print("Busy and save observers updated independently. Zero price rows notified.")
        let first = ["APP":row("APP",11), "HIMS":row("HIMS",9)]
        precondition(book.install(first))
        let portfolio = Flag(), app = Flag(), hims = Flag(), missing = Flag()
        _ = withObservationTracking { book.rows.count } onChange: { portfolio.mark() }
        _ = withObservationTracking { book.quote(for:"APP")?.price } onChange: { app.mark() }
        _ = withObservationTracking { book.quote(for:"HIMS")?.price } onChange: { hims.mark() }
        _ = withObservationTracking { book.quote(for:"SAP")?.price } onChange: { missing.mark() }
        book.status = .receiving
        book.receivedAt = monday
        book.checkedAt = monday.addingTimeInterval(4)
        precondition(book.quote(for: "APP")?.quote?.asOf == "2025-12-11")
        book.updating = true
        precondition(!book.install(first) && !book.install(first, changed:["APP"]))
        precondition(!portfolio.changed && !app.changed && !hims.changed && !missing.changed)
        var tick = first
        tick["APP"] = row("APP",12)
        precondition(book.install(tick, changed:["APP"]))
        precondition(portfolio.changed && app.changed && !hims.changed && !missing.changed)
        precondition(book.quote(for:"APP")?.price == 12 && book.quote(for:"HIMS")?.price == 9)
        let appearance = Flag()
        _ = withObservationTracking { book.quote(for:"SAP")?.price } onChange: { appearance.mark() }
        tick["SAP"] = row("SAP",20)
        precondition(book.install(tick, changed:["SAP"]) && appearance.changed && missing.changed && !hims.changed)
        tick["HIMS"] = row("HIMS",9,stale:true)
        precondition(book.install(tick, changed:["HIMS"]) && hims.changed)
        let cleared = Flag()
        _ = withObservationTracking { book.quote(for:"SAP")?.price } onChange: { cleared.mark() }
        precondition(book.install([:]) && cleared.changed && book.rows.isEmpty)
        precondition(book.quote(for:"SAP") == nil && book.quote(for:"APP") == nil)
        precondition(book.install(first) && book.quote(for:"APP")?.price == 11)
        // Count actual Observation callbacks rather than assuming UI frame rates.
        let priceRows = (0..<500).map { _ in Flag() }
        for (index, flag) in priceRows.enumerated() {
            _ = withObservationTracking { book.quote(for: "TEST" + String(index)) } onChange: { flag.mark() }
        }
        var more = first
        more["TEST34"] = row("TEST34",23)
        precondition(book.install(more))
        precondition(priceRows[34].changed && priceRows.filter { $0.changed }.count == 1)
        print("Only 1 of 500 waiting quote observers was notified.")
        print("Price observations, unchanged batches, metadata and sign-out reset passed.")
    }
}
""")
    return "\n\n".join(fragments)

if __name__ == "__main__":
    swiftc = shutil.which("swiftc")
    if not swiftc:
        raise SystemExit("Install Swift to check price observation.")
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        path, executable = folder / "Quotes.swift", folder / "Quotes"
        path.write_text(test_program())
        flags = ["-use-ld=lld"] if sys.platform == "linux" and shutil.which("ld.lld") else []
        subprocess.run([swiftc, *flags, "-parse-as-library", str(path), "-o", str(executable)], check=True)
        subprocess.run([str(executable)], check=True)
