"""Reproduce the annual share-count diagnostic with Python 3.10 or later.

Run python3 fiscal-share-study.py PRIMARY_DIR ADDITIONAL_DIR > fiscal-share-study.json
Both directories must contain licensed EODHD *.fund.json exports for the same
session, one per unique issuer. No credentials, issuer data or portfolio files
are included here. This offline study emits only aggregate counts and errors.
"""
import argparse
import json
import math
from datetime import date
from pathlib import Path
from statistics import mean, median

CUTOFF = "2026-12-24"


def number(raw):
    value = float(raw)
    if not math.isfinite(value):
        raise ValueError("Nonfinite field")
    return value


def checked_row(rows, end, through):
    row = rows[end]
    if (row["currency_symbol"] != "USD" or row["date"] != end
            or not end <= row["filing_date"][:10] <= through):
        raise ValueError("Incomparable or undated financials")
    return row


def fiscal_count(sheets, end, through):
    row = checked_row(sheets, end, through)
    value = number(row["commonStockSharesOutstanding"])
    if not value.is_integer() or value <= 0 or value > 2**53 - 1:
        raise ValueError("Invalid share count")
    return value


def observations(record):
    if record["General"]["Sector"] in ("Real Estate", "Financial Services"):
        return
    source = record["Financials"]
    income = source["Income_Statement"]["quarterly"] or {}
    cash = source["Cash_Flow"]["quarterly"] or {}
    sheets = source["Balance_Sheet"]["quarterly"] or {}
    split = record["SplitsDividends"].get("LastSplitDate") or ""
    ends = sorted(k for k in set(income) | set(cash) if k <= CUTOFF)
    for j in range(len(ends) - 11):
        # Three non-overlapping four-quarter periods within a single window.
        keys = ends[j:j + 12]
        dates = [date.fromisoformat(k) for k in keys]
        if any(not 65 <= (b - a).days <= 115 for a, b in zip(dates, dates[1:])):
            continue
        if any(not 330 <= (b - a).days <= 400 for a, b in zip(dates, dates[4:])):
            continue
        # Latest-vintage exports can be split-adjusted retrospectively. Drop
        # the entire comparison if a subsequent split may have changed units.
        if keys[3] < split <= CUTOFF:
            continue
        try:
            flows = []
            for i, end in enumerate(keys):
                inc = checked_row(income, end, CUTOFF)
                cf = checked_row(cash, end, CUTOFF)
                if i < 8 and max(inc["filing_date"][:10], cf["filing_date"][:10]) >= keys[8]:
                    raise ValueError("Historical result was not filed on time")
                flows.append((
                    number(inc["totalRevenue"]),
                    number(cf["totalCashFromOperatingActivities"]) - abs(number(cf["capitalExpenditures"])),
                    number(inc["netIncome"]) if i < 8 else 0,
                ))
            a, b, c = [tuple(map(sum, zip(*flows[k:k + 4]))) for k in (0, 4, 8)]
            if min(*a, *b, c[0]) <= 0:
                continue
            previous = fiscal_count(sheets, keys[3], keys[8])
            current = fiscal_count(sheets, keys[7], keys[8])
            observed = fiscal_count(sheets, keys[11], CUTOFF)
        except (KeyError, ValueError, TypeError):
            continue
        estimate = max(0, current / previous - 1)
        if estimate <= 0.15:
            yield (dates[7].month % 3 != 0, 100 * estimate, 100 * (observed / current - 1))


def errors(rows, positive_only):
    pairs = []
    for _, estimate, change in rows:
        target = max(change, 0) if positive_only else change
        pairs.append((abs(1 - target), abs(estimate - target)))
    if not pairs:
        return None
    old, new = zip(*pairs)
    return {
        "meanAbsoluteErrorPp": {"fixed": round(mean(old), 3), "fiscal": round(mean(new), 3)},
        "medianAbsoluteErrorPp": {"fixed": round(median(old), 3), "fiscal": round(median(new), 3)},
        "improved": sum(a > b for a, b in pairs),
        "worse": sum(a < b for a, b in pairs),
        "tied": sum(a == b for a, b in pairs),
    }


def summary(rows):
    return {
        "count": len(rows),
        "positiveDilution": errors(rows, True),
        "signedShareGrowth": errors(rows, False),
    }


def cohort(folder, seen):
    files = sorted(folder.glob("*.fund.json"))
    if not files:
        raise ValueError("Expected a local directory containing fundamental exports.")
    latest, overlap = [], []
    for file in files:
        with file.open(encoding="utf-8") as stream:
            record = json.load(stream)
        issuer = record["General"]["Code"]
        if issuer in seen:
            raise ValueError("Issuer symbols must not repeat within or across cohorts.")
        seen.add(issuer)
        rows = list(observations(record))
        if rows:
            latest.append(rows[-1])
            overlap.extend(rows)
    return {
        "issuerFiles": len(files),
        "latestPerIssuer": summary(latest),
        "latestPerIssuerOffCalendar": summary([r for r in latest if r[0]]),
        "overlappingWindows": summary(overlap),
        "overlappingWindowsOffCalendar": summary([r for r in overlap if r[0]]),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("primary", type=Path)
    parser.add_argument("additional", type=Path)
    args = parser.parse_args()
    seen = set()
    print(json.dumps({
        "cutoff": CUTOFF,
        "method": "Compare a fixed 1% dilution assumption with nonnegative annual growth in reported fiscal-end share counts. Annual share growth over 15% is outside the cash-model limit.",
        "scope": [
            "The primary check uses the latest complete window per issuer. Earlier overlapping windows are a separate sensitivity check.",
            "Off-calendar quarters end outside March, June, September and December. They approximate companies where fiscal and calendar share dates do not align.",
            "The predictor uses two prior fiscal-end share counts. The third, a year later, is solely the outcome. Cash flow, earnings and sales must be positive for the two completed years.",
            "Licensed exports contain current revisions. The sample excludes non-USD or incomplete statements, financial and real estate sectors, and possible share-basis changes. The study does not reconstruct the full historical publication universe.",
            "These are percentage-point errors for annual share growth. They do not establish future fair values, long-run dilution, or returns. The production fallback applies only when a comparable pair of weighted counts is missing.",
        ],
        "primary": cohort(args.primary, seen),
        "additional": cohort(args.additional, seen),
    }, indent=2))


if __name__ == "__main__":
    main()
