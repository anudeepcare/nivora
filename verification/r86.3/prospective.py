"""Offline ranking review for the 207 companies fixed at the 2026-12-24 close.

Use Python 3.10 or later. Keep the original paired.json beside this script.
    python3 prospective.py --check
    python3 prospective.py --self-test
    python3 prospective.py 6m returns.csv
    python3 prospective.py 12m returns.csv

Run each horizon separately after its closing session. The common sessions are
2027-06-24 and 2027-12-23. The latter precedes the Christmas observance.
Supply a UTF-8 CSV with this header and exactly one row per original listing.
    symbol,asOf,session,totalReturn,status
Use the original symbol even after a rename. asOf is 2026-12-24. Dates are ISO.
totalReturn is the cumulative USD return from the base close through the common
session close as a decimal (0.08 means 8%). Adjust for splits and reinvest
dividends. The evaluator cannot verify those adjustments. Use active or delisted
for status. For delistings include the terminal recovery, hold cash proceeds
at zero interest and follow stock consideration through the common endpoint.
Use -1 only for a verified total loss. If proceeds are unknown, defer the test.
Never drop a company, substitute a new listing or impute an unobserved return.

Rank each frozen fair value divided by its original close. Higher ranks indicate
more implied upside. Compare average-rank Spearman correlation and equal-weight
top minus bottom fifths by realized total return. Split a tied boundary block
proportionally, so each tail has mass n/5. Spreads are decimals. A null statistic
has insufficient variation. Both models use identical rows in each subset.
Bands are paired percentile intervals for AURYN minus Footnte from 2,000
issuer resamples. They assume exchangeable issuers and ignore sector dependence
and multiple testing. They describe this cohort, not certainty about future
performance or evidence that either fair value is the true intrinsic value.
"""
import argparse
import csv
import hashlib
import json
import math
import random
from decimal import Decimal, InvalidOperation
from fractions import Fraction
from pathlib import Path
from tempfile import TemporaryDirectory

BASE = "2026-12-24"
SESSIONS = {"6m": "2027-06-24", "12m": "2027-12-23"}
SYMBOLS = "7530b7e6a56da1d26a6dce1d4f9c01a3530361e4750fd9f7830500364603ed17"
HEADER = ["symbol", "asOf", "session", "totalReturn", "status"]
DRAWS, SEED = 2000, 863
METRICS = ("spearman", "topMinusBottom")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def fingerprint(names):
    return hashlib.sha256("\n".join(names).encode("utf-8")).hexdigest()


def panel(path, expected=SYMBOLS):
    raw = path.read_bytes()
    data = json.loads(raw, parse_float=Decimal)
    require(data["asOf"] == BASE, "Wrong panel date")
    rows = data["rows"]
    names = [r["symbol"] for r in rows]
    require(len(names) == len(set(names)) == 207 and names == sorted(names)
            and fingerprint(names) == expected, "Expected the 207 frozen symbols in sorted order")
    for r in rows:
        for key in ("close", "auryn", "footnte"):
            x = r[key]
            require(type(x) in (int, Decimal) and math.isfinite(x) and x > 0,
                    f"Invalid {key} for {r['symbol']}")
        require(all(type(r[k]) is bool for k in ("published", "directional")),
                f"Bad eligibility flags for {r['symbol']}")
    return rows, hashlib.sha256(raw).hexdigest()


def returns(path, session, rows):
    values = {}
    with path.open(encoding="utf-8-sig", newline="") as f:
        reader = csv.reader(f, strict=True)
        require(next(reader, None) == HEADER, "Expected CSV header " + ",".join(HEADER))
        for line in reader:
            require(len(line) == 5, f"Malformed CSV line {reader.line_num}")
            symbol, start, end, amount, status = line
            require(start == BASE and end == session, f"Mismatched dates for {symbol}")
            require(symbol not in values, f"Duplicate return for {symbol}")
            require(status in ("active", "delisted"), f"Unknown status for {symbol}")
            x = Decimal(amount)
            require(x.is_finite() and x >= -1 and math.isfinite(float(x) * 207),
                    f"Invalid total return for {symbol}")
            values[symbol] = (x, status)
    names = {r["symbol"] for r in rows}
    require(names == values.keys(),
            f"Missing {sorted(names - values.keys())}, unexpected {sorted(values.keys() - names)}")
    return values


def groups(values):
    order = sorted(range(len(values)), key=values.__getitem__)
    i = 0
    while i < len(order):
        j = i + 1
        while j < len(order) and values[order[i]] == values[order[j]]:
            j += 1
        yield i, j, order[i:j]
        i = j


def ranks(values):
    # Doubled ranks centered at zero, including blocks of exact ties.
    out = [0] * len(values)
    for i, j, members in groups(values):
        for k in members:
            out[k] = i + j - len(values)
    return out


def measures(scores, realized, outcome_ranks):
    n = len(scores)
    if n < 2 or min(scores) == max(scores):
        return (None, None)
    cross = squares = 0
    low = high = 0.0
    for i, j, members in groups(scores):
        rank = i + j - n
        cross += rank * sum(outcome_ranks[k] for k in members)
        squares += rank ** 2 * (j - i)
        # Fifths of one observation keep the boundary exact when n % 5 != 0.
        bottom = max(0, min(5 * j, n) - 5 * i)
        top = max(0, 5 * j - max(5 * i, 4 * n))
        if bottom or top:
            mean = math.fsum(realized[k] for k in members) / (j - i)
            low += bottom * mean
            high += top * mean
    denom = math.sqrt(squares * sum(r * r for r in outcome_ranks))
    return (cross / denom if denom else None, (high - low) / n)


def estimate(sample):
    a, b, y = zip(*sample)
    yr = ranks(y)
    x = measures(a, y, yr)
    z = measures(b, y, yr)
    delta = tuple(u - v if u is not None and v is not None else None for u, v in zip(x, z))
    return x, z, delta


def interval(xs, draws):
    if len(xs) < 0.95 * draws:
        return None
    xs.sort()
    def percentile(p):
        k = (len(xs) - 1) * p
        return xs[int(k)] + (xs[math.ceil(k)] - xs[int(k)]) * (k % 1)
    return [percentile(.025), percentile(.975)]


def evaluate(rows, outcomes, draws=DRAWS):
    result = {"companies": len(rows),
              "delisted": sum(outcomes[r["symbol"]][1] == "delisted" for r in rows)}
    if not rows:
        return result
    # Integer rank codes preserve exact ratio ties through resampling.
    scores = [ranks([Fraction(r[key]) / Fraction(r["close"]) for r in rows])
              for key in ("auryn", "footnte")]
    sample = list(zip(*scores, [outcomes[r["symbol"]][0] for r in rows]))
    for key, pair in zip(("auryn", "footnte", "aurynMinusFootnte"), estimate(sample)):
        result[key] = dict(zip(METRICS, pair))
    rng = random.Random(SEED)
    diffs = [[], []]
    if len(rows) >= 20:
        for _ in range(draws):
            pair = estimate(rng.choices(sample, k=len(sample)))[2]
            for xs, v in zip(diffs, pair):
                if v is not None:
                    xs.append(v)
    result["pairedDifference95"] = {k: interval(xs, draws) for k, xs in zip(METRICS, diffs)}
    result["validResamples"] = {k: len(xs) for k, xs in zip(METRICS, diffs)}
    return result


def self_test():
    def check(ok):
        if not ok:
            raise AssertionError("Synthetic ranking smoke test failed")
    def rejects(fn):
        try:
            fn()
        except (ValueError, InvalidOperation):
            return
        raise AssertionError("Invalid fixture accepted")
    rho, spread = measures([1, 1, 2, 2], [1, 2, 3, 4], ranks([1, 2, 3, 4]))
    check(math.isclose(rho, 2 / math.sqrt(5)) and spread == 2)
    check(measures([0, 0], [1, 2], ranks([1, 2])) == (None, None))
    with TemporaryDirectory() as tmp:
        p, c = Path(tmp) / "panel.json", Path(tmp) / "returns.csv"
        fake = [dict(symbol=f"S{i:03d}", close=1, auryn=i+1, footnte=207-i,
                     published=i%2 == 0, directional=i%4 == 0) for i in range(207)]
        p.write_text(json.dumps({"asOf": BASE, "rows": fake}), encoding="utf-8")
        check_rows, _ = panel(p, fingerprint([r["symbol"] for r in fake]))
        rejects(lambda: panel(p))
        for date in SESSIONS.values():
            lines = [[r["symbol"], BASE, date, str(Decimal(i-100)/100),
                      "active" if i else "delisted"] for i, r in enumerate(fake)]
            def load(data):
                with c.open("w", newline="", encoding="utf-8") as f:
                    csv.writer(f).writerows([HEADER, *data])
                return returns(c, date, check_rows)
            results = evaluate(check_rows, load(lines[::-1]), draws=40)
            check(results["auryn"]["spearman"] == 1 and results["footnte"]["spearman"] == -1)
            check(results["pairedDifference95"]["spearman"] == [2, 2] and results["delisted"] == 1)
            rejects(lambda: load(lines[:-1]))
            rejects(lambda: load(lines + [lines[0]]))
            for col, bad in enumerate(["OTHER", date, BASE, "-1.01", "unknown"]):
                wrong = list(lines[0])
                wrong[col] = bad
                rejects(lambda: load([wrong, *lines[1:]]))
    print("Synthetic ranking, date, completeness, tie and paired interval tests passed.")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("horizon", choices=SESSIONS, nargs="?")
    parser.add_argument("csv_path", type=Path, nargs="?")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--self-test", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if args.self_test or args.check:
        require(not args.horizon and not args.csv_path, "Do not combine a check with a returns test")
        if args.self_test:
            return self_test()
    else:
        require(args.horizon and args.csv_path, "Choose 6m or 12m and provide the returns CSV")
    rows, digest = panel(Path(__file__).with_name("paired.json"))
    subsets = {"all": rows, **{k: [r for r in rows if r[k]] for k in ("published", "directional")}}
    report = {"asOf": BASE, "panelSHA256": digest}
    if args.check:
        report["counts"] = {key: len(subset) for key, subset in subsets.items()}
    else:
        session = SESSIONS[args.horizon]
        outcomes = returns(args.csv_path, session, rows)
        report.update(session=session, horizon=args.horizon, bootstrapDraws=DRAWS, seed=SEED,
                      bands="Paired 95% percentile differences. Require 20 names and 95% valid draws.",
                      subsets={key: evaluate(subset, outcomes) for key, subset in subsets.items()})
    print(json.dumps(report, indent=2, allow_nan=False))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, TypeError, InvalidOperation, OverflowError, OSError, csv.Error, KeyError) as error:
        raise SystemExit(f"Evaluation stopped: {error}") from None
