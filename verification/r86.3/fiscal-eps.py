"""Offline rolling four-quarter earnings forecast diagnostic, Python 3.10+.

Use the same licensed EODHD files (*.fund.json, *.daily.csv) as the close audit.
    python3 fiscal-eps.py PRIMARY_DIR ADDITIONAL_DIR > fiscal-eps.json
The two directories must represent the original 250 and separate 414.
Only aggregate counts and errors are emitted. Dates and share basis matter.
"""
from datetime import date
from pathlib import Path
from statistics import mean, median
from collections import defaultdict
from bisect import bisect_right
from math import isfinite
import csv
import json
import sys

CUTOFF = date(2026, 12, 24)


def parsed(s):
    try:
        return date.fromisoformat(s)
    except (TypeError, ValueError):
        return None


def reports(company):
    income = company["Financials"]["Income_Statement"]
    split = parsed(company.get("SplitsDividends", {}).get("LastSplitDate"))
    events = []
    for row in company["Earnings"]["History"].values():
        period, release = parsed(row["date"]), parsed(row["reportDate"])
        eps = row.get("epsActual")
        if (not period or not release or type(eps) not in (float, int) or not isfinite(eps)
                or (row.get("currency") or income.get("currency_symbol")) != "USD"):
            continue
        if split and period < split <= CUTOFF:
            continue
        if 0 < (period - release).days <= 7:
            # A standardized quarter end can follow the actual reporting week.
            # Require the same quarter's dated statement before using this row.
            item = income["quarterly"].get(period.isoformat(), {})
            release = parsed(item.get("filing_date"))
        if release and period <= release <= CUTOFF:
            events.append((release, period, eps))
    return sorted(events)


def forecasts(known):
    # All choices use only the eight already released quarters.
    previous, recent = known[:4], known[4:]
    annual = sum(recent)
    change = annual - sum(previous)
    # Damp by half and limit the change to the overlapping support of the
    # annual difference and the median year-over-year quarterly difference.
    paired = 4 * median(b - a for a, b in zip(previous, recent))
    supported = median([0, change, paired])
    return {
        "flat": annual,
        "repeatChange": annual + change,
        "halfChange": annual + .5 * change,
        "normalized": 4 * median(recent),
        "supportedHalfChange": annual + .5 * supported,
    }


def observations(directory, ticker, company):
    prices = {}
    with (directory / (ticker + ".daily.csv")).open() as stream:
        for row in csv.DictReader(stream):
            d, price = parsed(row["Date"]), float(row["Close"])
            if d and d <= CUTOFF and isfinite(price) and price > 0:
                prices[d] = price
    dates = sorted(prices)
    history = reports(company)
    for i in range(7, len(history) - 4):
        window = history[i-7:i+5]
        if not all(a[0] < b[0] and 65 <= (b[1]-a[1]).days <= 115
                   for a,b in zip(window, window[1:])):
            continue
        if not all(330 <= (b[1]-a[1]).days <= 400 for a,b in zip(window,window[4:])):
            continue
        pos = bisect_right(dates, window[7][0])
        if pos >= len(dates) or (dates[pos] - window[7][0]).days > 10 or dates[pos] >= window[8][0]:
            continue
        known = [r[2] for r in window[:8]]
        guesses = forecasts(known)
        realized = sum(r[2] for r in window[8:])
        # The same known positive price scales every method's error.
        errors = {k: 100 * abs(v - realized) / prices[dates[pos]] for k,v in guesses.items()}
        yield (ticker, window[-1][0].year, sum(known[4:]) < 0, realized < 0, errors)


def metrics(rows):
    out = {"companies": len({row[0] for row in rows}), "windows": len(rows),
           "lossAtStart": sum(row[2] for row in rows), "lossAtEnd": sum(row[3] for row in rows)}
    for name in rows[0][4]:
        errors = [row[4][name] for row in rows]
        issuers = defaultdict(list)
        for row in rows:
            issuers[row[0]].append(row[4][name])
        by_issuer = [mean(x) for x in issuers.values()]
        out[name] = {
            "mae": round(mean(errors), 6),
            "median": round(median(errors), 6),
            "equalIssuerMae": round(mean(by_issuer), 6),
            "medianIssuerMae": round(median(by_issuer), 6),
        }
    return out


def sample(directory, count):
    files = sorted(directory.glob("*.fund.json"))
    assert len(files) == count
    rows = []
    for f in files:
        ticker = f.name.removesuffix(".fund.json")
        company = json.loads(f.read_text())
        assert ticker == company["General"]["Code"]
        rows.extend(observations(directory, ticker, company))
    return {"sample": count, "overall": metrics(rows),
            "through2025": metrics([r for r in rows if r[1] < 2026]),
            "during2026": metrics([r for r in rows if r[1] == 2026])}


if __name__ == "__main__":
    first, second = map(Path, sys.argv[1:])
    assert not ({p.name for p in first.glob("*.fund.json")} &
                {p.name for p in second.glob("*.fund.json")})
    result = {"asOf": CUTOFF.isoformat(),
        "target": "Sum of provider EPS for the next four reported quarters, including losses. No future price is forecast.",
        "method": [
            "Use eight consecutive dated quarterly USD EPS releases, then match the next four. Period gaps must be 65 to 115 days and corresponding fiscal periods 330 to 400 days apart.",
            "Exclude observations before the latest split to keep per-share amounts on one basis. For a report up to seven days before a normalized period end, require its matching later filing.",
            "Scale absolute EPS error by 100 divided by the first raw closing price strictly after the eighth release, within ten days. No future price, fair value or analyst target enters a forecast.",
            "The time split uses the release of the fourth outcome quarter. All rules share the same observations, including negative starting, projected and realized EPS.",
            "MAE and median summarize the scaled absolute errors in percentage points of starting price. The issuer columns summarize each company's mean error with each issuer counted once.",
        ],
        "rules": {
            "flat": "Last four-quarter EPS total A.",
            "repeatChange": "Add the full difference between A and the previous four-quarter total B to A.",
            "halfChange": "Add half the difference between A and B to A.",
            "normalized": "Annualize the median EPS of the last four quarters.",
            "supportedHalfChange": "Let Q be four times the median of the four year-over-year quarterly EPS changes. Add half the median of zero, A minus B, and Q to A. Opposing signals cancel.",
        },
        "limitations": [
            "This retrospective study uses a current issuer sample and revised historical provider records. Missing histories, share-basis breaks and overlap between windows limit generalization.",
            "The supported rule was explored after the simpler comparisons. Neither the time split nor the separate sample represents a prospective trial.",
            "The supported rule reduced median error versus flat in both periods and cohorts. Its overall mean error remained slightly higher than flat in both cohorts.",
            "These are fundamental forecast diagnostics. They do not test analyst EPS snapshots, intrinsic value, stock returns or a trading strategy."
        ],
        "primary": sample(first, 250),
        "additional": sample(second, 414)}
    print(json.dumps(result, indent=2, allow_nan=False))
