"""Offline fiscal share-count study using Python 3.10 or later.

python3 dilution-horizon-study.py PRIMARY_DIR ADDITIONAL_DIR > dilution-horizon-study.json

Use two disjoint sets of licensed EODHD *.fund.json snapshots. No prices,
estimates, portfolio weights or external valuation targets enter these tests.
"""
from argparse import ArgumentParser
from collections import Counter
from datetime import date
from math import prod, isfinite
from pathlib import Path
from statistics import mean, median
import json

CUTOFF = "2026-12-24"
INVALID = (TypeError, ValueError, KeyError, ArithmeticError)
HORIZONS = (1, 3, 5)


def number(x):
    value = float(x)
    if not isfinite(value):
        raise ValueError("Missing or nonfinite field")
    return value


def row(rows, end, before=None):
    item = rows[end]
    filed = date.fromisoformat(item["filing_date"][:10]).isoformat()
    if (item["currency_symbol"] != "USD" or item["date"] != end
            or not end <= filed <= CUTOFF or (before and filed >= before)):
        raise ValueError("Incomparable or late filing")
    return item


def share_count(sheets, end, before=None):
    value = number(row(sheets, end, before)["commonStockSharesOutstanding"])
    if not value.is_integer() or not 0 < value <= 2**53 - 1:
        raise ValueError("Invalid share count")
    return value


def historical_operating_results(income, cash, keys):
    for start in (0, 4):
        observations = []
        for end in keys[start:start + 4]:
            inc = row(income, end, keys[8])
            cf = row(cash, end, keys[8])
            observations.append((
                number(inc["totalRevenue"]),
                number(inc["netIncome"]),
                number(cf["totalCashFromOperatingActivities"]) - abs(number(cf["capitalExpenditures"])),
            ))
        if any(sum(x) <= 0 for x in zip(*observations)):
            raise ValueError("Prior cash, income or revenue is nonpositive")


def cases(record, horizon):
    if record["General"]["Sector"] in ("Financial Services", "Real Estate"):
        return
    funds = record["Financials"]
    income = funds["Income_Statement"]["quarterly"] or {}
    cash = funds["Cash_Flow"]["quarterly"] or {}
    sheets = funds["Balance_Sheet"]["quarterly"] or {}
    split = record["SplitsDividends"].get("LastSplitDate") or ""
    ends = sorted(k for k in set(income) | set(cash) if k <= CUTOFF)
    n = 8 + horizon * 4
    for j in range(len(ends) - n + 1):
        keys = ends[j:j + n]
        dates = [date.fromisoformat(k) for k in keys]
        if any(not 65 <= (b - a).days <= 115 for a, b in zip(dates, dates[1:])):
            continue
        if any(not 330 <= (b - a).days <= 400 for a, b in zip(dates, dates[4:])):
            continue
        # Exclude possible retrospective changes in share units.
        if keys[3] < split <= CUTOFF:
            continue
        try:
            historical_operating_results(income, cash, keys)
            previous = share_count(sheets, keys[3], keys[8])
            current = share_count(sheets, keys[7], keys[8])
            rate = max(current / previous - 1, 0)
            if rate > 0.15:
                continue
        except INVALID:
            continue
        pred = {
            "constant": 100 * ((1 + rate)**horizon - 1),
            "fade": 100 * (prod(1 + rate * 0.5**j for j in range(horizon)) - 1),
            "zero": 0.0,
        }
        if not keys[0] < split <= CUTOFF:
            try:
                shares = [share_count(sheets, end, keys[8]) for end in keys[:8]]
                rates = [max(0, shares[t] / shares[t - 4] - 1) for t in range(4, 8)]
                if max(rates) <= 0.15:
                    pred["median4"] = 100 * ((1 + median(rates))**horizon - 1)
            except INVALID:
                pass
        # The future count enters only the target. No filters on future cash
        # flow, sales or the size or direction of the share change.
        try:
            observed = share_count(sheets, keys[-1])
        except INVALID:
            continue
        target = 100 * max(observed / current - 1, 0)
        yield dates[7].month % 3 != 0, rate > 0, keys[7], target, pred


def stats(rows):
    result = {"n": len(rows)}
    if not rows:
        return result
    for key in ("constant", "fade", "zero", "median4"):
        if not all(key in r[4] for r in rows):
            continue
        errors = [pred[key] - target for _, _, _, target, pred in rows]
        absolute = list(map(abs, errors))
        result[key] = {
            "meanAbsError": round(mean(absolute), 4),
            "medianAbsError": round(median(absolute), 4),
            "bias": round(mean(errors), 4),
        }
        if key == "constant":
            baseline = absolute
        else:
            result[key].update({
                "better": sum(a > b + 1e-9 for a, b in zip(baseline, absolute)),
                "worse": sum(a + 1e-9 < b for a, b in zip(baseline, absolute)),
            })
    return result


def summary(rows):
    return {
        "all": stats(rows),
        "positiveRate": stats([r for r in rows if r[1]]),
        "offCalendar": stats([r for r in rows if r[0]]),
        "robustEligible": stats([r for r in rows if "median4" in r[4]]),
        "dates": dict(Counter(r[2][:4] for r in rows)),
    }


def cohort(folder, seen):
    files = sorted(folder.glob("*.fund.json"))
    if not files:
        raise ValueError("No fundamental exports provided")
    available = Counter()
    latest = {h: [] for h in HORIZONS}
    windows = {h: [] for h in HORIZONS}
    for file in files:
        record = json.loads(file.read_text(encoding="utf-8"))
        symbol = record["General"]["Code"]
        if not symbol or symbol in seen:
            raise ValueError("An issuer symbol is missing or repeated")
        seen.add(symbol)
        available[len(record["Financials"]["Balance_Sheet"]["quarterly"] or {})] += 1
        for h in HORIZONS:
            sample = list(cases(record, h))
            if sample:
                latest[h].append(sample[-1])
                windows[h].extend(sample)
    return {
        "files": len(files),
        "balanceSheetQuarters": dict(available),
        "latest": {h: summary(latest[h]) for h in HORIZONS},
        "overlap": {h: summary(windows[h]) for h in HORIZONS},
    }


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("primary", type=Path)
    parser.add_argument("additional", type=Path)
    args = parser.parse_args()
    seen = set()
    print(json.dumps({
        "cutoff": CUTOFF,
        "design": [
            "Use d = max(0, current fiscal-end shares / same quarter last year - 1), up to 15%. Forecast cumulative dilution after h = 1, 3 or 5 years.",
            "Constant = (1 + d)^h - 1. Fade = product of (1 + d/2^j) for j = 0 to h-1, minus 1. Zero assumes no net new shares.",
            "Median4 uses the median of the four most recent quarterly year-over-year nonnegative changes held constant for h years, requiring all four to be valid.",
            "Target is max(0, future shares / current shares - 1). Errors use cumulative percentage points. Better and worse counts compare absolute errors against constant. Dates refer to the last input quarter.",
            "Exclude financials, real estate, non-USD, possible later splits, incomplete windows and companies lacking positive sales, earnings and free cash flow in both historical years.",
            "Dated input statements precede the next quarter end. Off-calendar ends are outside March, June, September and December. Latest-vintage statements may reflect retrospective revisions.",
            "Latest uses one eligible window per issuer. Overlapping windows are not independent. These tests concern fiscal-end shares, not weighted diluted shares, fair values or future returns.",
        ],
        "primary": cohort(args.primary, seen),
        "additional": cohort(args.additional, seen),
    }, indent=2))


if __name__ == "__main__":
    main()
