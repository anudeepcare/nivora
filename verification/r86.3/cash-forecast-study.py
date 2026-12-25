"""Offline next-four-quarter cash-flow study using Python 3.10 or later.

python3 cash-forecast-study.py PRIMARY_DIR ADDITIONAL_DIR > cash-forecast-study.json

Supply two disjoint issuer sets of licensed EODHD *.fund.json snapshots. Only
aggregates are emitted. The study uses no share prices, targets or portfolio data.
"""
from argparse import ArgumentParser
from datetime import date
from math import isfinite
from pathlib import Path
from statistics import mean, median
import json

CUTOFF = date(2026, 12, 24)
INVALID = (TypeError, ValueError, KeyError, ArithmeticError)
MODEL = {
    "unchanged": "C",
    "capped": "C * (1 + g)",
    "fade": "C * (1 + g/2)",
    "median3Fade": "R * (1 + g/2) * median(C_i/R_i), i = latest 3 completed nonoverlapping 4-quarter periods",
}


def number(x):
    y = float(x)
    if not isfinite(y):
        raise ValueError("Missing or nonfinite field")
    return y


def read_row(rows, end, through):
    row = rows[end]
    filed = date.fromisoformat(row["filing_date"][:10])
    if (row["currency_symbol"] != "USD" or row["date"] != end
            or not date.fromisoformat(end) <= filed <= through):
        raise ValueError("Unusable or late filing")
    return row


def fcf(cash):
    return number(cash["totalCashFromOperatingActivities"]) - abs(number(cash["capitalExpenditures"]))


def history(income, cash, keys, through, require_profit=True):
    revenues, flows, profits = [], [], []
    for end in keys:
        inc = read_row(income, end, through)
        revenues.append(number(inc["totalRevenue"]))
        flows.append(fcf(read_row(cash, end, through)))
        if require_profit:
            profits.append(number(inc["netIncome"]))
    r, c = sum(revenues), sum(flows)
    if r <= 0 or (require_profit and min(c, sum(profits)) <= 0):
        raise ValueError("Invalid prior operating periods")
    return r, c


def regular(keys):
    ends = [date.fromisoformat(k) for k in keys]
    return (all(65 <= (b - a).days <= 115 for a, b in zip(ends, ends[1:]))
            and all(330 <= (b - a).days <= 400 for a, b in zip(ends, ends[4:])))


def observations(record):
    if record["General"]["Sector"] in ("Financial Services", "Real Estate"):
        return
    funds = record["Financials"]
    income = funds["Income_Statement"]["quarterly"] or {}
    cash = funds["Cash_Flow"]["quarterly"] or {}
    quarters = sorted(k for k in set(income) | set(cash) if k <= CUTOFF.isoformat())
    for start in range(len(quarters) - 11):
        keys = quarters[start:start + 12]
        if not regular(keys):
            continue
        # Input statements must be public before the first forecast quarter closes.
        # That quarter may already have started by the time filings are available.
        through = date.fromordinal(date.fromisoformat(keys[8]).toordinal() - 1)
        try:
            r0, c0 = history(income, cash, keys[:4], through)
            r1, c1 = history(income, cash, keys[4:8], through)
        except INVALID:
            continue
        g = max(-0.25, min(0.25, r1 / r0 - 1))
        estimates = {"unchanged": c1, "capped": c1 * (1 + g), "fade": c1 * (1 + g / 2)}
        if start >= 4:
            earlier = quarters[start - 4:start]
            if regular(earlier + keys[:8]):
                try:
                    r2, c2 = history(income, cash, earlier, through, require_profit=False)
                    estimates["median3Fade"] = r1 * (1 + g / 2) * median((c1 / r1, c0 / r0, c2 / r2))
                except INVALID:
                    pass
        # Never condition eligibility on forward profit, cash sign, margin or sales.
        try:
            actual = sum(fcf(read_row(cash, k, CUTOFF)) for k in keys[8:])
        except INVALID:
            continue
        errors = {}
        for label, predicted in estimates.items():
            delta = predicted - actual
            errors[label] = (100 * abs(delta) / r1, 200 * abs(delta) / (abs(predicted) + abs(actual)),
                             100 * delta / r1)
        yield keys[-1][:4], g, errors


def metrics(rows, models):
    result = {"issuers": len(rows)}
    if not rows:
        return result
    for model in models:
        error, smape, signed = zip(*(r[2][model] for r in rows))
        score = {
            "meanAbsolutePp": round(mean(error), 4),
            "medianAbsolutePp": round(median(error), 4),
            "meanSignedPp": round(mean(signed), 4),
            "meanSmapePct": round(mean(smape), 4),
            "medianSmapePct": round(median(smape), 4),
        }
        for baseline in ("capped", "unchanged"):
            if model == baseline:
                continue
            diffs = [r[2][model][0] - r[2][baseline][0] for r in rows]
            score["vs" + baseline.capitalize()] = {
                "improved": sum(d < -1e-9 for d in diffs),
                "worse": sum(d > 1e-9 for d in diffs),
                "tied": sum(abs(d) <= 1e-9 for d in diffs),
            }
        result[model] = score
    return result


def summary(series, models):
    valid = [[r for r in obs if all(m in r[2] for m in models)] for obs in series]
    latest = [obs[-1] for obs in valid if obs]
    by_year = {}
    for obs in valid:
        # Last available completed observation within each outcome year per issuer.
        for year, row in {row[0]: row for row in obs}.items():
            by_year.setdefault(year, []).append(row)
    return {
        "latestPerIssuer": metrics(latest, models),
        "latestPositiveGrowth": metrics([row for row in latest if row[1] > 0], models),
        "latestPerIssuerByOutcomeYear": {yr: metrics(rows, models) for yr, rows in sorted(by_year.items())},
    }


def cohort(folder, seen):
    files = sorted(folder.glob("*.fund.json"))
    if not files:
        raise ValueError("No fundamental exports provided")
    series = []
    for path in files:
        data = json.loads(path.read_text(encoding="utf-8"))
        symbol = data["General"]["Code"]
        if not symbol or symbol in seen:
            raise ValueError("A symbol is missing or repeated")
        seen.add(symbol)
        series.append(list(observations(data)))
    return {
        "issuerFiles": len(files),
        "twoHistoricalYears": summary(series, ("unchanged", "capped", "fade")),
        "threeHistoricalYears": summary(series, tuple(MODEL)),
    }


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("primary", type=Path)
    parser.add_argument("additional", type=Path)
    args = parser.parse_args()
    seen = set()
    print(json.dumps({
        "cutoff": CUTOFF.isoformat(),
        "inputs": "C = operating cash flow less absolute capex over the latest four filed quarters. R = sales over those quarters. g = latest R / previous four-quarter sales - 1, capped at +/-25%.",
        "models": MODEL,
        "target": "Sum of actual operating cash flow less absolute capex in the following four reported quarters, including negative totals.",
        "units": "Pp is 100 * forecast error / latest historical sales. Signed error is forecast minus actual. sMAPE is 200 * absolute error / (absolute forecast + absolute actual). Paired wins use absolute error.",
        "scope": [
            "One latest eligible window per issuer, with a separate latest window per issuer within each outcome year. Annual views are not independent.",
            "Two positive four-quarter totals of revenue, net income and FCF are required. The median variant also needs third-year positive sales. Excludes financial and real estate sectors.",
            "Dated USD filings must precede the first forecast quarter end. Part of that quarter may have elapsed. Latest-vintage inputs may reflect retrospective revisions and selection effects.",
            "The additional group is separate from the primary group. These fixed formulas have no fitted coefficients. The same issuers were studied previously under other rules.",
            "This is a company cash-flow comparison without historical analyst overrides. It cannot establish per-share fair value or investment returns.",
        ],
        "primary": cohort(args.primary, seen),
        "additional": cohort(args.additional, seen),
    }, indent=2))


if __name__ == "__main__":
    main()
