"""Independent 1-year company-level cash-flow diagnostic from local EODHD exports.

Uses latest-vintage quarterly statements. No historical consensus, DCF, price
forecast, point-in-time reconstruction, or investment signal is tested here.
The scenarios named oracle use the eventual revenue by design. No provider
rows or absolute company figures are exported.
"""
from collections import Counter, defaultdict
from datetime import date
from math import isfinite
from pathlib import Path
from statistics import mean, median
import json
import os

HERE = Path(__file__).resolve().parent
SOURCE = Path(os.getenv("EODHD_EXPORT_DIR", HERE.parents[2] / "eod250"))
OUT = Path(os.getenv("AURYN_BRIDGE_OUT", HERE / "cash-bridge.json"))
CUTOFF = date(2026, 12, 24)


def bounded(growth):
    return min(.25, max(-.25, growth))


def number(x):
    value = float(x)
    if not isfinite(value):
        raise ValueError("non-finite statement field")
    return value


def read_quarter(income, cash, d, future):
    i, c = income[d], cash[d]
    if i["date"] != d or c["date"] != d:
        raise ValueError("period mismatch")
    if i["currency_symbol"] != "USD" or c["currency_symbol"] != "USD":
        raise ValueError("non-USD or unspecified currency")
    return (number(c["totalCashFromOperatingActivities"]) - abs(number(c["capitalExpenditures"])),
            number(i["totalRevenue"]), 0 if future else number(i["netIncome"]))


def windows(path, counts):
    with path.open() as fh:
        data = json.load(fh)
    ticker = path.name.split(".fund.json")[0]
    assert ticker == data["General"]["Code"]
    statements = data["Financials"]
    income = statements["Income_Statement"]["quarterly"] or {}
    cash = statements["Cash_Flow"]["quarterly"] or {}
    keys = sorted(k for k in set(income) | set(cash) if date.fromisoformat(k) <= CUTOFF)
    for j in range(len(keys)-11):
        counts["candidateWindows"] += 1
        dates = keys[j:j+12]
        ends = list(map(date.fromisoformat, dates))
        if (any(not 65 <= (b-a).days <= 115 for a,b in zip(ends,ends[1:]))
                or any(not 330 <= (b-a).days <= 400 for a,b in zip(ends, ends[4:]))):
            counts["badCadence"] += 1
            continue
        try:
            rows = [read_quarter(income,cash,d,i>=8) for i,d in enumerate(dates)]
        except (KeyError,TypeError,ValueError):
            counts["incompleteOrNonUsd"] += 1
            continue
        (f0,r0,n0),(f1,r1,n1),(f2,r2,_) = [
            tuple(map(sum,zip(*rows[i:i+4]))) for i in (0,4,8)
        ]
        if min(f0,r0,n0,f1,r1,n1) <= 0:
            counts["nonpositiveHistorical"] += 1
            continue
        if r2 <= 0:
            counts["nonpositiveRealizedRevenue"] += 1
            continue
        lagged, realized = r1/r0-1, r2/r1-1
        trend = bounded((lagged+max(-.25,min(.35,f1/f0-1)))/2)
        growth = {
            "r86": trend,
            "flat": 0.0,
            "laggedRevenue": bounded(lagged),
            "jointFirstYear": max(bounded(lagged),min(lagged,f1/f0-1,.5)),
            "oracleMargin": bounded(realized),
            "oracleHalfR86": bounded((trend+realized)/2),
            "oracleHalfLagged": bounded((lagged+realized)/2),
            "oracleHalfR86BothCapped": (trend+bounded(realized))/2,
        }
        assert all(-.25 <= g <= .50 for g in growth.values())
        counts["included"] += 1
        yield ticker,dates[7],dates[11],f2/f1-1,growth


def pct(x):
    return round(x*100,3)


def metrics(rows):
    by_symbol = defaultdict(list)
    for symbol,_,_,actual,values in rows:
        by_symbol[symbol].append((actual,values))
    report = {"windows":len(rows),"symbols":len(by_symbol),
              "nonpositiveFutureFCF":sum(actual<=-1 for _,_,_,actual,_ in rows),
              "medianActualGrowthPct":pct(median(actual for _,_,_,actual,_ in rows)),
              "methods":{}}
    for method in rows[0][-1]:
        paired = [(v[method]-a,a,v["r86"]-a) for _,_,_,a,v in rows]
        errors = [abs(e) for e,_,_ in paired]
        smape = [2*abs(e)/(abs(1+a)+abs(1+a+e)) for e,a,_ in paired]
        apes = [abs(e)/(1+a) for e,a,_ in paired if a > -1]
        ticker_medians = [median(abs(v[method]-a) for a,v in pairs)
                          for pairs in by_symbol.values()]
        report["methods"][method] = {
            "medianAbsGrowthErrorPp":pct(median(errors)),
            "meanAbsGrowthErrorPp":pct(mean(errors)),
            "medianSignedGrowthErrorPp":pct(median(e for e,_,_ in paired)),
            "medianOfTickerMedianAbsErrorPp":pct(median(ticker_medians)),
            "medianSmapePct":pct(median(smape)),
            "medianApePositiveOutcomePct":pct(median(apes)) if apes else None,
            "betterThanR86":sum(abs(e)+1e-10 < abs(b) for e,_,b in paired),
            "worseThanR86":sum(abs(b)+1e-10 < abs(e) for e,_,b in paired),
        }
    return report


def main():
    files = sorted(SOURCE.glob("*.fund.json"))
    assert len(files) == 250
    counts = Counter()
    rows = [row for path in files for row in windows(path,counts)]
    assert counts["candidateWindows"] == sum(value for key,value in counts.items() if key!="candidateWindows")
    # Repeat on one observation per issuer to keep longer histories from
    # dominating the comparison. This is a sensitivity check on the same set.
    latest = {row[0]:row for row in sorted(rows,key=lambda row:row[2])}
    result = {
        "inputFiles":len(files),
        "cutoff":str(CUTOFF),
        "selection":dict(counts),
        "scope":[
            "USD only. Twelve adjacent fiscal quarter ends, 65–115 days apart and 330–400 days over four quarters.",
            "Positive prior and current four-quarter revenue, net income and FCF. FCF equals operating cash flow minus absolute capex. Positive realized next-year revenue required for oracle comparisons. Future cash losses retained.",
            "R86 denotes the original cash trend under evaluation. It uses a bounded average of previous revenue growth and FCF growth clipped to -25% through +35%. All final predicted growth rates clipped to ±25%.",
            "Oracle margin holds current TTM cash margin and uses realized next-year revenue growth with the same cap. Oracle half methods mix realized revenue growth with the named growth rate before applying final bounds. BothCapped bounds each input first.",
            "jointFirstYear is the R86.1 base cash-growth assumption on this profitable cohort. Only year one can exceed 25% when both sales and cash growth agree, up to 50%.",
            "Year refers to actual outcome period end. Rolling windows overlap. Latest-vintage statements may contain restatements. This is descriptive and does not validate point-in-time estimates, DCF values, price forecasts, or live signal quality.",
            "Absolute growth error in percentage points equals absolute forecast error divided by current TTM FCF times 100. sMAPE is twice absolute error divided by the sum of absolute forecast and outcome. Ties excluded from wins and losses."
        ],
        "all":metrics(rows),
        "before2026":metrics([row for row in rows if row[2] < "2026"]),
        "in2026":metrics([row for row in rows if row[2] >= "2026"]),
        "latestPerIssuer":metrics(list(latest.values())),
        "APP":metrics([row for row in rows if row[0]=="APP"]),
        "APPExamples":[{"origin":start,"outcome":end,"realizedFcfGrowthPct":pct(a),
                        "predictedGrowthPct":{k:pct(v) for k,v in values.items()}}
                       for symbol,start,end,a,values in rows if symbol=="APP" and end>="2026"],
    }
    OUT.write_text(json.dumps(result,indent=2)+"\n")
    for key in ("all","before2026","in2026","APP"):
        item = result[key]
        print(key,item["windows"],item["symbols"],item["nonpositiveFutureFCF"])
        for method,m in item["methods"].items():
            print(method,*m.values())
    print("APP",result["APPExamples"])


if __name__ == "__main__":
    main()
