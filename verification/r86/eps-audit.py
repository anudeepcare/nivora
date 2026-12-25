"""Private EPS evidence replay. From the web root, run python3 verification/r86/eps-audit.py
after replay-private.mjs, setting AURYN_AUDIT_DIR to the same private output directory.
AURYN_AUDIT_SAMPLE selects the export suffix (default 250). Individual unavailable
inputs are counted separately. An incorrect selection or broken replay fails the audit.
Only derived checks and summary fields belong in the private archive.
"""
from decimal import Decimal as D, ROUND_HALF_UP
from datetime import date
from pathlib import Path
from collections import Counter
import os
import json

def read(path):
    with path.open() as f:
        return json.load(f, parse_float=D, parse_int=D)


def cents(x):
    return x.quantize(D(".01"), rounding=ROUND_HALF_UP)


def rebuild(quarter, annual):
    """Use only the statement lines. Do not take provider TTM as an input."""
    q = quarter["data"]["statements"]
    a = annual["data"]["statements"]
    assert q["timeframe"] == "quarterly" and a["timeframe"] == "annual"
    assert a["currency"]["code"] == q["currency"]["code"] == "USD"
    rows = q["periods"]
    i = next(k for k in range(4) if rows[k]["fiscalPeriod"] == "Q4")
    year = rows[i]["fiscalYear"]
    keys = [int(row["fiscalYear"]) * 4 + int(row["fiscalPeriod"][1]) for row in rows[:i+4]]
    assert keys == list(range(keys[0], keys[0]-i-4, -1))
    fy = [row["income"]["epsDiluted"] for row in a["periods"]
          if row["fiscalPeriod"] == "FY" and row["fiscalYear"] == year]
    assert len(fy) == 1
    diluted = [row["income"]["epsDiluted"] for row in rows[:i+4]]
    assert all(isinstance(x, D) and x.is_finite() for x in diluted + fy)
    raw = sum(diluted[:4])
    # SentiSense's Q4 policy. Compare annual less Q1-Q3 with standardized Q4.
    adjustment = fy[0] - sum(diluted[i:i+4])
    use_annual = abs(adjustment) <= max(D(".05"), abs(fy[0]) / 100)
    return raw, raw + (adjustment if use_annual else D(0)), use_annual


ORIGINAL = set("""AAPL AMD AMZN APP ASTS AVGO BABA BAC CBRS CEG CIFR COIN COST CRDO
CRWD CRWV CVNA DIS FPS GOOGL HIMS HOOD IREN JPM KTOS MELI META MP MSFT MU NBIS
NFLX NOW NVDA OKLO ORCL PANW PGY PLTR RBLX SAP SE SHOP SNOW SOFI TSLA UBER UNH
USAR VRT VST XOM ZETA""".split())


def sign(x):
    return (x > 0) - (x < 0)


def check_row(symbol, record, audit_row, vendor, sv, entry, counts):
    evidence = record.get("evidence") or {}
    selected = evidence.get("trailingEps")
    assert selected == audit_row.get("trailingEps"), "summary and replay disagree"
    assert vendor["General"]["Code"] == symbol, "EODHD symbol mismatch"
    quarter = sv.get("quarter") or {}
    annual = sv.get("annual") or {}
    qdata = quarter.get("data") or {}
    qstatement = qdata.get("statements") or {}
    qcurrency = (qstatement.get("currency") or {}).get("code")
    report_currency = ((vendor.get("Financials") or {}).get("Income_Statement") or {}).get("currency_symbol")
    highlights = vendor.get("Highlights") or {}
    if not report_currency and evidence.get("reportingCurrency") == "USD":
        income = vendor["Financials"]["Income_Statement"]
        end = highlights["MostRecentQuarter"]
        quarters = sorted((r for r in income["quarterly"].values() if r["date"] <= end),
                          key=lambda r: r["date"], reverse=True)[:4]
        prior = max((r for r in income["yearly"].values() if r["date"] < end), key=lambda r: r["date"])
        assert len(quarters) == 4 and quarters[0]["date"] == end
        assert all(r["currency_symbol"] == "USD" for r in [*quarters, prior])
        for line in ("totalRevenue", "netIncome"):
            assert abs(sum(D(r[line]) for r in quarters) - D(income["yearly"][end][line])) <= D(".01")
        report_currency = "USD"
        entry["currencyEvidence"] = "USD quarterly income and revenue tie to FY"
        counts["currencyFromQuarterlyTie"] += 1
    if report_currency != "USD":
        assert selected is None, "EPS selected without a USD filing"
        counts["nonUsd" if report_currency else "missingCurrency"] += 1
        entry.update(status="Non-USD filing" if report_currency else "Unknown filing currency",
                     reportedCurrency=report_currency)
        return
    if not selected:
        counts["noEodBasis"] += 1
        entry.update(status="No eligible dated EODHD figure")
        return
    assert selected["eodhd"] == highlights["DilutedEpsTTM"], "wrong EODHD figure"
    assert selected["eodhdPeriodEnd"] == highlights["MostRecentQuarter"], "wrong EODHD period"
    entry.update(selected)
    trailing = (qdata.get("pe") or {}).get("trailing") or {}
    eps = trailing.get("epsTTM")
    if selected["status"] == "single-source":
        assert selected["source"] == "EODHD" and selected["value"] == selected["eodhd"]
        counts["singleSource"] += 1
        entry["reason"] = ("No SentiSense trailing EPS" if eps is None else
                           "SentiSense basis, date or coverage ineligible")
        return
    assert quarter["ticker"] == symbol, "SentiSense symbol mismatch"
    assert qcurrency == "USD" and trailing["basis"] == "GAAP_DILUTED", "incompatible units"
    assert trailing["statementsOverdue"] is False and not trailing.get("unavailableReason")
    assert abs((date.fromisoformat(trailing["periodEndDate"]) -
                date.fromisoformat(highlights["MostRecentQuarter"])).days) <= 14
    assert selected["sentisense"] == eps and selected["sentiPeriodEnd"] == trailing["periodEndDate"]
    mismatch = (abs(eps-selected["eodhd"]) > max(D(".10"), abs(eps)*D(".05"))
                or sign(eps) != sign(selected["eodhd"]))
    assert selected["status"] == ("divergent" if mismatch else "aligned"), "wrong classification"
    raw = selected["fourQuarterSum"]
    if raw is not None:
        assert raw == sum(r["income"]["epsDiluted"] for r in qstatement["periods"][:4])
    supported = (raw is not None and sign(raw) == sign(eps)
                 and abs(raw-eps) <= max(D(".05"), abs(eps)/100))
    prefer_senti = not mismatch or supported
    assert selected["source"] == ("SentiSense" if prefer_senti else "EODHD"), "wrong selected source"
    assert selected["value"] == (eps if prefer_senti else selected["eodhd"]), "wrong selected figure"
    assert selected["periodEnd"] == selected["sentiPeriodEnd" if prefer_senti else "eodhdPeriodEnd"]
    counts["paired"] += 1
    counts[selected["status"]] += 1
    if mismatch:
        counts["divergentQuarterSupported" if supported else "divergentRetainedEodhd"] += 1
    if annual.get("ticker") is not None:
        assert annual["ticker"] == symbol, "annual symbol mismatch"
    try:
        _, rebuilt, adjusted = rebuild(quarter, annual)
    except (KeyError, TypeError, IndexError, ValueError, StopIteration, AssertionError):
        counts["incompleteStatements"] += 1
        entry.update(statementCheck="No comparable annual and quarterly series")
        return
    diff = abs(rebuilt-eps)
    exact = cents(eps) == cents(rebuilt)
    entry.update(rebuiltFromRoundedStatements=rebuilt, absoluteError=diff,
                 quarterFourMethod="annual less Q1–Q3" if adjusted else "standardized quarter")
    counts["reconstructed"] += 1
    counts["sameRoundedCent"] += int(exact)
    counts["withinOneCent"] += int(diff <= D(".01"))
    counts["outsideOneCent"] += int(diff > D(".01"))
    if mismatch:
        counts["divergentSameRoundedCent"] += int(exact)


def check():
    audit = Path(os.getenv("AURYN_AUDIT_DIR", "../audit86"))
    suffix = os.getenv("AURYN_AUDIT_SAMPLE", "250")
    eod = Path(os.getenv("EODHD_EXPORT_DIR", "../eod" + suffix))
    senti = Path(os.getenv("SENTISENSE_EXPORT_DIR", "../senti" + suffix))
    records = read(audit / ("research-live" + suffix + ".json"))
    summary = read(audit / ("audit-live" + suffix + ".json"))
    rows = {r["symbol"]: r for r in summary["audit"]}
    assert records and set(records) == set(rows) and len(rows) == len(summary["audit"])
    rejected = {r["t"] for r in summary.get("errors", [])}
    symbols = set(records) | rejected
    cohorts = {"original": Counter(), "expansion": Counter()}
    failures = []
    result = []
    for symbol in sorted(symbols):
        cohort = "original" if symbol in ORIGINAL else "expansion"
        counts = cohorts[cohort]
        counts["sample"] += 1
        entry = dict(ticker=symbol, cohort=cohort)
        result.append(entry)
        if symbol in rejected:
            counts["replayUnavailable"] += 1
            entry.update(status="Not replayed")
            continue
        try:
            vendor = read(eod / (symbol + ".fund.json"))
            sv = read(senti / (symbol + ".json"))
            check_row(symbol, records[symbol], rows[symbol], vendor, sv, entry, counts)
        except FileNotFoundError:
            counts["missingExport"] += 1
            entry.update(status="Missing export")
        except (AssertionError, KeyError, ValueError, TypeError) as error:
            counts["failed"] += 1
            entry.update(status="Inconsistent data")
            failures.append(f"{symbol} {type(error).__name__} {error}")
    counts = Counter()
    for subset in cohorts.values():
        counts.update(subset)
    report = dict(
        observedAt=summary["now"],
        notes=[
            "Raw agreement uses the larger of $0.10 and 5% of the absolute SentiSense diluted TTM EPS. A sign change is material.",
            "The SentiSense trailing P/E basis is GAAP diluted EPS. The forward consensus series, EODHD earnings surprise series and net income over share count are excluded.",
            "This replay independently rebuilds EPS from SentiSense quarterly and annual statement lines at the precision supplied. Use annual EPS less Q1 through Q3 for Q4 if its gap to standardized Q4 is at most $0.05 or 1% of annual EPS, whichever is larger. Otherwise keep standardized Q4.",
            "The same provider supplies the underlying statements. A matching reconstruction is arithmetic evidence only. It cannot prove that either vendor reproduced the original filings exactly.",
            "The app reads the dated trailing figure. For material differences it checks the sum of four consecutive diluted quarters within the larger of $0.05 or 1% of TTM EPS and checks the sign before preferring SentiSense. The annual Q4 reconstruction is an additional offline audit.",
            "The active USD policy skips translation. Excluded and single-source rows are outside both the paired and reconstruction denominators. A reconstruction that differs by more than one cent remains in the report.",
        ],
        references=["https://sentisense.ai/docs/api/stocks/", "https://sentisense.ai/docs/api/connectors/",
                    "https://eodhd.com/financial-academy/financial-faq/fundamentals-glossary-common-stock"],
        counts=counts, cohorts=cohorts, missingOriginal=sorted(ORIGINAL - symbols), rows=result)
    out = Path(os.getenv("AURYN_EPS_OUT", Path(__file__).with_name("eps-audit.json")))
    out.write_text(json.dumps(report, indent=2, default=float, ensure_ascii=False) + "\n")
    print(dict(counts))
    for name, cohort in cohorts.items():
        print(name, dict(cohort))
    if failures:
        raise RuntimeError(failures)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without Python optimization to enable evidence checks")
    check()
