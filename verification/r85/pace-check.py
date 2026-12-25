"""Private R85 Pace verification, US equities.

Run python3 verification/r85/pace-check.py after replay-private.mjs. From the web
root, private inputs default to ../audit85 and ../eod250. AURYN_AUDIT_DIR,
EODHD_EXPORT_DIR, AURYN_AUDIT_SAMPLE and AURYN_PACE_OUT override these defaults.
The checker never imports the JS runtime or the pre-normalized research report.
It shares the fixed classification weights, not the production interpreter.
"""
import calendar
import csv
import json
import math
import os
import re
import struct
from collections import Counter
from datetime import date, datetime, time, timedelta, timezone
from functools import lru_cache
from pathlib import Path
from statistics import fmean, median, pstdev, stdev
from zoneinfo import ZoneInfo

HERE = Path(__file__).resolve().parent
MODEL = json.loads((HERE.parents[1] / "lib/pace-model-v7.json").read_text())
NY = ZoneInfo("America/New_York")
ORIGINAL = set("""AAPL AMD AMZN APP ASTS AVGO BABA BAC CBRS CEG CIFR COIN COST CRDO
CRWD CRWV CVNA DIS FPS GOOGL HIMS HOOD IREN JPM KTOS MELI META MP MSFT MU NBIS
NFLX NOW NVDA OKLO ORCL PANW PGY PLTR RBLX SAP SE SHOP SNOW SOFI TSLA UBER UNH
USAR VRT VST XOM ZETA""".split())


def read_source(folder, symbol, at, quality=None):
    """Rebuild split-only prices. Split-day bars are already on the new basis."""
    day = at.astimezone(timezone.utc).date()
    local = at.astimezone(NY)
    last_day = local.date() - timedelta(days=int(local.hour < 17))
    actions = {}
    ratios = json.loads((folder / (symbol + ".splits.json")).read_text())
    if not isinstance(ratios, list):
        raise ValueError("missing split history")
    for item in ratios:
        effective = date.fromisoformat(item["date"])
        if effective > day:
            continue
        x, y = map(float, item["split"].split("/"))
        if x <= 0 or y <= 0 or not math.isfinite(x / y):
            raise ValueError("invalid split ratio")
        if actions.setdefault(effective, y / x) != y / x:
            raise ValueError("ambiguous split date")

    prices, conflicts, adjusted = {}, set(), {}
    duplicate = discarded = 0
    with (folder / (symbol + ".daily.csv")).open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            try:
                stamp = date.fromisoformat(row["Date"])
                if stamp.weekday() >= 5 or stamp > last_day or stamp in conflicts:
                    continue
                factor = math.prod(scale for d, scale in actions.items() if d > stamp)
                candle = tuple(float(row[key]) * factor for key in ("Open", "High", "Low", "Close"))
            except (TypeError, ValueError):
                discarded += 1
                continue
            o, h, low, c = candle
            if not all(math.isfinite(x) and x > 0 for x in candle) or not (low <= min(o, c) <= max(o, c) <= h):
                discarded += 1
                continue
            try:
                total_return = float(row["Adjusted_close"])
                if math.isfinite(total_return) and total_return > 0:
                    adjusted[stamp] = total_return
            except (KeyError, ValueError, TypeError):
                pass
            try:
                volume = max(float(row["Volume"]), 0)
            except (KeyError, TypeError, ValueError):
                volume = 0
            if stamp in prices:
                duplicate += 1
                if prices[stamp][:4] != candle:
                    del prices[stamp]
                    conflicts.add(stamp)
                    continue
                if prices[stamp][4] != volume:
                    volume = 0
            prices[stamp] = (*candle, volume)
    if not prices:
        raise ValueError("no valid settled bars")
    ordered = sorted(prices.items())
    if quality is not None:
        # The separate dividend-adjusted column is a quality check only. A
        # distribution on the effective date can also change this comparison.
        crossing = []
        for (d1, a), (d2, b) in zip(ordered, ordered[1:]):
            if d2 in actions and d1 in adjusted and d2 in adjusted:
                error = abs((b[3]/a[3])/(adjusted[d2]/adjusted[d1])-1)
                crossing.append(100*error)
        quality.update(last=ordered[-1][0].isoformat(), invalidOHLC=discarded, duplicateDays=duplicate,
                       conflictingDays=len(conflicts), splitTransitionsChecked=len(crossing),
                       splitMaxRelativeDifferencePct=round(max(crossing), 7) if crossing else None,
                       zeroVolumeBars=sum(b[4]==0 for d,b in ordered),
                       zeroVolumeRecent=sum(b[4]==0 for d,b in ordered[-252:]))
    return ordered, len(actions)


def month(d):
    return d.year * 12 + d.month - 1


@lru_cache(None)
def last_session(index):
    """US equity month end for this audit's window. Handle Good Friday and Memorial Day."""
    year, m = divmod(index, 12)
    m += 1
    end = date(year, m, calendar.monthrange(year, m)[1])
    # Anonymous Gregorian computus.
    a = year % 19
    b, c = divmod(year, 100)
    d, e = divmod(b, 4)
    g = (b - (b + 8) // 25 + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    ell = (32 + 2 * e + 2 * i - h - k) % 7
    correction = (a + 11 * h + 22 * ell) // 451
    em, ed = divmod(h + ell - 7 * correction + 114, 31)
    friday = date(year, em, ed + 1) - timedelta(days=2)
    while end.weekday() >= 5 or end == friday or (m == 5 and end.weekday() == 0 and end.day >= 25):
        end -= timedelta(days=1)
    return end


def distance(close, x, floor):
    avg = fmean(x)
    return (close - avg) / max(stdev(x), avg * floor), close / avg - 1


def feature_vector(series, previous, cycle):
    spot = series[-1]
    vector = []
    for months in (6, 12, 18, 24):
        x = previous[-months:]
        low, high = min(x), max(x)
        z, move = distance(spot, x, 0.01)
        vector.extend((move, z, spot / high - 1, (spot - low) / max(high - low, fmean(x) / 100), spot / x[0] - 1))
        # Fit log price against time using centred indices.
        logs = [math.log(v) for v in x]
        center = (len(x) - 1) / 2
        positions = [i - center for i in range(len(x))]
        mean_log = fmean(logs)
        slope = math.fsum(t * (y - mean_log) for t, y in zip(positions, logs)) / math.fsum(t*t for t in positions)
        residuals = [y - mean_log - t * slope for t, y in zip(positions, logs)]
        forecast = mean_log + (len(x) - center)*slope
        vector.append((math.log(spot) - forecast) / max(pstdev(residuals), 0.05))
    for sessions in (20, 50, 100, 200, 252):
        x = series[-sessions:]
        logs = list(map(math.log, x))
        sigma = pstdev(b - a for a, b in zip(logs, logs[1:]))
        vector.extend((spot / fmean(x) - 1, spot / max(x) - 1, sigma))
    changes = [b - a for a, b in zip(series[-15:-1], series[-14:])]
    gains = sum(v for v in changes if v > 0)
    losses = -sum(v for v in changes if v < 0)
    vector.extend((100*gains / (gains + losses) if losses else 100.0, *cycle))
    if len(vector) != 42 or not all(map(math.isfinite, vector)):
        raise ValueError("invalid feature row")
    # The fitted forest compares float32 input against double thresholds.
    return struct.unpack("<42f", struct.pack("<42f", *vector))


def classify(vector):
    scores = dict.fromkeys(MODEL["classes"], 0.0)
    for tree in MODEL["trees"]:
        index = 0
        while True:
            column, cutoff, left, right, weights = tree[index]
            if left == -1:
                break
            index = left if vector[column] <= cutoff else right
        weight = sum(weights)
        for label, value in zip(MODEL["classes"], weights):
            scores[label] += value / weight
    winner = max(scores, key=scores.get)
    return 0 if winner in (5, 6) else winner


def limited(close, prior, z, move):
    """Rule fallback for 12 completed prior months with fewer than 252 trading observations."""
    logs = [math.log(x) for x in prior]
    slope = median((y - logs[i]) / (j - i) for j, y in enumerate(logs) for i in range(j))
    intercept = median(y - slope*i for i, y in enumerate(logs))
    errors = [y - slope*i - intercept for i, y in enumerate(logs)]
    returns = [y - x for x, y in zip(logs, logs[1:])]
    def mad(x):
        center = median(x)
        return 1.4826 * median(abs(v - center) for v in x)
    vol = max(0.07, mad(errors), math.sqrt(3)*mad(returns))
    projected = math.exp(intercept + slope*len(logs) + median(errors))
    if (math.log(close/projected) >= 2*vol and close >= 1.25*projected) or (move >= 2 and z >= 2):
        return 0
    if move <= -0.35 and z <= -1.3:
        level = 4
    elif move <= -0.25 and z <= -0.95:
        level = 3
    elif move <= -0.10 and z <= -0.50:
        level = 2
    else:
        level = 1
    return min(level, 2) if close > fmean(prior) else level


def readings(prices, at, diagnostics=None):
    current = month(at.astimezone(NY).date())
    indexes = {month(stamp): i for i, (stamp, _) in enumerate(prices)}
    views = {}
    prior_count = 0
    # A completed reading older than the previous month cannot contribute.
    for key in (current-1, current):
        if key not in indexes:
            continue
        i = indexes[key]
        stamp, row = prices[i]
        complete = stamp == last_session(key)
        if key != current and not complete:
            continue
        prior = []
        for offset in range(1, 25):
            k = key - offset
            if k not in indexes or prices[indexes[k]][0] != last_session(k):
                break
            prior.insert(0, prices[indexes[k]][1][3])
        prior_count = len(prior)
        if len(prior) < 12:
            continue
        cycle = distance(row[3], prior[-12:], 0.10)
        closes = [v[3] for _, v in prices[:i+1]]
        if len(closes) < 252:
            zone = limited(row[3], prior, *cycle)
            method = "monthly-v5"
        else:
            if stamp < date(2026, 11, 11) or at.date() < date(2026, 11, 12):
                raise ValueError("historical policy outside the R85 audit window")
            monthly = [prices[n][1][3] for m, n in indexes.items() if m < key]
            zone = classify(feature_vector(closes, monthly, cycle))
            # The fitted forest can use a longer window than the 12-month
            # continuity requirement. Check robustness when an older month
            # is missing or ends before its final trading session.
            if diagnostics is not None and len(prior) < min(len(monthly), 24):
                strict_zone = classify(feature_vector(closes, prior, cycle))
                diagnostics.setdefault("continuitySensitivity", []).append({
                    "date": stamp.isoformat(), "consecutiveMonths": len(prior),
                    "zone": zone, "consecutiveOnlyZone": strict_zone,
                })
            method = "monthly-v7"
        views["closed" if complete else "forming"] = (stamp, zone, method)
    return views, prior_count


def combine(views, at):
    def recent(view):
        if not view:
            return False
        age = at - datetime.combine(view[0], time.min, timezone.utc)
        return timedelta(0) <= age <= timedelta(days=4)
    completed = views.get("closed")
    pending = views.get("forming")
    provisional = recent(pending)
    current = pending if provisional else completed if recent(completed) else None
    historical = completed[1] if completed else None
    if provisional and completed and (completed[0] > pending[0] or month(pending[0]) - month(completed[0]) > 1):
        historical = None
    level = current[1] if current else None
    eligible = level
    if level is not None and level >= 2:
        eligible = min(level, historical) if historical is not None else None
    elif level is not None and historical is not None:
        eligible = min(level, historical)
    return dict(level=level, eligibleLevel=eligible, date=current[0].isoformat() if current else None,
                provisional=provisional, historicalLevel=historical,
                historicalDate=completed[0].isoformat() if completed else None,
                changed=level is not None and historical is not None and level != historical,
                awaitingClose=level is not None and level >= 2 and (historical is None or level > historical))


def self_check():
    def expect(test):
        if not test:
            raise RuntimeError("Pace checker self-test failed")
    expect(last_session(month(date(2024, 3, 1))) == date(2024, 3, 28))
    expect(last_session(month(date(2021, 5, 1))) == date(2021, 5, 28))
    at = datetime(2026, 12, 25, 1, 15, tzinfo=timezone.utc)
    now, past = date(2026, 12, 24), date(2026, 11, 30)
    for current in range(5):
        for old in range(5):
            v = combine({"forming": (now, current), "closed": (past, old)}, at)
            expect(v["eligibleLevel"] == min(current, old))
            expect(v["awaitingClose"] == (current >= 2 and current > old))
    expect(combine({"forming": (now, 4)}, at)["eligibleLevel"] is None)
    expect(combine({"forming": (now, 1)}, at)["eligibleLevel"] == 1)
    expect(combine({"forming": (now, 4)}, at + timedelta(days=4))["level"] is None)
    expect(combine({"closed": (now, 3)}, at)["eligibleLevel"] == 3)
    expect(combine({}, at)["changed"] is False)


def check():
    self_check()
    suffix = os.getenv("AURYN_AUDIT_SAMPLE", "250")
    base = Path(".") if Path("audit85").exists() else Path("..")
    folder = Path(os.getenv("EODHD_EXPORT_DIR", base / ("eod" + suffix)))
    audit = Path(os.getenv("AURYN_AUDIT_DIR", base / "audit85"))
    snapshot = json.loads((audit / ("audit-live" + suffix + ".json")).read_text())
    at = datetime.fromisoformat(snapshot["now"].replace("Z", "+00:00"))
    if not at.tzinfo:
        raise ValueError("as-of must include a timezone")
    symbols = [row["symbol"] for row in snapshot["audit"]]
    if not symbols or len(symbols) != len(set(symbols)):
        raise ValueError("empty or duplicate audit universe")
    exported = {fp.name.removesuffix(".fund.json") for fp in folder.glob("*.fund.json")}
    omitted = sorted(exported.difference(symbols))
    failures = {}
    results = []
    available_dates, frequency = {}, Counter()
    for row in snapshot["audit"]:
        ticker = row["symbol"]
        if not re.fullmatch(r"[A-Z][A-Z0-9.-]{0,15}", ticker):
            raise ValueError("invalid ticker")
        record = {"ticker": ticker, "cohort": "original" if ticker in ORIGINAL else "expansion"}
        results.append(record)
        try:
            diagnostic = {}
            prices, events = read_source(folder, ticker, at, diagnostic)
            available_dates[ticker] = {d for d, _ in prices}
            frequency.update(available_dates[ticker])
            record["quality"] = diagnostic
            series, months = readings(prices, at, diagnostic)
            expected = combine(series, at)
            actual = row["pace"]
            differences = [key for key, value in expected.items()
                           if key not in actual or actual[key] != value or type(actual[key]) != type(value)]
            if row["last"] != prices[-1][0].isoformat():
                differences.append("lastSession")
            if not math.isclose(row["settledClose"], prices[-1][1][3], rel_tol=1e-10, abs_tol=1e-8):
                differences.append("settledClose")
            record.update(checked=True, sessions=len(prices), splitEvents=events,
                          priorConsecutiveMonths=months,
                          policy={k: v[2] for k, v in series.items()}, **expected)
            if differences:
                record["mismatchedFields"] = differences
                failures[ticker] = differences
        except (ValueError, OSError, KeyError, TypeError, OverflowError, IndexError, ZeroDivisionError) as ex:
            record["checked"] = False
            failures[ticker] = [type(ex).__name__]
    missing = [row["t"] for row in snapshot.get("errors", [])]
    # Peer gaps flag possible suspensions or coverage differences. Treat no
    # day as missing before a company's history begins. Never fill a price.
    common = {d for d,n in frequency.items() if n >= 0.75*len(available_dates)}
    recent = set(sorted(common)[-252:])
    for record in results:
        dates = available_dates.get(record["ticker"])
        if not dates:
            continue
        first, last = min(dates), max(dates)
        absent = {d for d in common - dates if first <= d <= last}
        quality = record["quality"]
        quality["peerSessionGaps"] = len(absent)
        quality["recentPeerGaps"] = len(absent & recent)
        if absent:
            quality["lastPeerGap"] = max(absent).isoformat()
            quality["monthEndsMissing"] = sum(d == last_session(month(d)) for d in absent)
    def counts(rows):
        ready = [r for r in rows if r["checked"]]
        confirmed = [r for r in ready if r["historicalLevel"] is not None]
        current = [r for r in ready if r["level"] is not None]
        eligible = [r for r in ready if r["eligibleLevel"] is not None]
        return dict(audited=len(rows), computed=len(ready), matched=sum(r["ticker"] not in failures for r in ready),
                    availableLevels=len(current), availableCompleted=len(confirmed), eligibleLevels=len(eligible),
                    awaitingClose=sum(r["awaitingClose"] for r in ready),
                    noCurrentLevel=[r["ticker"] for r in ready if r["level"] is None],
                    currentDistribution=Counter(f"P{r['level']}" for r in current),
                    eligibleDistribution=Counter(f"P{r['eligibleLevel']}" for r in eligible),
                    withSplitEvents=sum(r["splitEvents"] > 0 for r in ready),
                    sessions=sum(r["sessions"] for r in ready),
                    splitEvents=sum(r["splitEvents"] for r in ready),
                    splitTransitionsChecked=sum(r["quality"]["splitTransitionsChecked"] for r in ready),
                    splitMaxRelativeDifferencePct=max((r["quality"]["splitMaxRelativeDifferencePct"]
                        for r in ready if r["quality"]["splitMaxRelativeDifferencePct"] is not None), default=None),
                    invalidOHLC=sum(r["quality"]["invalidOHLC"] for r in ready),
                    duplicateDays=sum(r["quality"]["duplicateDays"] for r in ready),
                    zeroVolumeBars=sum(r["quality"]["zeroVolumeBars"] for r in ready),
                    zeroVolumeRecent=sum(r["quality"]["zeroVolumeRecent"] for r in ready),
                    sessionDates=Counter(r["quality"]["last"] for r in ready),
                    peerGaps=[r["ticker"] for r in ready if r["quality"]["peerSessionGaps"]],
                    continuitySensitivityChecked=[r["ticker"] for r in ready
                                                  if r["quality"].get("continuitySensitivity")],
                    continuitySensitivityChanged=[r["ticker"] for r in ready if any(
                        v["zone"] != v["consecutiveOnlyZone"]
                        for v in r["quality"].get("continuitySensitivity", []))],
                    recentGaps=[r["ticker"] for r in ready if r["quality"]["recentPeerGaps"]])
    report = dict(observedAt=snapshot["now"],
                  notes=["Independent Python price normalization, split adjustment, consecutive US month-end validation, 42 features, tree traversal, freshness and monthly eligibility.",
                         "Shares the frozen AURYN v7 model weights. Uses daily EODHD closes, not dividend-adjusted values. No AURYN normalized history, SentiSense forecasts or JS model outputs enter the calculation.",
                         "Split transitions compare gross returns across each effective date after our split-only adjustment to those from EODHD Adjusted_close. The maximum difference is the absolute relative percentage. Both columns come from one provider and cash distributions can also affect this comparison.",
                         "Interior gaps count dates present for at least 75% of audited symbols, strictly within each ticker’s own history. Recent gaps use the last 252 peer sessions. Zero-volume counts use a ticker’s own last 252 bars. Missing sessions are never synthesized.",
                         "Where the forest can use older months beyond a gap, a sensitivity check reclassifies with only consecutive complete month ends. It does not alter the replay.",
                         "Checks dates and all eight Pace fields. A correctly missing zone counts as a matched record but is excluded from available level counts.",
                         "Agreement measures implementation consistency. It does not measure future investment results or validate forecast accuracy."],
                  forestTrees=len(MODEL["trees"]), counts=counts(results),
                  cohorts={group: counts([r for r in results if r["cohort"] == group]) for group in ("original","expansion")},
                  missingOriginal=sorted(ORIGINAL.difference(symbols)), unavailableReplay=missing,
                  omittedExports=omitted,
                  failures=failures, rows=results)
    out = Path(os.getenv("AURYN_PACE_OUT", HERE / "pace-check.json"))
    out.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report["counts"]))
    if failures or missing or omitted:
        raise RuntimeError(f"Pace replay failures {failures}, excluded replays {missing}, omitted exports {omitted}")


if __name__ == "__main__":
    check()
