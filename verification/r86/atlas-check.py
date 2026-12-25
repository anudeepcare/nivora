"""Read-only independent Atlas arithmetic replay. Run after replay-private.mjs.
Uses the Python standard library. The report contains derived checks only.
"""
from bisect import bisect_right
from collections import Counter
from datetime import date, datetime, timezone
from math import exp, fsum, log, sqrt
from pathlib import Path
from statistics import median
import csv
import json
import os
import re

HERE = Path(__file__).resolve().parent
WORK = HERE.parents[2]
AUDIT = Path(os.getenv("AURYN_AUDIT_DIR", WORK / "audit86"))
EOD = Path(os.getenv("EODHD_EXPORT_DIR", WORK / "eod250"))
SENTI = Path(os.getenv("SENTISENSE_EXPORT_DIR", WORK / "senti250"))
OUT = Path(os.getenv("AURYN_ATLAS_OUT", HERE / "atlas-check.json"))
TOL = 1e-6
RATES = (.13, .10, .09)


def load(file):
    with file.open() as source:
        return json.load(source)


def days(a, b):
    return (date.fromisoformat(a) - date.fromisoformat(b)).days


def bounded(x, low, high):
    return min(max(x, low), high)


def close_enough(a, b):
    assert abs(a - b) <= TOL, f"{a} differs from {b}"


def compare(values, recorded):
    assert len(values) == len(recorded) == 3
    assert 0 < values[0] <= values[1] <= values[2]
    for x, y in zip(values, recorded):
        close_enough(x, y)
    return max(abs(x-y) for x,y in zip(values, recorded))


def forecast_rows(vendor, now, sales):
    candidates = []
    for f in vendor["Earnings"]["Trend"].values():
        if not re.fullmatch(r"([+-]?\d+y|FY\s*\d{4})", f.get("period") or "", re.I):
            continue
        end = f["date"]
        term = (datetime.fromisoformat(end).replace(tzinfo=timezone.utc) - now).total_seconds()/86400
        key = "revenueEstimate" if sales else "earningsEstimate"
        if 90 <= term <= 1461 and f.get(key+"Avg") is not None:
            candidates.append((end, term / 365.25, f))
    end, term, f = min(candidates, key=lambda t:t[0])
    assert float(f[key+"NumberOfAnalysts"]) >= 3
    mid = float(f[key+"Avg"])
    low = .8*mid if f.get(key+"Low") is None else float(f[key+"Low"])
    high = 1.2*mid if f.get(key+"High") is None else float(f[key+"High"])
    assert 0 < low <= mid <= high
    return end, term, [low,mid,high]


def fit(points, forecast, persistence=.75):
    # Fit in base-two logarithms to cross-check the production natural-log implementation.
    assert len(points) >= 4
    center = median(x for x, px in points[-8:])
    change = max(forecast / center, center / forecast)
    last = points[-1][0]
    history = bounded((max(last / center, center / last) - 1.25) * 2/3, 0, .5)
    # The projected per-share input is piecewise linear in log2 space.
    # It passes through log2(1.25) unmodified and 1 at half strength.
    distance = abs(log(forecast / last, 2))
    start = log(1.25, 2)
    if distance <= start:
        effective = distance
    elif distance >= 1:
        effective = .5 * distance
    else:
        effective = start + (distance - start) * (.5 - start) / (1 - start)
    elasticity = max(history, 1 - effective / distance) if distance else history
    weights = [2**(i/1.5) for i in range(len(points))]
    weights = [w/fsum(weights) for w in weights]
    y = [log(px / sqrt(x*last) * (last / forecast)**elasticity, 2) for x, px in points]
    pivot = median(y[-8:])
    radius = 2.5 * max(log(1.1,2), 1.4826 * median(abs(v-pivot) for v in y[-8:]))
    robust = [bounded(v, pivot-radius, pivot+radius) for v in y]
    mu = fsum(x*w for x,w in zip(robust,weights))
    vol = sqrt(fsum((x-mu)**2*w for x,w in zip(robust,weights)))
    weight=persistence*radius/max(radius,abs(y[-1]-pivot))
    mu=(1-weight)*mu+weight*robust[-1]
    return [2**(mu+j*vol) for j in (-1,0,1)], change, vol, 1/fsum(w*w for w in weights), robust[-1]!=y[-1]


def observations(r, vendor, prices, today, sales):
    dates = sorted(prices)
    split = r['evidence'].get("lastSplitDate") or ""
    rows, shares = {}, {}
    if sales:
        for f in r["facts"]:
            end = f["end"]
            if not end < f["filed"] <= today or f["value"] <= 0:
                continue
            if f["metric"] == "revenue" and f["scope"] == "quarterly" and f["currency"] == "USD":
                rows[end] = f["value"], f["filed"]
            if f["metric"] == "shares" and ":Balance_Sheet:quarterly:" in f["id"]:
                shares[end] = f["value"], f["filed"]
    else:
        history = [e for e in vendor["Earnings"]["History"].values() if e.get("reportDate")]
        history.sort(key=lambda item: item["reportDate"], reverse=True)
        conflict = set()
        for item in history[:20]:
            end, report, eps = item.get("date"), item["reportDate"], item.get("epsActual")
            unit = item.get("currency") or r['evidence'].get("reportingCurrency")
            if end and 0 < days(end,report) <= 7:
                entry = vendor["Financials"]["Income_Statement"]["quarterly"].get(end, {})
                filed = entry.get("filing_date")
                if filed and end <= filed < today:
                    report=filed
            if not end or not split <= end <= report < today or eps is None or unit != "USD":
                continue
            if end in rows and rows[end][0] != float(eps):
                conflict.add(end)
            rows.setdefault(end,(float(eps),report))
        for end in conflict:
            rows.pop(end)
    dates_q = sorted(rows)
    result = []
    for k in range(3,len(dates_q)):
        window = dates_q[k-3:k+1]
        end = window[-1]
        if any(not 65 <= days(b,a) <= 115 for a,b in zip(window,window[1:])):
            continue
        if sales and (end not in shares or end < split):
            continue
        amount = sum(rows[d][0] for d in window)
        if amount <= 0:
            result.clear()
            continue
        count, available = shares[end] if sales else (1,"")
        filed = max(available, max(rows[d][1] for d in window))
        i = bisect_right(dates,filed)
        if i == len(dates) or days(dates[i],filed)>10 or (sales and dates[i] == today):
            continue
        when = dates[i]
        while result and result[-1][0] >= when:
            result.pop()
        per_share = amount/count
        if sales or prices[when]/per_share > 0:
            result.append((when,per_share,prices[when],count))
    return result[-12 if sales else -16:]


def relative(r, vendor, closes, now, sales, replay_multiples):
    end, term, inputs = forecast_rows(vendor, now, sales)
    rows = observations(r,vendor,closes,now.date().isoformat(),sales)
    if sales:
        growth = max(0,rows[-1][3]/rows[-5][3]-1) if len(rows)>4 else 0
        inputs = [x/(rows[-1][3]*(1+growth)**term) for x in inputs]
    else:
        assert len(rows)==len(replay_multiples), "P/E observation count changed"
        for row, prior in zip(rows,replay_multiples):
            assert row[0] == prior['priceDate']
            close_enough(row[1],prior['eps'])
            close_enough(row[2]/row[1],prior['multiple'])
        if inputs[1] > 1.5*rows[-1][1]:
            inputs[0] = min(rows[-1][1],inputs[0])
    ratios,shift,vol,ess,outlier = fit([(x,p) for _,x,p,_ in rows],inputs[1],0 if sales else min(1,max(.75,(13 - 4*term)/12)))
    comparable = [3<=price/x<=100 for _,x,price,_ in rows]
    if not sales:
        assert days(now.date().isoformat(),rows[-1][0]) <= 185
    risk = sales or outlier or not comparable[-1] or sum(comparable)<4 or shift>3 or ess<3.5 or vol>1 or not .4<=inputs[1]/rows[-1][1]<=2.5
    return [x*y*(1+rate)**(-term) for x,y,rate in zip(inputs,ratios,RATES)],risk,len(rows),end


def cash_proxy(r, end, today):
    facts = r["facts"]
    split = r['evidence'].get('lastSplitDate') or ""
    annual = any(f['metric']=='revenue' and f['scope']=='annual' and f['end']==end for f in facts)
    scope = "annual" if annual else "quarterly"
    rows = {}
    for f in facts:
        if f['scope']==scope and f['end']<=end and f["filed"]<=today:
            rows.setdefault(f["end"],{})[f["metric"]]=f
    periods = sorted([d for d in rows if "revenue" in rows[d]],reverse=True)
    assert periods[0] == end
    n = 1 if annual else 4
    def aggregate(dates):
        cash = revenue = total = duration = 0
        complete = True
        for d in dates:
            row = rows[d]
            cash += row["operatingCashFlow"]["value"] - abs(row["capex"]["value"])
            revenue += row["revenue"]["value"]
            weight = row.get("weightedShares")
            if weight:
                span = days(d, weight["start"])+1
                total += span*weight["value"]
                duration += span
            else:
                complete = False
        return cash,revenue,total/duration if complete and dates[0]>=split else None
    current, prior = periods[:n], periods[n:2*n]
    assert len(prior)==n and 330<=days(end,prior[0])<=400
    cash, rev, w = aggregate(current)
    ref_cash, ref_rev, ref_w = aggregate(prior)
    def diluted_growth():
        if w and ref_w:
            return max(0, w / ref_w - 1)
        # Quarter-end ordinary share counts are an alternate source only
        # when two aligned diluted weighted averages are unavailable.
        current_line = rows[end]["revenue"]
        prior_line = rows[prior[0]]["revenue"]
        if (r["company"]["assetType"] != "stock" or r["company"].get("foreignListing") or
            r["evidence"].get("source") != "EODHD" or prior[0] < split or
            not 0 <= days(today, end) <= 180 or
            not 330 <= days(end, prior[0]) <= 400 or
            any(current_line.get(k) != prior_line.get(k) for k in ["currency", "basis"])):
            return .01
        counts = []
        for when in (end, prior[0]):
            admissible = {f["value"] for f in facts
                          if f.get("metric") == "shares" and f.get("scope") == "instant"
                          and f.get("unit") == "shares" and f.get("currency") is None
                          and f.get("basis") == "Provider" and f.get("end") == when
                          and ":Balance_Sheet:quarterly:" in f.get("id", "")
                          and when <= (f.get("filed") or "") <= today
                          and type(f.get("value")) in (float, int)
                          and 0 < f["value"] < 2**53 and float(f["value"]).is_integer()}
            if len(admissible) != 1:
                return .01
            counts.append(admissible.pop())
        return max(0, counts[0] / counts[1] - 1)
    dilution = diluted_growth()
    growth = bounded(rev/ref_rev-1,-.25,.25)
    step = growth
    if all("netIncome" in rows[d] for d in prior) and fsum(rows[d]["netIncome"]["value"] for d in prior)>0:
        step = max(growth,min(rev/ref_rev,cash/ref_cash,1.5)-1)
    if step > growth:
        evidence=r['evidence']
        obs=evidence.get("estimateObservation") or {}
        dated=(obs.get("observedAt") or evidence.get("updatedAt",""))[:10]
        forecasts={}
        conflict=False
        for x in evidence.get("estimates",[]):
            if x.get("frequency","").lower() not in ("annual","year","yearly") or x.get("currency")!=r["quote"]["currency"] or x["date"]<today: continue
            if x["date"] in forecasts and forecasts[x["date"]]!=x: conflict=True
            forecasts[x["date"]]=x
        ends=sorted(forecasts)
        def valid(x):
            rev=x.get("revenue") or 0
            low=x.get("revenueLow")
            high=x.get("revenueHigh")
            return (rev>0 and (x.get("revenueAnalysts") or 0)>=3 and (low is None or 0<low<=rev) and (high is None or high>=rev))
        if (evidence.get("source")=="EODHD" and obs.get("source")!="SentiSense analyst estimates" and dated and 0<=days(today,dated)<=120 and not conflict and len(ends)>=2 and days(ends[0],today)<=366 and 330<=days(ends[1],ends[0])<=400 and all(valid(forecasts[y]) for y in ends[:2])):
            step=max(growth,min(step,forecasts[ends[1]]["revenue"]/forecasts[ends[0]]["revenue"]-1))
        else: step=growth
    shares = sorted([(f["end"],f["filed"],f["value"]) for f in facts
                     if f['metric']=="shares" and split<=f["end"]<=today and f["filed"]<=today],reverse=True)
    value = None
    if shares and days(today,shares[0][0])<=180:
        d,filed,value = shares[0]
        if any(x==d and y==filed and abs(z-value)>max(1,min(z,value)*.01) for x,y,z in shares[1:]):
            value = None
    count = value or w or r['evidence']['reportedShareObservation']['value']
    def pv(start, trend, discount, terminal, dil):
        # Compound the discounted cash flow directly, then sum a geometric tail.
        factor = (1+discount)*(1+dil)
        terms = []
        for t in range(10):
            start *= (1 + ((9-t)*trend + t*terminal)/9)/factor
            terms.append(start)
        q = (1+terminal)/factor
        return fsum(terms)+terms[-1]*q/(1-q)
    c = cash/count
    return [pv(.85*c,bounded(growth-.08,-.4,.15),.13,.015,min(.2,dilution+.02)),
            pv(c*(1+step)/(1+growth),growth,.10,.025,dilution),
            pv(c*(1+max(-.2,step+.07))/(1+bounded(growth+.07,-.2,.32)),bounded(growth+.07,-.2,.32),.09,.03,dilution)]


def audit_row(item,r,now):
    t = item['symbol']
    atlas = item['atlas']
    today = now.date().isoformat()
    vendor = load(EOD/(t+'.fund.json'))
    assert vendor['General']['Code']==t==r['company']['symbol']
    with (EOD/(t+'.daily.csv')).open() as stream:
        prices = {line['Date']: float(line['Close']) for line in csv.DictReader(stream) if line['Date']<=today}
    close = prices[max(prices)]
    close_enough(close,atlas['price'])
    assert max(prices) == atlas['priceDate']
    entry = {'symbol':t,'status':atlas['status']}
    senti = load(SENTI/(t+'.json'))
    trailing = (r['evidence'].get('trailingEps') or {}).get('sentisense')
    if trailing is not None:
        assert senti['quarter']['ticker']==t
        close_enough(trailing,senti['quarter']['data']['pe']['trailing']['epsTTM'])
        entry['trailingCheck'] = True
    if not atlas['methods']:
        assert atlas['cases'] is None and atlas['upside'] is None and atlas['status']=='Model not established'
        return entry
    risk = atlas['family'] in ['financial','insurance','specialized-financial']
    cases = {}
    errors = []
    for method in atlas['methods']:
        name = method['name']
        if name=='Cash-flow proxy':
            values = cash_proxy(r,atlas['period'],today)
        else:
            assert name in ('Earnings model','Sales model')
            values, flagged, count, end = relative(r,vendor,prices,now,name=='Sales model',item['multiples'])
            risk |= flagged
            entry.update(observations=count,forecastEnd=end)
        errors.append(compare(values,method['values']))
        cases[name] = values
    if len(cases)==1:
        primary, combined = next(iter(cases.items()))
    else:
        e,c = cases['Earnings model'],cases['Cash-flow proxy']
        risk |= min(e[1],c[1]) < .9*close and max(e[1],c[1]) > 1.1*close
        if max(e[1]/c[1],c[1]/e[1]) > 2.5:
            primary,combined,risk = "Earnings model", e, True
        else:
            primary,combined = "Combined present value",[(a+b)*.5 for a,b in zip(e,c)]
    assert primary==atlas["primaryMethod"]
    errors.append(compare(combined,atlas['cases']))
    ratio = combined[1]/close
    close_enough((ratio-1)*100,atlas['upside'])
    status = ('High sensitivity' if risk or ratio<.25 or ratio>2.5 else
              'Undervalued' if ratio>1.1 else 'Overvalued' if ratio<.9 else 'Near fair value')
    assert status == atlas['status'], f"Expected {status}"
    entry.update(methods=list(cases),primary=primary,maxAbsError=max(errors))
    return entry


def main():
    summary = load(AUDIT/'audit-live250.json')
    records = load(AUDIT/'research-live250.json')
    assert records and set(records) == {row['symbol'] for row in summary['audit']}
    counts = Counter()
    now = datetime.fromisoformat(summary['now'].replace("Z","+00:00"))
    outcomes = []
    for item in summary['audit']:
        t = item['symbol']
        try:
            row = audit_row(item,records[t],now)
            counts['closedPriceChecked'] += 1
            counts['trailingSnapshotChecked'] += int(row.get('trailingCheck',False))
            if 'methods' in row:
                counts['checkedModels'] += 1
                counts.update(row['methods'])
                counts["methodTriples"] += len(row['methods'])
                counts["combined"] += int(row['primary']=="Combined present value")
            else:
                counts['emptyOutputChecked'] += 1
        except Exception as exc:
            counts['failed'] += 1
            row = {'symbol':t,'failure':f'{type(exc).__name__} {exc}'}
            print(row)
        outcomes.append(row)
    counts["sample"]=len(outcomes)
    report = dict(asOf=summary['now'],toleranceUsd=TOL,counts=counts,
        maxAbsError=max(row.get('maxAbsError',0) for row in outcomes),
        scope=[
        "Python arithmetic replay uses recorded method membership, sector family, reporting end and normalized statement facts. It does not independently qualify eligibility or validate the model policy.",
        "Earnings and sales forecasts come from EODHD annual trends. P/E observations use EODHD report history on its reported earnings basis and the next raw post-report close after the last split. Sales multiples use quarterly revenue and quarter-end shares.",
        "Recalculation covers monotone log-space cycle adjustment, annual discounting, diluted ten-year cash-flow paths with matched share-count fallback, method selection, blend, close-relative upside and internal sensitivity status.",
        "The SentiSense GAAP diluted trailing snapshot is checked separately where reconciled. Analyst targets and SentiSense TTM earnings do not drive the historical provider P/E fit.",
        "Withheld rows are checked for absent cases only. The figures measure numerical implementation consistency, never predictive accuracy, publication coverage or future investment performance."
        ],rows=outcomes)
    OUT.write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
    print(dict(counts),"max error",report['maxAbsError'])
    if counts['failed']:
        raise SystemExit(1)


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError("Run without optimization to enable checks")
    main()
